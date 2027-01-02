using System;
using System.Collections.Generic;

namespace Hasimio.StreamProof
{
    internal enum SeekResult { Pending, Slow, Reached, Unconfirmed, Failed, Interrupted }

    internal static class PlaybackNavigation
    {
        internal const int SeekNoticeMs=6000, SeekDeadlineMs=50000, CloseEscapeMs=10000;
        internal static bool MayExitClosing(long elapsed){return elapsed>=CloseEscapeMs;}
        internal static int Target(int position,int duration,int delta)
        {
            if(duration<1000)return position;
            return (int)Math.Max(0L,Math.Min(duration-500L,(long)position+delta));
        }
        // SDK seek completion may report the nearest keyframe rather than the
        // requested position. Do not terminate an otherwise usable stream for
        // that mismatch; one pending SDK seek owns the transport until settled.
        internal static SeekResult EvaluateSeek(bool done,bool faulted,int position,int target,long elapsed,bool usable,bool advancing)
        {
            if(faulted)return usable?SeekResult.Failed:SeekResult.Interrupted;
            if(done)
            {
                if(usable && Math.Abs((long)position-target)<=1300)return SeekResult.Reached;
                if(elapsed>=SeekNoticeMs)return usable?SeekResult.Unconfirmed:SeekResult.Interrupted;
            }
            if(elapsed>=SeekDeadlineMs)return usable && advancing?SeekResult.Unconfirmed:SeekResult.Interrupted;
            return elapsed>=SeekNoticeMs?SeekResult.Slow:SeekResult.Pending;
        }
    }

    internal sealed class ControlVisibility
    {
        long until=-1;
        internal void Reveal(long now){until=now+5000;}
        internal void Hide(){until=-1;}
        internal bool Visible(long now,bool paused,bool seeking){return paused || seeking || now<until;}
    }

    // Repeat events from a held remote transport key only count once; a key
    // release permits a new intentional press. Silence also releases the
    // fallback latch on remotes that omit key-up.
    internal sealed class RemoteTransport
    {
        readonly Dictionary<string,long> seen=new Dictionary<string,long>();
        internal bool Press(string key,long now)
        {
            long last;
            bool repeat=seen.TryGetValue(key,out last) && now-last<750;
            seen[key]=now;return !repeat;
        }
        internal void Release(string key){seen.Remove(key);}
    }
}
