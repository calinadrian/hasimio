using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace CacheProof
{
    // Trusted in-process source fills the exact destination length in place.
    // It must honor cancellation and MUST NOT retain the array after the task
    // settles, allocate a second payload, or prefetch outside reservations.
    public interface IChunkSource
    {
        long Length { get; }
        Task<int> FillAsync(long offset, byte[] destination, CancellationToken cancellation);
    }

    public sealed class CacheSnapshot
    {
        public long Budget { get; internal set; }
        public long Resident { get; internal set; }
        public long Reserved { get; internal set; }
        public long Peak { get; internal set; }
        public long Owned { get { return Resident + Reserved; } }
        public int Entries { get; internal set; }
        public int Loading { get; internal set; }
        public int Pins { get; internal set; }
        public long Fetches { get; internal set; }
        public long Hits { get; internal set; }
        public long Evictions { get; internal set; }
        public long BackpressureWaits { get; internal set; }
        public bool Disposed { get; internal set; }
    }

    // Budget is exact charged payload bytes, not process RSS or decoder memory.
    public sealed class RollingCache : IDisposable
    {
        public const int DefaultBudgetBytes = 30000000;
        public const int MaxChunkBytes = 256 * 1024;
        private readonly object gate = new object();
        private readonly IChunkSource source;
        private readonly long length, budget;
        private readonly int chunkBytes;
        private readonly Dictionary<long, Entry> entries = new Dictionary<long, Entry>();
        private readonly HashSet<Entry> inflight = new HashSet<Entry>();
        private TaskCompletionSource<bool> pulse = Signal<bool>();
        private long resident, reserved, peak, stamp, fetches, hits, evictions, waits;
        private bool disposed;

        internal sealed class Entry
        {
            public readonly long Start;
            public readonly int Count;
            public readonly CancellationTokenSource Stop = new CancellationTokenSource();
            public readonly TaskCompletionSource<Exception> Completion = Signal<Exception>();
            private readonly object tokenGate = new object();
            private bool tokenDisposed, canceling, deferTokenDisposal;
            public byte[] Payload;
            public bool Loading = true, Abandoned, Consumed;
            public int Pins = 1;
            public long LastUse;
            public Entry(long start, int count) { Start = start; Count = count; }
            public void CancelSource()
            {
                lock (tokenGate)
                {
                    if (tokenDisposed) return;
                    canceling = true;
                    try { Stop.Cancel(); } catch (AggregateException) { }
                    finally
                    {
                        canceling = false;
                        if (deferTokenDisposal && !tokenDisposed) { tokenDisposed = true; Stop.Dispose(); }
                    }
                }
            }
            public void DisposeSource()
            {
                lock (tokenGate)
                {
                    if (tokenDisposed) return;
                    if (canceling) { deferTokenDisposal = true; return; }
                    tokenDisposed = true; Stop.Dispose();
                }
            }
        }

        public RollingCache(IChunkSource source, int budgetBytes = DefaultBudgetBytes, int chunkBytes = MaxChunkBytes)
        {
            if (source == null) throw new ArgumentNullException(nameof(source));
            if (source.Length <= 0) throw new ArgumentOutOfRangeException(nameof(source));
            if (chunkBytes <= 0 || chunkBytes > 4194304) throw new ArgumentOutOfRangeException(nameof(chunkBytes));
            if (budgetBytes < chunkBytes) throw new ArgumentOutOfRangeException(nameof(budgetBytes));
            this.source = source; length = source.Length; budget = budgetBytes; this.chunkBytes = chunkBytes;
        }

        public long Length { get { return length; } }
        public int ChunkBytes { get { return chunkBytes; } }

        public async Task<Lease> AcquireAsync(long offset, CancellationToken cancellation = default(CancellationToken))
        {
            if (offset < 0 || offset >= length) throw new ArgumentOutOfRangeException(nameof(offset));
            long start = (offset / chunkBytes) * chunkBytes;
            int count = (int)Math.Min(chunkBytes, length - start);
            Entry chosen;
            bool produce;
            while (true)
            {
                cancellation.ThrowIfCancellationRequested();
                Task<bool> waiting = null;
                produce = false; chosen = null;
                lock (gate)
                {
                    ThrowIfDisposed();
                    Entry found;
                    if (entries.TryGetValue(start, out found))
                    {
                        checked { found.Pins++; }
                        found.LastUse = ++stamp;
                        hits++;
                        chosen = found;
                    }
                    else if (MakeSpaceLocked(count))
                    {
                        // Reserve before ANY payload array allocation or FillAsync.
                        chosen = new Entry(start, count) { LastUse = ++stamp };
                        entries.Add(start, chosen); inflight.Add(chosen);
                        reserved += count; fetches++; produce = true;
                        VerifyLocked();
                    }
                    else { waits++; waiting = pulse.Task; }
                }
                if (chosen != null) break;
                await WaitCancelable(waiting, cancellation).ConfigureAwait(false);
            }
            try
            {
                if (produce) _ = LoadAsync(chosen);
                Exception error = await WaitCancelable(chosen.Completion.Task, cancellation).ConfigureAwait(false);
                cancellation.ThrowIfCancellationRequested();
                if (error != null) throw error;
                lock (gate)
                {
                    ThrowIfDisposed();
                    if (chosen.Payload == null || chosen.Loading || chosen.Abandoned)
                        throw new InvalidOperationException("Reserved chunk did not become readable");
                    chosen.LastUse = ++stamp;
                    return new Lease(this, chosen);
                }
            }
            catch { ReleaseInterest(chosen); throw; }
        }

        private async Task LoadAsync(Entry entry)
        {
            byte[] data = null;
            Exception error = null;
            try
            {
                entry.Stop.Token.ThrowIfCancellationRequested();
                data = new byte[entry.Count];
                int actual = await source.FillAsync(entry.Start, data, entry.Stop.Token).ConfigureAwait(false);
                entry.Stop.Token.ThrowIfCancellationRequested();
                if (actual != entry.Count) throw new InvalidOperationException("Source returned a short or oversized chunk");
            }
            catch (Exception ex) { error = ex; }
            lock (gate)
            {
                // Source has settled, and may no longer own a reference to data.
                // Convert reservation into resident bytes atomically.
                inflight.Remove(entry); reserved -= entry.Count;
                entry.Loading = false;
                Entry current;
                bool stillCurrent = entries.TryGetValue(entry.Start, out current) && ReferenceEquals(current, entry);
                if (error == null && !disposed && !entry.Abandoned && stillCurrent && entry.Pins > 0)
                {
                    entry.Payload = data;
                    resident += entry.Count;
                }
                else
                {
                    if (stillCurrent) entries.Remove(entry.Start);
                    entry.Abandoned = true;
                    if (error == null) error = disposed ? (Exception)new ObjectDisposedException(nameof(RollingCache))
                        : new OperationCanceledException("Unobserved chunk");
                }
                // Do not retain an additional reference in the async state machine.
                data = null;
                VerifyLocked();
                entry.Completion.TrySetResult(error);
                PulseLocked();
            }
            entry.DisposeSource();
        }

        private static TaskCompletionSource<T> Signal<T>()
        {
            return new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        }
        private void PulseLocked()
        {
            var old = pulse; pulse = Signal<bool>(); old.TrySetResult(true);
        }
        private static async Task<T> WaitCancelable<T>(Task<T> work, CancellationToken cancellation)
        {
            if (!cancellation.CanBeCanceled || work.IsCompleted)
            {
                cancellation.ThrowIfCancellationRequested();
                return await work.ConfigureAwait(false);
            }
            var canceled = Signal<bool>();
            using (cancellation.Register(() => canceled.TrySetResult(true)))
            {
                var winner = await Task.WhenAny(work, canceled.Task).ConfigureAwait(false);
                cancellation.ThrowIfCancellationRequested();
                if (!ReferenceEquals(winner, work)) throw new OperationCanceledException(cancellation);
                return await work.ConfigureAwait(false);
            }
        }

        private void ThrowIfDisposed()
        {
            if (disposed) throw new ObjectDisposedException(nameof(RollingCache));
        }

        private bool MakeSpaceLocked(int needed)
        {
            while (resident + reserved + needed > budget)
            {
                Entry victim = null;
                // Complete unpinned chunks only. In-flight arrays remain charged
                // until source settlement even if canceled.
                foreach (Entry candidate in entries.Values)
                {
                    if (candidate.Loading || candidate.Pins != 0 || candidate.Payload == null) continue;
                    if (victim == null || (candidate.Consumed && !victim.Consumed)
                        || candidate.Consumed == victim.Consumed && candidate.LastUse < victim.LastUse)
                        victim = candidate;
                }
                if (victim == null) return false;
                DropResidentLocked(victim);
            }
            return true;
        }

        private void RemoveIfCurrentLocked(Entry e)
        {
            Entry current;
            if (entries.TryGetValue(e.Start, out current) && ReferenceEquals(current, e)) entries.Remove(e.Start);
        }
        private void DropResidentLocked(Entry e)
        {
            if (e.Loading || e.Payload == null || e.Pins != 0)
                throw new InvalidOperationException("Tried to evict a protected chunk");
            RemoveIfCurrentLocked(e);
            resident -= e.Payload.Length; e.Payload = null;
            evictions++;
            VerifyLocked();
        }
        private void ReleaseInterest(Entry e)
        {
            bool cancel = false;
            lock (gate)
            {
                if (e.Pins <= 0) throw new InvalidOperationException("Unbalanced chunk pin");
                e.Pins--;
                if (e.Loading && e.Pins == 0 && !e.Abandoned)
                {
                    // Last waiter left. Later requests may refetch while the old
                    // allocation is still charged until cancellation settles.
                    e.Abandoned = true;
                    RemoveIfCurrentLocked(e);
                    cancel = true;
                }
                else if (!e.Loading && e.Pins == 0 && e.Consumed && e.Payload != null)
                    DropResidentLocked(e);
                VerifyLocked();
                PulseLocked();
            }
            // Cancellation callbacks are source code; never invoke under gate.
            if (cancel) e.CancelSource();
        }

        // Explicit caller-supplied consumed position, NOT inferred from delivery.
        // Mark only currently cached chunks ending before the exclusive position.
        // Pinned chunks are released at last lease disposal. Seeking backwards
        // is AcquireAsync(oldOffset), which refetches an evicted chunk.
        public void MarkConsumedThrough(long exclusiveOffset)
        {
            if (exclusiveOffset < 0 || exclusiveOffset > length) throw new ArgumentOutOfRangeException(nameof(exclusiveOffset));
            lock (gate)
            {
                ThrowIfDisposed();
                foreach (Entry e in new List<Entry>(entries.Values))
                {
                    if (e.Start + e.Count > exclusiveOffset) continue;
                    e.Consumed = true;
                    if (!e.Loading && e.Pins == 0 && e.Payload != null) DropResidentLocked(e);
                }
                VerifyLocked();
                PulseLocked();
            }
        }

        public CacheSnapshot Snapshot()
        {
            lock (gate)
            {
                VerifyLocked();
                int pins = 0;
                foreach (Entry e in entries.Values) pins += e.Pins;
                return new CacheSnapshot
                {
                    Budget = budget, Resident = resident, Reserved = reserved, Peak = peak,
                    Entries = entries.Count, Loading = inflight.Count, Pins = pins, Fetches = fetches,
                    Hits = hits, Evictions = evictions, BackpressureWaits = waits, Disposed = disposed
                };
            }
        }

        // Eager ledger audit: actual resident lengths + reservation lengths
        // must agree with counters, not merely the requested limit.
        private void VerifyLocked()
        {
            long measuredResident = 0, measuredReserved = 0;
            foreach (Entry e in entries.Values)
            {
                if (e.Pins < 0 || e.Abandoned) throw new InvalidOperationException("Invalid entry state");
                if (!e.Loading)
                {
                    if (e.Payload == null || e.Payload.Length != e.Count) throw new InvalidOperationException("Invalid resident allocation");
                    measuredResident += e.Payload.Length;
                }
            }
            foreach (Entry e in inflight)
            {
                if (!e.Loading) throw new InvalidOperationException("Invalid in-flight allocation");
                measuredReserved += e.Count;
            }
            if (resident != measuredResident || reserved != measuredReserved || resident < 0 || reserved < 0 ||
                resident + reserved > budget) throw new InvalidOperationException("Cache byte-budget invariant failed");
            peak = Math.Max(peak, resident + reserved);
        }

        public sealed class Lease : IDisposable
        {
            private readonly RollingCache owner;
            private Entry entry;
            internal Lease(RollingCache owner, Entry entry) { this.owner = owner; this.entry = entry; }
            // Never expose backing array or an externally retainable view.
            // CopyTo writes into the caller's own bounded output scratch.
            private Entry EntryLocked()
            {
                owner.ThrowIfDisposed();
                var e = Volatile.Read(ref entry);
                if (e == null || e.Payload == null) throw new ObjectDisposedException(nameof(Lease));
                return e;
            }
            public long Start { get { lock (owner.gate) return EntryLocked().Start; } }
            public int Count { get { lock (owner.gate) return EntryLocked().Count; } }
            public byte ReadByte(int offset)
            {
                lock (owner.gate)
                {
                    var e = EntryLocked();
                    if (offset < 0 || offset >= e.Count) throw new ArgumentOutOfRangeException(nameof(offset));
                    return e.Payload[offset];
                }
            }
            public void CopyTo(int sourceOffset, byte[] destination, int destinationOffset, int count)
            {
                if (destination == null) throw new ArgumentNullException(nameof(destination));
                lock (owner.gate)
                {
                    var e = EntryLocked();
                    if (sourceOffset < 0 || count < 0 || sourceOffset > e.Count || count > e.Count - sourceOffset ||
                        destinationOffset < 0 || destinationOffset > destination.Length || count > destination.Length - destinationOffset)
                        throw new ArgumentOutOfRangeException();
                    Buffer.BlockCopy(e.Payload, sourceOffset, destination, destinationOffset, count);
                }
            }
            public void Dispose()
            {
                var e = Interlocked.Exchange(ref entry, null);
                if (e != null) owner.ReleaseInterest(e);
            }
        }

        public void Dispose()
        {
            List<Entry> pending;
            lock (gate)
            {
                if (disposed) return;
                disposed = true;
                // Leases become invalid immediately. Copy/Dispose share gate, so
                // no active access remains when a ready payload is released.
                foreach (Entry e in entries.Values)
                {
                    if (e.Payload != null) { resident -= e.Payload.Length; e.Payload = null; }
                    e.Abandoned = true;
                    e.Completion.TrySetResult(new ObjectDisposedException(nameof(RollingCache)));
                }
                entries.Clear();
                pending = new List<Entry>(inflight);
                foreach (Entry e in pending)
                {
                    e.Abandoned = true;
                    e.Completion.TrySetResult(new ObjectDisposedException(nameof(RollingCache)));
                }
                // Retain every in-flight charge until actual source settlement.
                VerifyLocked();
                PulseLocked();
            }
            foreach (Entry e in pending) e.CancelSource();
        }

        // Dispose stops new work and invalidates leases. CloseAsync also waits
        // until cooperative sources settle and every reservation is released.
        // A non-cooperative source deliberately stays charged, never overcommits.
        public async Task CloseAsync()
        {
            Dispose();
            while (true)
            {
                Task<bool> wait;
                lock (gate)
                {
                    if (inflight.Count == 0) { VerifyLocked(); return; }
                    wait = pulse.Task;
                }
                await wait.ConfigureAwait(false);
            }
        }
    }
}
