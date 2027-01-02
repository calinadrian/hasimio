using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;
using System.Diagnostics;
using CacheProof;
using Hasimio.StreamProof;

internal static class SourceAuditTests
{
    static void Check(bool yes){if(!yes)throw new Exception("Direct-source/range invariant failed.");}
    sealed class RangeFake : HttpMessageHandler
    {
        readonly byte[] payload;
        internal string Mode="good";
        internal int Calls;
        internal RangeFake(byte[] payload){this.payload=payload;}
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken cancel)
        {
            Calls++;
            if(Mode=="hang")await Task.Delay(Timeout.Infinite,cancel);
            var range=req.Headers.Range.Ranges.Single();
            Check(req.Method==HttpMethod.Get && req.Headers.AcceptEncoding.Any(x=>x.Value=="identity"));
            Check(req.Headers.CacheControl.NoCache && req.Headers.CacheControl.NoStore);
            if(Calls>1)Check(req.Headers.IfMatch.Single().Tag=="\"fixture-v1\"");
            else Check(req.Headers.IfMatch.Count==0);
            long start=range.From.Value,end=range.To.Value;
            var bytes=payload.Skip((int)start).Take((int)(end-start+1)).ToArray();
            var response=new HttpResponseMessage(Mode=="200"?HttpStatusCode.OK:Mode=="redirect"?HttpStatusCode.Redirect:HttpStatusCode.PartialContent);
            if(Mode=="redirect")response.Headers.Location=new Uri("https://other.example.org/fixture.mp4");
            response.RequestMessage=Mode=="different-resource"?new HttpRequestMessage(HttpMethod.Get,"https://other.example.org/fixture.mp4"):req;
            response.Content=new ByteArrayContent(bytes);
            response.Content.Headers.ContentLength=bytes.Length;
            response.Content.Headers.ContentRange=new ContentRangeHeaderValue(start,Mode=="wrong-range"?end+1:end,payload.Length);
            response.Headers.ETag=new EntityTagHeaderValue(Mode=="mutated"?"\"fixture-v2\"":"\"fixture-v1\"",Mode=="weak");
            return response;
        }
    }

    internal static async Task Run()
    {
        Check(await SourceStartup.AwaitBounded(Task.FromResult(13),500,CancellationToken.None)==13);
        var hung=new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
        var watch=Stopwatch.StartNew();bool timedOut=false;
        try{await SourceStartup.AwaitBounded(hung.Task,40,CancellationToken.None);}catch(TimeoutException){timedOut=true;}
        Check(timedOut&&!hung.Task.IsCompleted&&watch.ElapsedMilliseconds<2000);
        using(var user=new CancellationTokenSource(30)){
            bool cancelled=false;
            try{await SourceStartup.AwaitBounded(hung.Task,10000,user.Token);}catch(OperationCanceledException){cancelled=true;}
            Check(cancelled&&!hung.Task.IsCompleted);
        }
        hung.TrySetException(new IOException("Generated late DNS-style error."));
        Console.WriteLine("PASS bounded source address lookup, prompt cancellation, and late failure observation.");

        var payload=Enumerable.Range(0,20000).Select(x=>(byte)(x*17%251)).ToArray();
        // These are inert example DNS names consumed solely by the fake handler.
        var uri=new Uri("https://media.example.org/fixture.mp4");
        var origin=new Uri("https://media.example.org/");
        var handler=new RangeFake(payload);
        using(var source=await HttpsRangeChunkSource.OpenWithFakeHandlerAsync(uri,origin,handler))
        {
            Check(source.Length==payload.Length && handler.Calls==1);
            var output=new byte[512];await source.FillAsync(300,output,CancellationToken.None);
            Check(output.AsSpan().SequenceEqual(payload.AsSpan(300,512))&&handler.Calls==2);
            handler.Mode="mutated";bool denied=false;
            try{await source.FillAsync(700,output,CancellationToken.None);}catch(IOException){denied=true;}
            Check(denied);
        }
        foreach(string mode in new[]{"200","redirect","different-resource","wrong-range","weak"}){
            handler=new RangeFake(payload){Mode=mode};bool rejected=false;
            try{using var notAllowed=await HttpsRangeChunkSource.OpenWithFakeHandlerAsync(uri,origin,handler);}
            catch(IOException){rejected=true;}
            Check(rejected&&handler.Calls==1);
        }
        handler=new RangeFake(payload){Mode="hang"};bool timeout=false;
        try{using var pending=await HttpsRangeChunkSource.OpenWithFakeHandlerAsync(uri,origin,handler,50);}
        catch(TimeoutException){timeout=true;}
        Check(timeout);
        handler=new RangeFake(payload);bool mismatch=false;
        try{using var wrong=await HttpsRangeChunkSource.OpenWithFakeHandlerAsync(uri,new Uri("https://other.example.org/"),handler);}
        catch(ArgumentException){mismatch=true;}
        Check(mismatch&&handler.Calls==0);
        Console.WriteLine("PASS fake HTTPS exact 206, strong If-Match, changed validator/range/body rejection, timeout and origin isolation.");

        var path=Path.GetFullPath("native/res/engine-preview.mp4");
        var media=File.ReadAllBytes(path);
        var fixture=new FileChunkSource(path);
        using var bridge=new LoopbackRangeBridge(fixture,"video/mp4",16000000);
        using var client=new HttpClient(new HttpClientHandler{UseProxy=false});
        using var limit=new CancellationTokenSource(12000);
        using(var head=new HttpRequestMessage(HttpMethod.Head,bridge.Uri)){
            using var response=await client.SendAsync(head,limit.Token);
            Check(response.StatusCode==HttpStatusCode.OK&&response.Content.Headers.ContentLength==media.Length);
            Check((await response.Content.ReadAsByteArrayAsync()).Length==0);
        }
        using(var request=new HttpRequestMessage(HttpMethod.Get,bridge.Uri)){
            request.Headers.Range=new RangeHeaderValue(null,200);
            using var response=await client.SendAsync(request,limit.Token);
            Check(response.StatusCode==HttpStatusCode.PartialContent);
            Check((await response.Content.ReadAsByteArrayAsync()).AsSpan().SequenceEqual(media.AsSpan(media.Length-200)));
        }
        using(var request=new HttpRequestMessage(HttpMethod.Get,new Uri(bridge.Uri,"/not-the-random-path"))){
            using var response=await client.SendAsync(request,limit.Token);Check(response.StatusCode==HttpStatusCode.NotFound);
        }
        using(var request=new HttpRequestMessage(HttpMethod.Post,bridge.Uri)){
            using var response=await client.SendAsync(request,limit.Token);Check(response.StatusCode==HttpStatusCode.MethodNotAllowed);
        }
        using(var request=new HttpRequestMessage(HttpMethod.Get,bridge.Uri)){
            request.Headers.Host="other.example.org";
            using var response=await client.SendAsync(request,limit.Token);Check(response.StatusCode==HttpStatusCode.BadRequest);
        }
        using(var request=new HttpRequestMessage(HttpMethod.Get,bridge.Uri)){
            request.Headers.Range=new RangeHeaderValue(media.Length+1,null);
            using var response=await client.SendAsync(request,limit.Token);Check((int)response.StatusCode==416);
        }
        foreach(var invalid in new[]{"bytes=1-0","bytes=-0","bytes=1-2,3-4","bytes=9999999999999999999999-","other=0-1"})
            Check(!LoopbackRangeBridge.TryRange(invalid,media.Length,out _,out _));
        await bridge.CloseAsync().WaitAsync(limit.Token);
        var snap=bridge.Snapshot();
        Check(snap.ActiveClients==0&&snap.ChargedOwned==0&&snap.Closed&&snap.ChargedPeak<=16000000);
        Console.WriteLine("PASS real loopback HEAD/suffix, path and host isolation, method and invalid range rejection, zero-client/buffer drain.");
    }
}
