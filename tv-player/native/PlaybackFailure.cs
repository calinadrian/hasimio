using System.Text.RegularExpressions;

namespace Hasimio.StreamProof
{
    // Only fixed stage labels cross the native app-control boundary.
    // The title, hash, file name, URL, IP and exception message never do.
    internal static class PlaybackFailure
    {
        internal static string Opening(string stage)
        {
            switch(stage)
            {
                case "lookup": case "empty": case "tracker": case "no-peers":
                case "metadata": case "buffer": case "pieces": case "source":
                    return stage;
                case "pair": return "buffer";
                default: return stage!=null && Regex.IsMatch(stage,@"\Astatus-[345][0-9]{2}\z")?"lookup":"source";
            }
        }

        internal static string Result(bool detailed,string stage,bool afterStart=false,bool duringSeek=false,bool postStatus=false)
        {
            if(!detailed)return "error-clean";
            if(afterStart)return postStatus?(duringSeek?"error-seek-clean":"error-interrupted-clean"):"error-decoder-clean";
            switch(stage)
            {
                case "lookup": case "empty": case "tracker": case "no-peers":
                case "metadata": case "buffer": case "pieces": case "decoder": case "timeout": case "source":
                    return "error-"+stage+"-clean";
                default: return "error-source-clean";
            }
        }
    }
}
