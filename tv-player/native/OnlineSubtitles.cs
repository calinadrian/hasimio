using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Globalization;

namespace Hasimio.StreamProof
{
    // Match the existing Hasimio OpenSubtitles integration's fixed origin
    // and numeric file IDs. Only explicit current-title requests use these.
    // No cookies, credentials, forwarded result URLs, file writes or logs.
    internal static class OnlineVideoContext
    {
        internal static bool ValidId(string s)=>s!=null && s.Length<=30 &&
            Regex.IsMatch(s,@"\Att[0-9]{5,12}(?::[0-9]{1,4}:[0-9]{1,5})?\z");
        internal static bool ValidLanguage(string s)=>s!=null && s.Length<=6 &&
            Regex.IsMatch(s,@"\A[a-z]{2,3}(?:-[a-z]{2})?\z");
    }

    internal sealed class OnlineSubtitle
    {
        internal readonly string File,Language,Release;
        internal OnlineSubtitle(string file,string language,string release)
        {File=file;Language=language;Release=release;}
    }

    internal static class OnlineSubtitles
    {
        internal const int SearchBytes=512*1024,FileBytes=1024*1024, MaxResults=256;
        const string SearchOrigin="https://opensubtitles-v3.strem.io";
        const string FileOrigin="https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/";
        static readonly Regex ResultUrl=new Regex(@"\Ahttps://subs[0-9]{0,4}\.strem\.io/[a-z-]{1,16}/download/subencoding-stremio-utf8/src-api/file/([0-9]{1,12})\z");
        [DataContract] sealed class Page {[DataMember(Name="subtitles")]public Row[] Subtitles {get;set;}}
        [DataContract] sealed class Row {
            [DataMember(Name="url")]public string Url {get;set;}
            [DataMember(Name="lang")]public string Language {get;set;}
            [DataMember(Name="subtitleFileName")]public string FileName {get;set;}
            [DataMember(Name="movieReleaseName")]public string Release {get;set;}
        }
#if LOCAL_TEST
        internal static Func<HttpMessageHandler> TestHandlerFactory;
#endif
        internal static OnlineSubtitle[] ParseResults(byte[] bytes,string preferred)
        {
            if(bytes==null||bytes.Length>SearchBytes)throw new InvalidDataException();
            var parser=new DataContractJsonSerializer(typeof(Page),new DataContractJsonSerializerSettings{MaxItemsInObjectGraph=12000});
            Page page;using(var input=new MemoryStream(bytes,false))page=(Page)parser.ReadObject(input);
            if(page?.Subtitles==null)throw new InvalidDataException();
            var items=new List<OnlineSubtitle>();var seen=new HashSet<string>(StringComparer.Ordinal);
            foreach(var row in page.Subtitles){
                if(row?.Url==null||row.Url.Length>255||row.Language==null||row.Language.Length>6)continue;
                var match=ResultUrl.Match(row.Url);if(!match.Success)continue;
                string language=row.Language.ToLowerInvariant();
                if(!OnlineVideoContext.ValidLanguage(language))continue;
                string id=match.Groups[1].Value;if(!seen.Add(id))continue;
                string release=CaptionInbox.Plain(String.IsNullOrWhiteSpace(row.FileName)?row.Release:row.FileName);
                release=release.Replace('\n',' ');if(release.Length>68)release=release.Substring(0,68);
                items.Add(new OnlineSubtitle(id,SubtitleLanguages.Normalize(language),String.IsNullOrWhiteSpace(release)?"Release unavailable":release));
            }
            // Keep a useful set of distinct languages, and a bounded number
            // of versions per language. No unearned exact-release claims.
            string want=SubtitleLanguages.Normalize(preferred);
            var groups=items.GroupBy(x=>x.Language).OrderBy(g=>g.Key==want?0:g.Key.Split('-')[0]==want.Split('-')[0]?1:g.Key=="ro"?2:g.Key=="en"?3:4)
                .ThenBy(g=>SubtitleLanguages.Display(g.Key),StringComparer.OrdinalIgnoreCase);
            var ordered=groups.Take(64).Select(g=>g.Take(12).ToArray()).ToArray();
            // Every offered language gets a representative before extra
            // versions consume the overall list budget.
            var bounded=new List<OnlineSubtitle>(MaxResults);
            for(int version=0;version<12&&bounded.Count<MaxResults;version++)
                foreach(var group in ordered){if(version<group.Length)bounded.Add(group[version]);if(bounded.Count>=MaxResults)break;}
            return bounded.ToArray();
        }
        internal static async Task<OnlineSubtitle[]> SearchAsync(string video,string preferred,CancellationToken cancel)
        {
            if(!OnlineVideoContext.ValidId(video)||!OnlineVideoContext.ValidLanguage(preferred))throw new ArgumentException();
            var uri=new Uri(SearchOrigin+"/subtitles/"+(video.Contains(":")?"series":"movie")+"/"+Uri.EscapeDataString(video)+".json");
            var bytes=await Fetch(uri,SearchBytes,20000,cancel).ConfigureAwait(false);
            cancel.ThrowIfCancellationRequested();return ParseResults(bytes,preferred);
        }
        internal static async Task<TimedCaptionTrack> DownloadAsync(OnlineSubtitle selected,CancellationToken cancel)
        {
            if(selected==null||!Regex.IsMatch(selected.File??"",@"\A[0-9]{1,12}\z"))throw new ArgumentException();
            var bytes=await Fetch(new Uri(FileOrigin+selected.File),FileBytes,30000,cancel).ConfigureAwait(false);
            cancel.ThrowIfCancellationRequested();return TimedCaptionTrack.Parse(bytes);
        }
        static HttpMessageHandler Handler()
        {
#if LOCAL_TEST
            // Host tests must inject a local, in-memory provider. Deliberately
            // fail closed if a test accidentally tries a real network call.
            if(TestHandlerFactory!=null)return TestHandlerFactory();
            throw new InvalidOperationException("Native subtitle host tests require a fake handler.");
#else
            return new HttpClientHandler{UseCookies=false,UseProxy=false,UseDefaultCredentials=false,AllowAutoRedirect=false,AutomaticDecompression=DecompressionMethods.None};
#endif
        }
        static async Task<byte[]> Fetch(Uri uri,int cap,int milliseconds,CancellationToken cancel)
        {
            // All callers construct exact fixed HTTPS URLs. Never follow a
            // URL from the subtitle list or a redirect, and don't forward auth.
            if(uri.Scheme!="https" || !uri.IsDefaultPort || !String.IsNullOrEmpty(uri.UserInfo)|| !String.IsNullOrEmpty(uri.Query)||
                !String.IsNullOrEmpty(uri.Fragment) || (uri.Host!="opensubtitles-v3.strem.io"&&uri.Host!="subs5.strem.io"))
                throw new InvalidDataException();
            cancel.ThrowIfCancellationRequested();
            using(var limit=CancellationTokenSource.CreateLinkedTokenSource(cancel))
            using(var client=new HttpClient(Handler())){
                limit.CancelAfter(milliseconds);
                client.Timeout=TimeSpan.FromMilliseconds(milliseconds);
                using(var request=new HttpRequestMessage(HttpMethod.Get,uri)){
                    request.Headers.AcceptEncoding.ParseAdd("identity");
                    using(var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,limit.Token).ConfigureAwait(false))
                    using(limit.Token.Register(()=>response.Dispose())){
                        if(response.StatusCode!=HttpStatusCode.OK || response.RequestMessage?.RequestUri?.AbsoluteUri!=uri.AbsoluteUri)
                            throw new IOException("Online subtitle response unavailable.");
                        if(response.Content==null || response.Content.Headers.ContentLength>cap ||
                            response.Content.Headers.ContentEncoding.Any(x=>!String.Equals(x,"identity",StringComparison.OrdinalIgnoreCase)))throw new InvalidDataException();
                        using(var source=await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                        using(var target=new MemoryStream()){
                            var buffer=new byte[8192];
                            while(true){
                                limit.Token.ThrowIfCancellationRequested();
                                int n=await source.ReadAsync(buffer,0,buffer.Length,limit.Token).ConfigureAwait(false);
                                if(n==0)break;if(target.Length+n>cap)throw new InvalidDataException();
                                target.Write(buffer,0,n);
                            }
                            limit.Token.ThrowIfCancellationRequested();return target.ToArray();
                        }
                    }
                }
            }
        }
    }

    // SRT and WebVTT UTF-8 only; parse immutable bounded cues in memory.
    // Rendering uses the SDK media clock, not a wall-clock timeout or network
    // event. Overlapping cues and arbitrary seek directions are supported.
    internal sealed class TimedCaptionTrack
    {
        internal const int MaxCues=10000;
        const int MaxLines=50000;
        sealed class Cue {internal int Start,End;internal string Text;}
        readonly Cue[] cues;
        readonly int[] maxEnd;
        TimedCaptionTrack(Cue[] sorted)
        {
            cues=sorted;maxEnd=new int[cues.Length];int end=0;
            for(int i=0;i<cues.Length;i++)maxEnd[i]=end=Math.Max(end,cues[i].End);
        }
        internal int Count=>cues.Length;
        const string Stamp=@"(?:(?<h>[0-9]{1,2}):)?(?<m>[0-5][0-9]):(?<s>[0-5][0-9])[.,](?<ms>[0-9]{3})";
        static readonly Regex TimeLine=new Regex(@"\A(?<a>("+Stamp+@"))[ \t]+-->[ \t]+(?<b>("+Stamp+@"))(?:[ \t][^\r\n]{0,100})?\z");
        static readonly Regex TimeValue=new Regex(@"\A"+Stamp+@"\z");
        static readonly Regex Formatting=new Regex(@"</?(?:i|b|u)>|</?font(?:\s+[^<>]{0,80})?>|</?c(?:\.[a-zA-Z0-9_-]{1,24})*>|\{\\an[1-9]\}",RegexOptions.IgnoreCase);
        static int Time(string value){
            var m=TimeValue.Match(value);if(!m.Success)return -1;
            return ((m.Groups["h"].Success?Int32.Parse(m.Groups["h"].Value,CultureInfo.InvariantCulture):0)*3600+
                Int32.Parse(m.Groups["m"].Value,CultureInfo.InvariantCulture)*60+Int32.Parse(m.Groups["s"].Value,CultureInfo.InvariantCulture))*1000+
                Int32.Parse(m.Groups["ms"].Value,CultureInfo.InvariantCulture);
        }
        internal static TimedCaptionTrack Parse(byte[] bytes)
        {
            if(bytes==null||bytes.Length==0||bytes.Length>OnlineSubtitles.FileBytes)throw new InvalidDataException("Unsupported subtitle file.");
            string text=new UTF8Encoding(false,true).GetString(bytes).TrimStart('\ufeff');
            var found=new List<Cue>();string first=null;int lines=0,start=-1,end=-1;
            var payload=new StringBuilder(240);bool skip=false;
            Action commit=()=>{
                if(start>=0&&end>start&&payload.Length>0){
                    string plain=CaptionInbox.Plain(WebUtility.HtmlDecode(Formatting.Replace(payload.ToString(),"")));
                    if(plain.Length>0){if(found.Count>=MaxCues)throw new InvalidDataException("Too many subtitle cues.");found.Add(new Cue{Start=start,End=end,Text=plain});}
                }
                first=null;start=end=-1;payload.Clear();skip=false;
            };
            using(var reader=new StringReader(text)){
                string line;while((line=reader.ReadLine())!=null){
                    if(++lines>MaxLines||line.Length>4096)throw new InvalidDataException("Subtitle file exceeds limits.");
                    if(String.IsNullOrWhiteSpace(line)){commit();continue;}
                    if(skip)continue;
                    if(start<0){
                        if(first==null&&(line.StartsWith("WEBVTT",StringComparison.Ordinal)||line=="NOTE"||line.StartsWith("NOTE ",StringComparison.Ordinal)||line=="STYLE"||line=="REGION")){skip=true;continue;}
                        var match=line.Length<=256?TimeLine.Match(line):null;
                        if(match!=null&&match.Success){
                            start=Time(match.Groups["a"].Value);end=Time(match.Groups["b"].Value);
                            if(start<0||end<=start||end-start>300000){skip=true;start=end=-1;}
                        }else if(first==null){first=line;}
                        else{skip=true;}
                    }else if(payload.Length<960){
                        if(payload.Length>0)payload.Append('\n');
                        payload.Append(line,0,Math.Min(960-payload.Length,line.Length));
                    }
                }
                commit();
            }
            if(found.Count==0)throw new InvalidDataException("No supported subtitle cues.");
            return new TimedCaptionTrack(found.OrderBy(c=>c.Start).ThenBy(c=>c.End).ToArray());
        }
        internal string At(int position)
        {
            int lo=0,hi=cues.Length;
            while(lo<hi){int mid=lo+(hi-lo)/2;if(cues[mid].Start<=position)lo=mid+1;else hi=mid;}
            var shown=new List<string>(3);
            for(int i=lo-1;i>=0&&maxEnd[i]>position&&shown.Count<3;i--)if(cues[i].End>position)shown.Add(cues[i].Text);
            if(shown.Count==0)return "";shown.Reverse();return CaptionInbox.Plain(String.Join("\n",shown));
        }
    }
}
