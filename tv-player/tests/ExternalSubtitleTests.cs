using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using Hasimio.StreamProof;

internal static class ExternalSubtitleTests
{
    static void Check(bool yes,string msg){if(!yes)throw new Exception(msg);}
    internal sealed class FakeHandler:HttpMessageHandler
    {
        readonly Func<HttpRequestMessage,CancellationToken,Task<HttpResponseMessage>> send;
        internal FakeHandler(Func<HttpRequestMessage,CancellationToken,Task<HttpResponseMessage>> send){this.send=send;}
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken token)=>send(req,token);
    }
    internal static HttpResponseMessage Reply(HttpRequestMessage req,string text,HttpStatusCode status=HttpStatusCode.OK)
        =>new HttpResponseMessage(status){RequestMessage=req,Content=new StringContent(text,Encoding.UTF8)};
    internal const string ExampleJson="{\"subtitles\":[{\"url\":\"https://subs7.strem.io/en/download/subencoding-stremio-utf8/src-api/file/10\",\"lang\":\"eng\",\"subtitleFileName\":\"Original English release\"},{\"url\":\"https://subs5.strem.io/ro/download/subencoding-stremio-utf8/src-api/file/20\",\"lang\":\"rum\",\"movieReleaseName\":\"Original Romanian release\"},{\"url\":\"https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/20\",\"lang\":\"en\"},{\"url\":\"https://not-provider.invalid/en/download/subencoding-stremio-utf8/src-api/file/99\",\"lang\":\"eng\"},{\"url\":\"https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/99?x=y\",\"lang\":\"eng\"},{\"url\":\"https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/1234567890123\",\"lang\":\"eng\"}]}";
    internal const string ExampleSrt="2\r\n00:00:02,000 --> 00:00:05,000\r\n<i>Original blue triangle</i>\r\n\r\n1\r\n00:00:00,500 --> 00:00:03,000\r\nOriginal first square\r\n";
    sealed class NonSeekable:Stream
    {
        readonly Stream inner;
        internal NonSeekable(byte[] data){inner=new MemoryStream(data,false);}
        public override bool CanRead=>true;public override bool CanSeek=>false;public override bool CanWrite=>false;
        public override long Length=>throw new NotSupportedException();public override long Position{get=>throw new NotSupportedException();set=>throw new NotSupportedException();}
        public override int Read(byte[] data,int offset,int count)=>inner.Read(data,offset,count);
        public override Task<int> ReadAsync(byte[] data,int offset,int count,CancellationToken ct)=>inner.ReadAsync(data,offset,count,ct);
        public override long Seek(long offset,SeekOrigin origin)=>throw new NotSupportedException();
        public override void Flush(){}public override void SetLength(long value)=>throw new NotSupportedException();public override void Write(byte[] data,int offset,int count)=>throw new NotSupportedException();
        protected override void Dispose(bool disposing){if(disposing)inner.Dispose();base.Dispose(disposing);}
    }
    sealed class BlockingBody:Stream
    {
        internal readonly TaskCompletionSource<bool> Started=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        public override bool CanRead=>true;public override bool CanSeek=>false;public override bool CanWrite=>false;
        public override long Length=>throw new NotSupportedException();public override long Position{get=>throw new NotSupportedException();set=>throw new NotSupportedException();}
        public override int Read(byte[] data,int offset,int count)=>throw new NotSupportedException();
        public override async Task<int> ReadAsync(byte[] data,int offset,int count,CancellationToken ct){Started.TrySetResult(true);await Task.Delay(Timeout.Infinite,ct);return 0;}
        public override long Seek(long offset,SeekOrigin origin)=>throw new NotSupportedException();
        public override void Flush(){}public override void SetLength(long value)=>throw new NotSupportedException();public override void Write(byte[] data,int offset,int count)=>throw new NotSupportedException();
    }
    static async Task Rejected(Func<Task> work,string msg){bool rejected=false;try{await work();}catch{rejected=true;}Check(rejected,msg);}
    internal static async Task Run(){
        string hash=new string('b',40);
        var peer=MediaRequest.Parse("play-v5:peer|30|"+hash+"/2/120|tt1234567:2:5|ron");
        Check(peer!=null&&peer.ExternalVideoId=="tt1234567:2:5"&&peer.Resume==120&&peer.PreferredSubtitleLanguage=="ron"&&peer.ExplicitPlay&&peer.PostStartStatus,"v5 peer context not accepted");
        Check(MediaRequest.Parse("play-v5:lookup|16|tt1234567:2:5/120|tt1234567:2:5|eng")?.ExternalVideoId=="tt1234567:2:5","v5 exact lookup mismatch");
        foreach(string value in new[]{"play-v5:lookup|30|tt1234567:2:5|tt1234567|eng","play-v5:lookup|30|tt1234567:2:5|tt1234567:2:6|eng","play-v5:clip|30|v1|tt1234567|eng","play-v5:peer|30|"+hash+"/0|../tt1234567|eng","play-v5:peer|30|"+hash+"/0|tt1234567|EN","play-v5:peer|30|"+hash+"/0|tt1234567|eng|extra","play-v5:peer|30|"+hash+"/0","play-v5:mp4|30|https://media.w3.org/2010/05/bunny/movie.mp4|tt1234567|eng"})
            Check(MediaRequest.Parse(value)==null,"bad v5 accepted");
        Check(MediaRequest.Parse("play-v4:lookup|30|tt1234567:2:5")?.ExternalVideoId==null,"legacy launch unexpectedly authorized online subtitles");
        Console.WriteLine("PASS exact v5 movie/episode peer and lookup context; legacy, direct, malformed and identity-mismatched envelope denied.");

        var requests=new List<string>();
        OnlineSubtitles.TestHandlerFactory=()=>new FakeHandler((req,ct)=>{
            requests.Add(req.RequestUri.AbsoluteUri);
            Check(req.Headers.Authorization==null&&!req.Headers.Contains("Cookie"),"credentials passed");
            return Task.FromResult(Reply(req,req.RequestUri.Host=="opensubtitles-v3.strem.io"?ExampleJson:ExampleSrt));
        });
        var rows=await OnlineSubtitles.SearchAsync("tt1234567:2:5","ron",CancellationToken.None);
        Check(rows.Length==2&&rows[0].Language=="ro"&&rows[0].File=="20"&&rows[1].Language=="en","language ranking, dedup and URL rejection failed");
        var captions=await OnlineSubtitles.DownloadAsync(rows[0],CancellationToken.None);
        Check(requests.Count==2&&requests[0]=="https://opensubtitles-v3.strem.io/subtitles/series/tt1234567%3A2%3A5.json"&&requests[1]=="https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/20","unexpected outbound URL or extra request");
        await Rejected(()=>OnlineSubtitles.DownloadAsync(new OnlineSubtitle("https://127.0.0.1/x","en","fixture"),CancellationToken.None),"arbitrary URL file accepted");
        await Rejected(()=>OnlineSubtitles.SearchAsync("tt1234567/../../","eng",CancellationToken.None),"arbitrary search path accepted");
        Check(requests.Count==2,"invalid input fetched");
        Check(captions.At(0)==""&&captions.At(700)=="Original first square"&&captions.At(2500)=="Original first square\nOriginal blue triangle"&&captions.At(4000)=="Original blue triangle"&&captions.At(5000)==""&&captions.At(700)=="Original first square","out-of-order/overlap/seek/timing failed");
        var vtt=TimedCaptionTrack.Parse(Encoding.UTF8.GetBytes("WEBVTT\n\n00:01.000 --> 00:03.000 align:center\n<c.green>Original VTT cue</c>\n"));
        Check(vtt.At(1000)=="Original VTT cue"&&vtt.At(3000)=="","VTT timing/format failed");
        await Rejected(()=>Task.FromResult(TimedCaptionTrack.Parse(Encoding.UTF8.GetBytes("not subtitles"))),"nontext subtitle accepted");
        Console.WriteLine("PASS mocked fixed HTTPS paths, exact episode identity, no credentials, aliases/dedup/URL filtering, SRT/VTT media-clock overlap/seek.");

        int calls=0;
        OnlineSubtitles.TestHandlerFactory=()=>new FakeHandler((req,ct)=>{calls++;var response=Reply(req,"bad",HttpStatusCode.Redirect);response.Headers.Location=new Uri("https://evil.invalid/");return Task.FromResult(response);});
        await Rejected(()=>OnlineSubtitles.SearchAsync("tt1234567","eng",CancellationToken.None),"redirect accepted");Check(calls==1,"redirect followed");
        OnlineSubtitles.TestHandlerFactory=()=>new FakeHandler((req,ct)=>{calls++;int length=(req.RequestUri.Host=="opensubtitles-v3.strem.io"?OnlineSubtitles.SearchBytes:OnlineSubtitles.FileBytes)+1;
            var content=new StreamContent(new NonSeekable(new byte[length]));Check(content.Headers.ContentLength==null,"fixture accidentally advertises Content-Length");
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){RequestMessage=req,Content=content});});
        await Rejected(()=>OnlineSubtitles.SearchAsync("tt1234567","eng",CancellationToken.None),"oversized chunked response accepted");
        await Rejected(()=>OnlineSubtitles.DownloadAsync(rows[0],CancellationToken.None),"oversized chunked file accepted");
        var started=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        OnlineSubtitles.TestHandlerFactory=()=>new FakeHandler(async(req,ct)=>{started.TrySetResult(true);await Task.Delay(Timeout.Infinite,ct);throw new Exception();});
        using(var cancel=new CancellationTokenSource()){var pending=OnlineSubtitles.SearchAsync("tt1234567","eng",cancel.Token);await started.Task;cancel.Cancel();await Rejected(()=>pending,"cancelled search accepted");}
        var body=new BlockingBody();
        OnlineSubtitles.TestHandlerFactory=()=>new FakeHandler((req,ct)=>Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){RequestMessage=req,Content=new StreamContent(body)}));
        using(var cancel=new CancellationTokenSource()){var pending=OnlineSubtitles.DownloadAsync(rows[0],cancel.Token);await body.Started.Task.WaitAsync(TimeSpan.FromSeconds(3));cancel.Cancel();await Rejected(()=>pending,"cancelled subtitle body accepted");}
        var lots=Enumerable.Range(0,30).SelectMany(i=>Enumerable.Range(0,12).Select(j=>"{\"url\":\"https://subs5.strem.io/en/download/subencoding-stremio-utf8/src-api/file/"+(100+i*12+j)+"\",\"lang\":\"q"+(char)('a'+i/26)+(char)('a'+i%26)+"\"}"));
        // Unmapped but syntactically valid language codes stress coverage.
        var many=OnlineSubtitles.ParseResults(Encoding.UTF8.GetBytes("{\"subtitles\":["+String.Join(",",lots)+"]}"),"eng");
        Check(many.Length==OnlineSubtitles.MaxResults&&many.Select(x=>x.Language).Distinct().Count()==30,"large result set starved languages");
        Console.WriteLine("PASS mock redirect rejection, no-length search/download body bounds, header/body cancellation, bounded multi-language results and no uncontrolled fetch.");
        OnlineSubtitles.TestHandlerFactory=null;
    }
}
