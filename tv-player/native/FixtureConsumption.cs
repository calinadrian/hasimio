using System;
using System.IO;
using System.Security.Cryptography;

// Only the exact generated, immutable, bundled fixture has this mapping.
// Derived by fixture-watermarks.py from both tracks' sample offsets, DTS,
// composition offsets and duration with 3-second lag. This is not a generic
// bitrate guess or a claim that bytes delivered to the decoder were watched.
static class FixtureConsumption
{
    const string ExpectedSha="7804e56a1e32e016fac991b2bd51aa79b86edd6f0b0e58fff0d37b587a2a3157";
    static readonly long[] safePrefix={0,0,0,0,119606,243664,373688,507819,630091,750852,882489,1014469,1135361};
    internal static bool Matches(string path)
    {
        using(var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read,4096))using(var sha=SHA256.Create())
            return file.Length==1515347&&String.Equals(BitConverter.ToString(sha.ComputeHash(file)).Replace("-",""),ExpectedSha,StringComparison.OrdinalIgnoreCase);
    }
    internal static long AtPlaybackPosition(int milliseconds){return safePrefix[Math.Max(0,Math.Min(milliseconds/1000,safePrefix.Length-1))];}
}
