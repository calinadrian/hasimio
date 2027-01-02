using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using CacheProof;

namespace Hasimio.StreamProof
{
    // Explicit, authorized, immutable local fixture. No URI, no network path,
    // no deletion, no persistent cache; only bounded reads to the caller's array.
    public sealed class FileChunkSource : IChunkSource
    {
        private readonly string path;
        public long Length { get; }
        public FileChunkSource(string absoluteLocalPath)
        {
            if (String.IsNullOrEmpty(absoluteLocalPath) || !Path.IsPathRooted(absoluteLocalPath) ||
                absoluteLocalPath.StartsWith("\\\\", StringComparison.Ordinal) || absoluteLocalPath.StartsWith("//", StringComparison.Ordinal))
                throw new ArgumentException("An explicitly selected local file is required", nameof(absoluteLocalPath));
            path = Path.GetFullPath(absoluteLocalPath);
            Length = new FileInfo(path).Length;
            if (Length <= 0) throw new ArgumentException("Empty file", nameof(absoluteLocalPath));
        }
        public async Task<int> FillAsync(long offset, byte[] destination, CancellationToken cancellation)
        {
            if (destination == null) throw new ArgumentNullException(nameof(destination));
            if (destination.Length > RollingCache.MaxChunkBytes || offset < 0 || offset > Length || destination.Length > Length - offset)
                throw new ArgumentOutOfRangeException(nameof(offset));
            cancellation.ThrowIfCancellationRequested();
            using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 4096, true))
            {
                if (file.Length != Length) throw new IOException("Local source size changed");
                file.Seek(offset, SeekOrigin.Begin);
                int total = 0;
                while (total < destination.Length)
                {
                    int n = await file.ReadAsync(destination, total, destination.Length - total, cancellation).ConfigureAwait(false);
                    if (n == 0) throw new EndOfStreamException("Local source changed");
                    total += n;
                }
                return total;
            }
        }
    }
}
