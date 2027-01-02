using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using CacheProof;

namespace Hasimio.StreamProof
{
    internal sealed class MediaRequest
    {
        internal const string NativeDemoUri="https://media.w3.org/2010/05/bunny/movie.mp4";
        public int Budget,Index,Resume;
        public bool KnownOpen,ExplicitPlay,DetailedStatus,PostStartStatus;
        public byte[] Hash;
        public Uri Movie;
        public volatile PeerSource Current;
        public bool Check;public string LookupId;
        internal string ExternalVideoId,PreferredSubtitleLanguage;
        public volatile int Attempt,Total;
        public volatile string Step="lookup";
        public bool Local=>LookupId==null && !Check && Movie==null && Hash==null;
        public static MediaRequest Parse(string text){
            if(text==null || text.Length>512 || text.Any(char.IsControl))return null;
            var parts=text.Split('|');
            bool external=parts.Length==5 && (parts[0]=="play-v5:lookup"||parts[0]=="play-v5:peer");
            if((!external&&parts.Length!=3) || parts.Length<2 || !new[]{"16","30","48"}.Contains(parts[1]))return null;
            if(external && (!OnlineVideoContext.ValidId(parts[3])||!OnlineVideoContext.ValidLanguage(parts[4])))return null;
            bool postStart=external || parts[0].StartsWith("play-v4:",StringComparison.Ordinal);
            bool detailed=postStart || parts[0].StartsWith("play-v3:",StringComparison.Ordinal);
            bool explicitPlay=detailed || parts[0].StartsWith("play-v2:",StringComparison.Ordinal);
            if(explicitPlay)parts[0]=parts[0].Substring("play-v2:".Length);
            var r=new MediaRequest{Budget=int.Parse(parts[1]),ExplicitPlay=explicitPlay,DetailedStatus=detailed,PostStartStatus=postStart};
            if(external){r.ExternalVideoId=parts[3];r.PreferredSubtitleLanguage=parts[4];}
            if(parts[0]=="clip" && parts[2]=="v1")return r;
            if(parts[0]=="torrentio" && parts[2]=="tt1254207"){r.Check=true;return r;}

            if(parts[0]=="lookup"){
                var match=Regex.Match(parts[2],@"\A(tt[0-9]{5,12}(?::[0-9]{1,4}:[0-9]{1,5})?)(?:/([1-9][0-9]{0,4}))?\z");
                if(!match.Success)return null;
                r.LookupId=match.Groups[1].Value;
                if(external&&r.LookupId!=r.ExternalVideoId)return null;
                if(match.Groups[2].Success){r.Resume=int.Parse(match.Groups[2].Value);if(r.Resume>=21600)return null;}
                return r;
            }
            if(parts[0]=="peer"){
                var m=Regex.Match(parts[2],@"\A([a-f0-9]{40})/(-1|0|[1-9][0-9]{0,2})(?:/([1-9][0-9]{0,4}))?\z");
                if(!m.Success || int.Parse(m.Groups[2].Value)>255)return null;
                if(m.Groups[3].Success){r.Resume=int.Parse(m.Groups[3].Value);if(r.Resume>=21600)return null;}
                r.Index=int.Parse(m.Groups[2].Value);
                r.Hash=Enumerable.Range(0,20).Select(i=>Convert.ToByte(m.Groups[1].Value.Substring(i*2,2),16)).ToArray();
                return r;
            }
            // The legacy TV HTTP transport cannot bind an arbitrary user DNS
            // preflight to the address it actually connects to. Fail closed
            // for custom native rolling-cache URLs. The known fixed open demo,
            // offline clip and normal peer/catalog routes remain explicit.
            if(parts[0]!="mp4" || parts[2]!=NativeDemoUri)return null;
            r.Movie=new Uri(NativeDemoUri);return r;
        }
        public async Task<IChunkSource> Open(string file,CancellationToken cancel){
            cancel.ThrowIfCancellationRequested();
            if(LookupId!=null || Check || Hash!=null){
                MediaRequest[] matches;
                if(Hash!=null) matches=new[]{this}; // Never change a manually selected file.
                else{
                    try{matches=await TorrentioCheck.Get(LookupId??"tt1254207",cancel).ConfigureAwait(false);}
                    catch(IOException ex){if(Regex.IsMatch(ex.Message,@"^status-[345][0-9]{2}$"))Step=ex.Message;throw;}
                }
                if(matches.Length==0){Step="empty";throw new IOException("No playable files.");}
                Total=matches.Length;
                // Keep one budget across alternatives, not another two minutes per file.
                using(var startup=CancellationTokenSource.CreateLinkedTokenSource(cancel)){
                    startup.CancelAfter(105000);
                    return await PlaybackCandidates.OpenReady<MediaRequest,PeerSource>(matches,async (match,ct)=>{
                        Attempt++;Current=null;Hash=match.Hash;Index=match.Index;
                        KnownOpen=BitConverter.ToString(Hash).Replace("-","").ToLowerInvariant()=="dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c";
                        bool pair=(LookupId=="tt1254207" || Check) && Budget>=30 && !KnownOpen;
                        Step="tracker";
                        var connected=await PeerSource.Open(Hash,Index,ct,step=>Step=step,budget:Budget*1000000,pair:pair).ConfigureAwait(false);
                        Current=connected;
                        return connected;
                    },async (connected,ct)=>{
                        if((LookupId=="tt1254207" || Check) && Budget>=30 && !KnownOpen && connected.Length==276134947){
                            Step="pair";
                            try{await connected.AddMirror(Parse("peer|30|dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c/-1").Hash,ct).ConfigureAwait(false);}
                            catch(Exception){ct.ThrowIfCancellationRequested();}
                        }
                        Step="buffer";
                        await connected.PrimeAsync((int)Math.Min(13000000,Math.Max(5000000,connected.Length/24)),ct).ConfigureAwait(false);
                    },async connected=>{await connected.CloseAsync().ConfigureAwait(false);Current=null;},
                    matches.Length==1?100000:30000,startup.Token).ConfigureAwait(false);
                }
            }
            Step="source";
            if(Movie!=null){
                if(Movie.AbsoluteUri!=NativeDemoUri)throw new IOException("Unverified native origin");
                var addresses=await SourceStartup.AwaitBounded(Dns.GetHostAddressesAsync(Movie.Host),5000,cancel).ConfigureAwait(false);
                cancel.ThrowIfCancellationRequested();
                if(!addresses.Any() || !addresses.All(ip=>ip.AddressFamily==System.Net.Sockets.AddressFamily.InterNetwork
                    ?Tracker.Public(ip):((ip.GetAddressBytes()[0]&0xe0)==0x20 && !ip.ToString().StartsWith("2001:db8:"))))
                    throw new IOException("Non-public address");
                return await HttpsRangeChunkSource.OpenAsync(Movie,new Uri("https://"+Movie.Host+"/"),cancel).ConfigureAwait(false);
            }
            if(!FixtureConsumption.Matches(file))throw new IOException();
            return new FileChunkSource(file);
        }
    }
}
