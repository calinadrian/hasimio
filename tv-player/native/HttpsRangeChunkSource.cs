using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;
using CacheProof;

namespace Hasimio.StreamProof
{
    // Opt-in source for one explicitly approved HTTPS origin and one immutable
    // resource. Always requires a strong validator and exact byte ranges.
    // No disk cache, credentials, cookies, proxies, redirects, TLS exceptions,
    // automatic decompression, discovery, URL rewriting or full-file fallback.
    public sealed class HttpsRangeChunkSource : IChunkSource, IDisposable
    {
        public const int DefaultRequestTimeoutMs = 8000;
        public const int MaximumParallelRequests = 2;
        private readonly Uri uri;
        private readonly HttpClient client;
        private readonly EntityTagHeaderValue etag;
        private readonly int timeoutMs;
        private readonly SemaphoreSlim slots = new SemaphoreSlim(MaximumParallelRequests, MaximumParallelRequests);
        private readonly CancellationTokenSource shutdown = new CancellationTokenSource();
        private readonly CancellationToken shutdownToken;
        private int disposed;
        public long Length { get; }

        private HttpsRangeChunkSource(Uri uri, HttpClient client, RangeProof proof, int timeoutMs)
        {
            this.uri = uri; this.client = client; etag = proof.Tag; Length = proof.Length;
            this.timeoutMs = timeoutMs; shutdownToken = shutdown.Token;
        }

        // The authorized origin is an explicit choice, NOT obtained from the
        // source's redirects or remote metadata. Require only scheme/host/port.
        public static Task<HttpsRangeChunkSource> OpenAsync(Uri source, Uri explicitlyAuthorizedOrigin,
            CancellationToken cancellation = default(CancellationToken))
        {
            Validate(source, explicitlyAuthorizedOrigin);
            cancellation.ThrowIfCancellationRequested();
            var handler = new HttpClientHandler
            {
                AllowAutoRedirect = false,
                UseCookies = false,
                UseProxy = false,
                UseDefaultCredentials = false,
                Credentials = null,
                PreAuthenticate = false,
                AutomaticDecompression = DecompressionMethods.None,
                MaxResponseHeadersLength = 16,
                MaxConnectionsPerServer = MaximumParallelRequests
            };
            // Deliberately leave platform TLS certificate/hostname validation untouched.
            return OpenCoreAsync(source, handler, DefaultRequestTimeoutMs, cancellation);
        }

#if HTTPS_RANGE_TESTS || OFFLINE_CLIP
        // For isolated offline tests only. Neither live builds nor
        // the production library expose arbitrary handler injection.
        internal static Task<HttpsRangeChunkSource> OpenWithFakeHandlerAsync(Uri source, Uri origin,
            HttpMessageHandler fake, int timeoutMs = DefaultRequestTimeoutMs,
            CancellationToken cancellation = default(CancellationToken))
        {
            Validate(source, origin);
            if (fake == null) throw new ArgumentNullException(nameof(fake));
            if (timeoutMs < 10 || timeoutMs > 30000) throw new ArgumentOutOfRangeException(nameof(timeoutMs));
            cancellation.ThrowIfCancellationRequested();
            return OpenCoreAsync(source, fake, timeoutMs, cancellation);
        }
#endif
        private static void Validate(Uri source, Uri origin)
        {
            if (!PlainHttps(source) || !PlainHttps(origin) || origin.AbsolutePath != "/" ||
                !String.Equals(source.IdnHost, origin.IdnHost, StringComparison.OrdinalIgnoreCase) || source.Port != origin.Port)
                throw new ArgumentException("An explicitly approved, matching HTTPS origin and credential-free resource are required");
        }
        private static bool PlainHttps(Uri value)
        {
            // Conservative proof scope: DNS HTTPS hosts only, no local names,
            // numeric addresses, credentials, queries (potential bearer tokens),
            // fragments or nonstandard authority forms. No DNS lookup here.
            if (value == null || !value.IsAbsoluteUri || value.Scheme != Uri.UriSchemeHttps ||
                value.HostNameType != UriHostNameType.Dns || value.IdnHost.IndexOf('.') < 0 ||
                value.IdnHost.EndsWith(".", StringComparison.Ordinal) || value.IdnHost.EndsWith(".local", StringComparison.OrdinalIgnoreCase) ||
                value.IdnHost.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase) ||
                value.UserInfo.Length != 0 || value.Query.Length != 0 || value.Fragment.Length != 0) return false;
            return value.GetComponents(UriComponents.StrongAuthority, UriFormat.UriEscaped).IndexOf('@') < 0;
        }
        private static async Task<HttpsRangeChunkSource> OpenCoreAsync(Uri source, HttpMessageHandler handler,
            int timeoutMs, CancellationToken cancellation)
        {
            var client = new HttpClient(handler, true) { Timeout = Timeout.InfiniteTimeSpan };
            try
            {
                RangeProof proof;
                using (var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellation))
                {
                    deadline.CancelAfter(timeoutMs);
                    try { proof = await ReadExactAsync(client, source, 0, new byte[1], null, null, deadline.Token).ConfigureAwait(false); }
                    catch (OperationCanceledException) when (!cancellation.IsCancellationRequested) { throw new TimeoutException("HTTPS range probe timed out"); }
                }
                return new HttpsRangeChunkSource(source, client, proof, timeoutMs);
            }
            catch { client.Dispose(); throw; }
        }

        public async Task<int> FillAsync(long offset, byte[] destination, CancellationToken cancellation)
        {
            if (destination == null) throw new ArgumentNullException(nameof(destination));
            if (destination.Length <= 0 || destination.Length > RollingCache.MaxChunkBytes || offset < 0 || offset >= Length || destination.Length > Length - offset)
                throw new ArgumentOutOfRangeException(nameof(offset));
            if (Volatile.Read(ref disposed) != 0) throw new ObjectDisposedException(nameof(HttpsRangeChunkSource));
            cancellation.ThrowIfCancellationRequested();
            using (var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellation, shutdownToken))
            {
                // Bound queueing plus request/headers/body/EOF as one operation.
                deadline.CancelAfter(timeoutMs);
                bool acquired = false;
                try
                {
                    await slots.WaitAsync(deadline.Token).ConfigureAwait(false); acquired = true;
                    await ReadExactAsync(client, uri, offset, destination, Length, etag, deadline.Token).ConfigureAwait(false);
                    return destination.Length;
                }
                catch (OperationCanceledException) when (!cancellation.IsCancellationRequested && !shutdownToken.IsCancellationRequested)
                { throw new TimeoutException("HTTPS range read timed out"); }
                finally { if (acquired) slots.Release(); }
            }
        }
        private sealed class RangeProof { public long Length; public EntityTagHeaderValue Tag; }

        private static void CloseQuietly(IDisposable value)
        {
            // Cancellation closes the HTTP response/stream to interrupt legacy
            // HTTP transports whose ReadAsync cancellation is only cooperative.
            // We nevertheless await the original read to completion, retaining
            // the cache reservation until the source truly releases its array.
            try { value.Dispose(); } catch (Exception) { /* Cancellation callback must never throw on a timer thread. */ }
        }

        private static bool SingleHeader(HttpHeaders headers, string name)
        {
            System.Collections.Generic.IEnumerable<string> values;
            if (!headers.TryGetValues(name, out values)) return false;
            using (var items = values.GetEnumerator()) return items.MoveNext() && !items.MoveNext();
        }

        private static async Task<RangeProof> ReadExactAsync(HttpClient client, Uri uri, long offset, byte[] destination,
            long? expectedLength, EntityTagHeaderValue expectedTag, CancellationToken cancellation)
        {
            long end = checked(offset + destination.Length - 1L);
            using (var request = new HttpRequestMessage(HttpMethod.Get, uri))
            {
                request.Headers.Range = new RangeHeaderValue(offset, end);
                request.Headers.AcceptEncoding.Add(new StringWithQualityHeaderValue("identity"));
                request.Headers.CacheControl = new CacheControlHeaderValue { NoCache = true, NoStore = true };
                if (expectedTag != null) request.Headers.IfMatch.Add(expectedTag);
                try
                {
                    using (var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellation).ConfigureAwait(false))
                    using (cancellation.Register(() => CloseQuietly(response)))
                    {
                        cancellation.ThrowIfCancellationRequested();
                        // A 200 fallback may be a massive resource. Do not read it.
                        if (response.StatusCode != HttpStatusCode.PartialContent || response.Content == null)
                            throw new IOException("Exact HTTPS 206 range response required");
                        if (response.RequestMessage != null && response.RequestMessage.RequestUri != uri)
                            throw new IOException("Unexpected response resource");
                        var headers = response.Content.Headers;
                        if (!SingleHeader(headers, "Content-Range") || !SingleHeader(headers, "Content-Length") || !SingleHeader(response.Headers, "ETag"))
                            throw new IOException("Missing or duplicate required HTTPS range header");
                        var range = headers.ContentRange;
                        var tag = response.Headers.ETag;
                        if (range == null || !String.Equals(range.Unit, "bytes", StringComparison.OrdinalIgnoreCase) ||
                            !range.HasRange || !range.HasLength || range.From != offset || range.To != end ||
                            range.Length.Value <= end || (expectedLength.HasValue && range.Length.Value != expectedLength.Value) ||
                            headers.ContentLength != destination.Length)
                            throw new IOException("Mismatched HTTPS range geometry");
                        if (tag == null || tag.IsWeak || tag.Tag == "*" || tag.Tag.Length < 2 || tag.Tag.Length > 512 ||
                            (expectedTag != null && !String.Equals(tag.Tag, expectedTag.Tag, StringComparison.Ordinal)))
                            throw new IOException("Missing or changed strong HTTPS resource validator");
                        if (headers.ContentEncoding.Count != 0 || response.Headers.TransferEncoding.Count != 0 ||
                            (headers.ContentType != null && headers.ContentType.MediaType.StartsWith("multipart/", StringComparison.OrdinalIgnoreCase)))
                            throw new IOException("Unexpected HTTPS body framing or encoding");
                        using (Stream stream = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                        using (cancellation.Register(() => CloseQuietly(stream)))
                        {
                            cancellation.ThrowIfCancellationRequested();
                            int seen = 0;
                            while (seen < destination.Length)
                            {
                                int n = await stream.ReadAsync(destination, seen, destination.Length - seen, cancellation).ConfigureAwait(false);
                                if (n <= 0 || n > destination.Length - seen) throw new EndOfStreamException("Truncated or invalid HTTPS range body");
                                seen += n;
                            }
                            // Consume one extra byte only; never allocate a second payload.
                            // HTTP framing defines EOF on the legitimate response length.
                            var extra = new byte[1];
                            if (await stream.ReadAsync(extra, 0, 1, cancellation).ConfigureAwait(false) != 0)
                                throw new IOException("Overlong HTTPS range body");
                            cancellation.ThrowIfCancellationRequested();
                        }
                        return new RangeProof { Length = range.Length.Value, Tag = tag };
                    }
                }
                catch (Exception) when (cancellation.IsCancellationRequested)
                { throw new OperationCanceledException(cancellation); }
            }
        }

        // Owner must close/drain the cache/bridge before releasing this source.
        // Defensive cancellation still interrupts any outstanding source request
        // without disposing its semaphore out from under active waiters.
        public void Dispose()
        {
            if (Interlocked.Exchange(ref disposed, 1) != 0) return;
            try { shutdown.Cancel(); } catch (AggregateException) { }
            client.Dispose();
            // Never use slots.AvailableWaitHandle; these are managed-only objects.
            // Lifetime is bounded by the source instance and settled operations.
        }
    }
}


