using System;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using CacheProof;

namespace Hasimio.StreamProof
{
    public sealed class BridgeSnapshot
    {
        public CacheSnapshot Cache { get; internal set; }
        public int BudgetBytes { get; internal set; }
        public int FixedAllowance { get; internal set; }
        public long ChargedOwned { get { return Cache.Owned + FixedAllowance; } }
        public long ChargedPeak { get { return Cache.Peak + LoopbackRangeBridge.FixedAllowanceBytes; } }
        public int ActiveClients { get; internal set; }
        public long Requests { get; internal set; }
        public long PartialResponses { get; internal set; }
        public long UnsatisfiedResponses { get; internal set; }
        public long FullResponses { get; internal set; }
        public long CompletedBodies { get; internal set; }
        public long BodyBytesWritten { get; internal set; }
        public long InterruptedClients { get; internal set; }
        public bool Closed { get; internal set; }
    }

    // Serves one explicitly supplied source, never arbitrary paths or network resources.
    // Only 127.0.0.1, random per-session URL, no HTTP keepalive, no multipart ranges.
    // Cache budget includes a conservative fixed allowance for the two request slots:
    // two 8KiB input + 16KiB output arrays, small HTTP strings/headers and bounded
    // FileChunkSource read buffering. NOT a limit on managed GC, decoder, OS or RSS.
    public sealed class LoopbackRangeBridge : IDisposable
    {
        public const int DefaultBudgetBytes = 30000000;
        public const int FixedAllowanceBytes = 256 * 1024;
        public const int ClientLimit = 2;
        public const int HeaderBytes = 8 * 1024;
        public const int OutputBytes = 16 * 1024;
        public const int RequestsPerSlot = 4096;
        private const int HeaderDeadlineMs = 5000;
        private const int IdleDeadlineMs = 45000;
        private const int RequestDeadlineMs = 6 * 60 * 60 * 1000;
        private readonly object shutdownGate = new object();
        private readonly TcpListener listener;
        private readonly CancellationTokenSource stop = new CancellationTokenSource();
        private readonly RollingCache cache;
        private readonly Task[] workers;
        private readonly string target, host, mime;
        private readonly long length;
        private readonly int budget;
        private Task closing;
        private int active, closed, drained;
        private long requests, partial, unsatisfied, full, completed, written, interrupted;

        public LoopbackRangeBridge(IChunkSource source, string mimeType, int budgetBytes = DefaultBudgetBytes)
        {
            if (source == null) throw new ArgumentNullException(nameof(source));
            if (source.Length <= 0) throw new ArgumentOutOfRangeException(nameof(source));
            if (budgetBytes < FixedAllowanceBytes + RollingCache.MaxChunkBytes || budgetBytes > 64 * 1024 * 1024)
                throw new ArgumentOutOfRangeException(nameof(budgetBytes));
            if (mimeType != "video/x-matroska" && mimeType != "video/mp4" && mimeType != "video/webm" && mimeType != "audio/mp4" &&
                mimeType != "audio/mpeg" && mimeType != "application/octet-stream") throw new ArgumentException("Unsupported media MIME", nameof(mimeType));
            mime = mimeType; length = source.Length; budget = budgetBytes;
            var tokenBytes = new byte[24];
            using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(tokenBytes);
            string extension = mime == "video/x-matroska" ? ".mkv" : mime == "video/mp4" ? ".mp4" : mime == "video/webm" ? ".webm" : mime == "audio/mp4" ? ".m4a" : mime == "audio/mpeg" ? ".mp3" : ".bin";
            target = "/" + BitConverter.ToString(tokenBytes).Replace("-", "").ToLowerInvariant() + "/asset" + extension;
            cache = new RollingCache(source, budgetBytes - FixedAllowanceBytes);
            listener = new TcpListener(IPAddress.Loopback, 0);
            try
            {
                listener.Start(ClientLimit);
                host = "127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port.ToString(CultureInfo.InvariantCulture);
                Uri = new Uri("http://" + host + target);
                workers = new Task[ClientLimit];
                for (int i = 0; i < workers.Length; i++) workers[i] = Task.Run(() => ServeSlotAsync());
            }
            catch { listener.Stop(); cache.Dispose(); stop.Dispose(); throw; }
        }
        public Uri Uri { get; }
        public void MarkConsumedThrough(long exclusiveOffset) { cache.MarkConsumedThrough(exclusiveOffset); }
        public BridgeSnapshot Snapshot()
        {
            return new BridgeSnapshot
            {
                Cache = cache.Snapshot(), BudgetBytes = budget,
                FixedAllowance = Volatile.Read(ref drained) != 0 ? 0 : FixedAllowanceBytes,
                ActiveClients = Volatile.Read(ref active), Requests = Interlocked.Read(ref requests),
                PartialResponses = Interlocked.Read(ref partial), UnsatisfiedResponses = Interlocked.Read(ref unsatisfied),
                FullResponses = Interlocked.Read(ref full), CompletedBodies = Interlocked.Read(ref completed),
                BodyBytesWritten = Interlocked.Read(ref written), InterruptedClients = Interlocked.Read(ref interrupted),
                Closed = Volatile.Read(ref closed) != 0
            };
        }
        private static void CloseClient(TcpClient client) { try { client.Close(); } catch (SocketException) { } catch (ObjectDisposedException) { } }
        private async Task ServeSlotAsync()
        {
            // Fixed scratch reused over every connection in this slot.
            var input = new byte[HeaderBytes];
            var output = new byte[OutputBytes];
            for (int i = 0; i < RequestsPerSlot && !stop.IsCancellationRequested; i++)
            {
                TcpClient client;
                try { client = await listener.AcceptTcpClientAsync().ConfigureAwait(false); }
                catch (ObjectDisposedException) { return; }
                catch (SocketException) when (stop.IsCancellationRequested) { return; }
                Interlocked.Increment(ref active);
                Interlocked.Increment(ref requests);
                try
                {
                    if (!IPAddress.IsLoopback(((IPEndPoint)client.Client.RemoteEndPoint).Address)) continue;
                    client.NoDelay = true;
                    using (var session = CancellationTokenSource.CreateLinkedTokenSource(stop.Token))
                    using (var absolute = new CancellationTokenSource(RequestDeadlineMs))
                    using (absolute.Token.Register(() => { try { session.Cancel(); } catch (ObjectDisposedException) { } }))
                    using (session.Token.Register(() => CloseClient(client)))
                    {
                        session.CancelAfter(HeaderDeadlineMs);
                        var stream = client.GetStream();
                        int n = await ReadHeaderAsync(stream, input, session.Token).ConfigureAwait(false);
                        session.CancelAfter(IdleDeadlineMs);
                        if (n == 0) continue;
                        if (n < 0) { await WriteHeaderAsync(stream, output, n == -1 ? 431 : 400, 0, null, false, session).ConfigureAwait(false); continue; }
                        Request req;
                        int status = Parse(input, n, out req);
                        if (status != 200)
                        {
                            await WriteHeaderAsync(stream, output, status, 0, null, false, session).ConfigureAwait(false); continue;
                        }
                        long first = 0, last = length - 1;
                        bool range = req.Range != null;
                        if (range && !TryRange(req.Range, length, out first, out last))
                        {
                            Interlocked.Increment(ref unsatisfied);
                            await WriteHeaderAsync(stream, output, 416, 0, "bytes */" + Num(length), true, session).ConfigureAwait(false); continue;
                        }
                        if (range) Interlocked.Increment(ref partial); else Interlocked.Increment(ref full);
                        await WriteHeaderAsync(stream, output, range ? 206 : 200, last - first + 1,
                            range ? "bytes " + Num(first) + "-" + Num(last) + "/" + Num(length) : null, true, session).ConfigureAwait(false);
                        if (req.Head) continue;
                        await WriteBodyAsync(stream, output, first, last, session).ConfigureAwait(false);
                        Interlocked.Increment(ref completed);
                    }
                }
                catch (OperationCanceledException) { Interlocked.Increment(ref interrupted); }
                catch (IOException) { Interlocked.Increment(ref interrupted); }
                catch (InvalidDataException) { Interlocked.Increment(ref interrupted); }
                catch (TimeoutException) { Interlocked.Increment(ref interrupted); }
                catch (System.Net.Http.HttpRequestException) { Interlocked.Increment(ref interrupted); }
                catch (SocketException) { Interlocked.Increment(ref interrupted); }
                catch (ObjectDisposedException) { Interlocked.Increment(ref interrupted); }
                catch (InvalidOperationException) { Interlocked.Increment(ref interrupted); }
                finally { CloseClient(client); Interlocked.Decrement(ref active); }
            }
        }
        private static async Task<int> ReadHeaderAsync(NetworkStream stream, byte[] input, CancellationToken ct)
        {
            int used = 0;
            while (used < input.Length)
            {
                int next = await stream.ReadAsync(input, used, input.Length - used, ct).ConfigureAwait(false);
                if (next == 0) return 0;
                int end = used + next;
                for (int i = Math.Max(0, used - 3); i + 3 < end; i++)
                {
                    if (input[i] == 13 && input[i + 1] == 10 && input[i + 2] == 13 && input[i + 3] == 10)
                        return i + 4 == end ? i + 4 : -2; // no body or pipelining
                }
                used = end;
            }
            return -1;
        }
        private sealed class Request { public bool Head; public string Range; }
        private int Parse(byte[] input, int count, out Request req)
        {
            req = null;
            for (int i = 0; i < count; i++)
            {
                byte b = input[i];
                if (b < 32 && b != 9 && b != 13 && b != 10 || b > 126) return 400;
                if (b == 13 && (i + 1 == count || input[i + 1] != 10) || b == 10 && (i == 0 || input[i - 1] != 13)) return 400;
            }
            string text = Encoding.ASCII.GetString(input, 0, count - 4);
            string[] lines = text.Split(new[] { "\r\n" }, StringSplitOptions.None);
            if (lines.Length > 65) return 431;
            string[] start = lines[0].Split(' ');
            if (start.Length != 3 || start[2] != "HTTP/1.1" && start[2] != "HTTP/1.0") return 400;
            if (start[0] != "GET" && start[0] != "HEAD") return 405;
            if (start[1] != target) return 404;
            req = new Request { Head = start[0] == "HEAD" };
            bool seenHost = false, seenLength = false;
            for (int i = 1; i < lines.Length; i++)
            {
                string line = lines[i];
                int colon = line.IndexOf(':');
                if (colon <= 0) return 400;
                string name = line.Substring(0, colon);
                foreach (char c in name)
                    if (!(c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || "!#$%&'*+-.^_`|~".IndexOf(c) >= 0)) return 400;
                string value = line.Substring(colon + 1).Trim(' ', '\t');
                if (name.Equals("Host", StringComparison.OrdinalIgnoreCase))
                {
                    if (seenHost || !value.Equals(host, StringComparison.OrdinalIgnoreCase)) return 400;
                    seenHost = true;
                }
                else if (name.Equals("Range", StringComparison.OrdinalIgnoreCase))
                {
                    if (req.Range != null) return 400;
                    req.Range = value;
                }
                else if (name.Equals("Content-Length", StringComparison.OrdinalIgnoreCase))
                {
                    if (seenLength || value != "0") return 400;
                    seenLength = true;
                }
                else if (name.Equals("Transfer-Encoding", StringComparison.OrdinalIgnoreCase) || name.Equals("Expect", StringComparison.OrdinalIgnoreCase)) return 400;
            }
            if (start[2] == "HTTP/1.1" && !seenHost) return 400;
            return 200;
        }
        private static bool PositiveDigits(string s, out long value)
        {
            value = 0;
            if (s.Length == 0) return false;
            foreach (char c in s)
            {
                if (c < '0' || c > '9') return false;
                int digit = c - '0';
                if (value > (long.MaxValue - digit) / 10) return false;
                value = value * 10 + digit;
            }
            return true;
        }
        internal static bool TryRange(string value, long length, out long first, out long last)
        {
            first = 0; last = length - 1;
            if (!value.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase) || value.IndexOf(',') >= 0) return false;
            string spec = value.Substring(6);
            int dash = spec.IndexOf('-');
            if (dash < 0 || spec.IndexOf('-', dash + 1) >= 0) return false;
            string left = spec.Substring(0, dash), right = spec.Substring(dash + 1);
            long num;
            if (left.Length == 0)
            {
                if (!PositiveDigits(right, out num) || num == 0) return false;
                first = length - Math.Min(length, num); return true;
            }
            if (!PositiveDigits(left, out num) || num >= length) return false;
            first = num;
            if (right.Length == 0) return true;
            if (!PositiveDigits(right, out num) || num < first) return false;
            last = Math.Min(length - 1, num); return true;
        }
        private static string Num(long value) { return value.ToString(CultureInfo.InvariantCulture); }
        private async Task WriteHeaderAsync(NetworkStream stream, byte[] scratch, int status, long count,
            string contentRange, bool media, CancellationTokenSource session)
        {
            string reason;
            switch (status)
            {
                case 200: reason = "OK"; break;
                case 206: reason = "Partial Content"; break;
                case 400: reason = "Bad Request"; break;
                case 404: reason = "Not Found"; break;
                case 405: reason = "Method Not Allowed"; break;
                case 416: reason = "Range Not Satisfiable"; break;
                case 431: reason = "Request Header Fields Too Large"; break;
                default: throw new ArgumentOutOfRangeException(nameof(status));
            }
            string header = "HTTP/1.1 " + Num(status) + " " + reason + "\r\nContent-Length: " + Num(count) +
                "\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n" +
                (media ? "Accept-Ranges: bytes\r\nContent-Type: " + mime + "\r\n" : "") +
                (contentRange != null ? "Content-Range: " + contentRange + "\r\n" : "") +
                (status == 405 ? "Allow: GET, HEAD\r\n" : "") + "\r\n";
            int n = Encoding.ASCII.GetBytes(header, 0, header.Length, scratch, 0);
            await stream.WriteAsync(scratch, 0, n, session.Token).ConfigureAwait(false);
            session.CancelAfter(IdleDeadlineMs);
        }
        private async Task WriteBodyAsync(NetworkStream stream, byte[] scratch, long offset, long last, CancellationTokenSource session)
        {
            while (offset <= last)
            {
                using (var lease = await cache.AcquireAsync(offset, session.Token).ConfigureAwait(false))
                {
                    int local = checked((int)(offset - lease.Start));
                    int available = lease.Count - local;
                    while (available > 0 && offset <= last)
                    {
                        int n = (int)Math.Min(Math.Min(available, scratch.Length), last - offset + 1);
                        lease.CopyTo(local, scratch, 0, n);
                        await stream.WriteAsync(scratch, 0, n, session.Token).ConfigureAwait(false);
                        Interlocked.Add(ref written, n);
                        offset += n; local += n; available -= n;
                        session.CancelAfter(IdleDeadlineMs);
                    }
                }
            }
        }
        // Stop accepting, interrupt client sockets, invalidate all cached leases.
        // CloseAsync also awaits worker and source settlement; never blocks NUI.
        public void Dispose() { BeginClose(); }
        public Task CloseAsync() { return BeginClose(); }
        private Task BeginClose()
        {
            lock (shutdownGate)
            {
                if (closing != null) return closing;
                Interlocked.Exchange(ref closed, 1);
                try { stop.Cancel(); } catch (AggregateException) { }
                listener.Stop(); cache.Dispose();
                closing = DrainAsync();
                return closing;
            }
        }
        private async Task DrainAsync()
        {
            try { await Task.WhenAll(workers).ConfigureAwait(false); }
            finally { await cache.CloseAsync().ConfigureAwait(false); stop.Dispose(); Interlocked.Exchange(ref drained, 1); }
        }
    }
}



