using System;
using System.Collections.Generic;

// The protocol owns only two fixed application fields. Other OS transport
// metadata is untrusted, unconsumed and never read or treated as a command.
internal static class ProtocolPolicy
{
    public const string IntentKey = "hasimio.proof.intent";
    public const string NonceKey = "hasimio.proof.nonce";
    public const string Intent = "play-generated-v1";
    public sealed class Projection
    {
        public int Total, IntentKeys, NonceKeys, Ignored;
        public bool EnvelopeValid;
        public bool IsValid => EnvelopeValid && IntentKeys == 1 && NonceKeys == 1;
    }
    public static Projection Project(IEnumerable<string> keys)
    {
        var r = new Projection { EnvelopeValid = true };
        if (keys == null) { r.EnvelopeValid = false; return r; }
        var unique = new HashSet<string>(StringComparer.Ordinal);
        foreach (var key in keys)
        {
            r.Total++;
            if (r.Total > 16 || String.IsNullOrEmpty(key) || key.Length > 128 || !unique.Add(key))
            { r.EnvelopeValid = false; return r; }
            foreach (char c in key) if (Char.IsControl(c)) { r.EnvelopeValid = false; return r; }
            if (String.Equals(key, IntentKey, StringComparison.Ordinal)) r.IntentKeys++;
            else if (String.Equals(key, NonceKey, StringComparison.Ordinal)) r.NonceKeys++;
            else if (key.StartsWith("hasimio.", StringComparison.OrdinalIgnoreCase)) { r.EnvelopeValid = false; return r; }
            else r.Ignored++;
        }
        return r;
    }
    public static bool IsNonce(string value)
    {
        if (value == null || value.Length != 32) return false;
        foreach (char c in value) if (!(c >= '0' && c <= '9') && !(c >= 'a' && c <= 'f')) return false;
        return true;
    }
}

