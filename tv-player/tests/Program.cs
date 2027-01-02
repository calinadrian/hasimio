using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Net;
using System.Net.Sockets;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using Hasimio.StreamProof;
using CacheProof;
class PeerTests {
 static void Check(bool v){if(!v)throw new Exception("Test failed");}
 static byte[] Ascii(string text)=>Encoding.ASCII.GetBytes(text);
 static async Task<byte[]> Read(Stream s,int n){
    byte[] b=new byte[n];for(int i=0;i<n;){int k=await s.ReadAsync(b.AsMemory(i));if(k==0)throw new EndOfStreamException();i+=k;}return b;
 }
 static async Task<byte[]> Frame(Stream s)=>await Read(s,Tracker.Get(await Read(s,4),0));
 static async Task Write(Stream s,byte[] b){
    byte[] h=new byte[4];Tracker.Put(h,0,b.Length);await s.WriteAsync(h);await s.WriteAsync(b);
 }
 static async Task Seed(TcpListener server,byte[] info,byte[] media,bool corrupt,Action<int> onRequest=null,byte[] advertised=null,int failAtPiece=-1,int handshakeDelay=0){
    TcpClient client;
    try{client=await server.AcceptTcpClientAsync();}catch(SocketException){return;}catch(ObjectDisposedException){return;}
    using var c=client;
    try{
    if(handshakeDelay>0)await Task.Delay(handshakeDelay);
    var s=c.GetStream();var hello=await Read(s,68);await s.WriteAsync(hello);
    var extended=await Frame(s);
    if(extended[0]==20 && Encoding.ASCII.GetString(extended).Contains("ut_metadata")){
      await Write(s,Ascii("\u0014\0d1:md11:ut_metadatai2ee13:metadata_sizei"+info.Length+"ee"));
      var query=await Frame(s);Check(query.Length>1 && query[1]==2);
      await Write(s,Ascii("\u0014\u0001d8:msg_typei1e5:piecei0e10:total_sizei"+info.Length+"ee").Concat(info).ToArray());
      Check((await Frame(s))[0]==2);
    }else if(extended[0]==20)Check((await Frame(s))[0]==2);
    else Check(extended[0]==2);
    if(advertised!=null)await Write(s,new byte[]{5}.Concat(advertised).ToArray());
    await Write(s,new byte[]{1});
      while(true){
        var r=await Frame(s);Check(r[0]==6);
        if(failAtPiece>=0 && Tracker.Get(r,1)>=failAtPiece)return;
        int start=Tracker.Get(r,1)*524288+Tracker.Get(r,5),n=Tracker.Get(r,9);onRequest?.Invoke(start);
        var data=new byte[n+9];Array.Copy(r,data,9);data[0]=7;Array.Copy(media,start,data,9,n);
        if(corrupt)data[9]^=1;
        await Task.Delay(1);await Write(s,data);
      }
    }catch(IOException){}
 }
 static async Task WaitConnections(PeerSource peer,int count,CancellationToken cancel){
    for(int i=0;i<200 && peer.Connections<count;i++)await Task.Delay(20,cancel);
    Check(peer.Connections>=count);
 }
 static async Task PeerAudit(byte[] info,byte[] media,byte[] hash){
    // Peers may be partial: use each advertised piece, do not discard a
    // healthy connection simply because it lacks a different piece.
    {
      using var deadline=new CancellationTokenSource(15000);
      var a=new TcpListener(IPAddress.Loopback,0);var b=new TcpListener(IPAddress.Loopback,0);a.Start();b.Start();
      var first=Seed(a,info,media,false,advertised:new byte[]{0x80});
      var second=Seed(b,info,media,false,advertised:new byte[]{0x60},handshakeDelay:150);
      try{
        using var peer=await PeerSource.Open(hash,-1,deadline.Token,_=>{},(IPEndPoint)a.LocalEndpoint,new[]{(IPEndPoint)b.LocalEndpoint});
        await WaitConnections(peer,2,deadline.Token);
        var got=new byte[32768];await peer.FillAsync(524288,got,deadline.Token);
        Check(got.AsSpan().SequenceEqual(media.AsSpan(524288,32768)));
        Check(peer.Connections==2);
        await peer.CloseAsync().WaitAsync(deadline.Token);Check(peer.Connections==0);
        Console.WriteLine("PASS complementary partial peers retain useful connections.");
      }finally{a.Stop();b.Stop();await Task.WhenAll(first,second).WaitAsync(deadline.Token);}
    }
    // Six early connections exhaust while streaming a later piece; unused
    // tracker-discovered candidates remain available to replenish the same source.
    {
      using var deadline=new CancellationTokenSource(20000);
      var listeners=Enumerable.Range(0,8).Select(_=>new TcpListener(IPAddress.Loopback,0)).ToArray();
      foreach(var listener in listeners)listener.Start();
      var seeds=listeners.Select((listener,i)=>Seed(listener,info,media,false,failAtPiece:i<6?1:-1,handshakeDelay:i<6?0:450)).ToArray();
      try{
        var endpoints=listeners.Select(x=>(IPEndPoint)x.LocalEndpoint).ToArray();
        using var peer=await PeerSource.Open(hash,-1,deadline.Token,_=>{},endpoints[0],endpoints.Skip(1).ToArray(),budget:16000000);
        await WaitConnections(peer,6,deadline.Token);
        await Task.Delay(800,deadline.Token);
        var got=new byte[32768];await peer.FillAsync(524288,got,deadline.Token);
        Check(got.AsSpan().SequenceEqual(media.AsSpan(524288,32768)));
        Check(peer.Connections>0 && peer.Connections<=6);
        await peer.CloseAsync().WaitAsync(deadline.Token);Check(peer.Connections==0 && peer.Owned==0 && peer.HighWater+6000000<=16000000);
        Console.WriteLine("PASS exhausted peer pool replenished using unused same-source candidates; bounded drain.");
      }finally{foreach(var listener in listeners)listener.Stop();await Task.WhenAll(seeds).WaitAsync(deadline.Token);}
    }
    string sameHash=new string('a',40);
    var payload=Ascii("{\"streams\":[{\"title\":\"Synthetic episode 720p\",\"infoHash\":\""+sameHash+"\",\"fileIdx\":1},{\"title\":\"Synthetic episode 720p\",\"infoHash\":\""+sameHash+"\",\"fileIdx\":2},{\"title\":\"Synthetic duplicate\",\"infoHash\":\""+sameHash+"\",\"fileIdx\":1}]}");
    var choices=TorrentioCheck.Candidates(new MemoryStream(payload),false);
    Check(choices.Length==2 && choices.Select(x=>x.Index).OrderBy(x=>x).SequenceEqual(new[]{1,2}));
    Console.WriteLine("PASS dedup preserves distinct exact files sharing a verified source hash.");
 }
 static async Task Main(string[] args){ ControlsTests.Run(); await StartTests.Run(); await SourceAuditTests.Run(); await ExternalSubtitleTests.Run();
    foreach(var s in new[]{"mp4|30|http://test.org/a.mp4","mp4|16|https://127.0.0.1/a.mp4","mp4|30|https://host.example/a.mp4","mp4|48|https://test.org/a.mp4?token=foo","clip|49|v1","peer|16|"+new string('a',40)+"/256","clip|30|v1\n"})Check(MediaRequest.Parse(s)==null);
    Check(MediaRequest.Parse("mp4|30|https://media.example.org/owned.mp4")==null);
    Check(MediaRequest.Parse("play-v4:mp4|30|"+MediaRequest.NativeDemoUri)?.Movie.AbsoluteUri==MediaRequest.NativeDemoUri);
    foreach(var custom in new[]{"https://media.w3.org/other.mp4","https://media.w3.org:443/2010/05/bunny/movie.mp4",
        MediaRequest.NativeDemoUri+"?query=x",MediaRequest.NativeDemoUri+"#fragment","https://media.w3.org.example.org/2010/05/bunny/movie.mp4",
        "https://media.w3.org/2010/05/bunny/%6dovie.mp4","https://media.w3.org/2010/05/bunny/./movie.mp4",
        "https://MEDIA.w3.org/2010/05/bunny/movie.mp4","https://x@media.w3.org/2010/05/bunny/movie.mp4"})
        Check(MediaRequest.Parse("play-v4:mp4|30|"+custom)==null);
    bool nativeCustomBlocked=false;
    try{await new MediaRequest{Budget=30,Movie=new Uri("https://media.example.org/owned.mp4")}.Open("not-used",CancellationToken.None);}
    catch(IOException){nativeCustomBlocked=true;}
    Check(nativeCustomBlocked);
    Console.WriteLine("PASS arbitrary native custom origin rejected before DNS; fixed explicit demo and existing peer/clip remain.");
    foreach(var ip in new[]{"127.0.0.1","169.254.1.1","192.168.0.1","10.0.0.1","172.16.0.12","::1"})Check(!Tracker.Public(IPAddress.Parse(ip)));
    using(var tracker=new UdpClient(new IPEndPoint(IPAddress.Loopback,0))){
        using var limit=new CancellationTokenSource(5000);
        var task=Tracker.Find(new byte[20],new byte[20],limit.Token,(IPEndPoint)tracker.Client.LocalEndPoint);
        var hello=await tracker.ReceiveAsync(limit.Token);
        Check(hello.Buffer.Length==16 && Tracker.Get(hello.Buffer,8)==0);
        byte[] response=new byte[16];Array.Copy(hello.Buffer,12,response,4,4);
        await tracker.SendAsync(response,16,hello.RemoteEndPoint);
        var query=await tracker.ReceiveAsync(limit.Token);
        Check(query.Buffer.Length==98 && Tracker.Get(query.Buffer,8)==1);
        byte[] announce=new byte[20+9*6];Tracker.Put(announce,0,1);Array.Copy(query.Buffer,12,announce,4,4);
        for(int i=0;i<9;i++){
            int at=20+i*6;
            announce[at]=(byte)(i==0?127:8);announce[at+3]=(byte)i;announce[at+4]=26;announce[at+5]=225;
        }
        await tracker.SendAsync(announce,announce.Length,query.RemoteEndPoint);
        var peers=await task;
        Check(peers.Count==8 && peers.All(x=>x.Port==6881 && !IPAddress.IsLoopback(x.Address)));
        Console.WriteLine("PASS simulated UDP connect and announce, private peer filtered");
    }
    var sample=Ascii("{\"streams\":[{\"title\":\"Big.Buck.Bunny.2008.720p\",\"infoHash\":\""+new string('b',40)+"\",\"fileIdx\":1}]}");
    Check(TorrentioCheck.Select(new MemoryStream(sample)).Index==1);
    var media=File.ReadAllBytes("native/res/engine-preview.mp4");
    var pieces=media.Chunk(524288).SelectMany(p=>Bencode.Digest(p,p.Length)).ToArray();
    var info=Ascii("d6:lengthi"+media.Length+"e4:name8:clip.mp412:piece lengthi524288e6:pieces"+pieces.Length+":").Concat(pieces).Append((byte)101).ToArray();
    var hash=Bencode.Digest(info,info.Length);
    await PeerAudit(info,media,hash);
    if(args.Contains("--peer-audit-only"))return;
    try{new Bencode(info).ReadInfo(new byte[20],0);throw new Exception();}catch(InvalidDataException){}
    // A synthetic large sequential container should need its first verified
    // pieces, not the last piece before opening the native decoder.
    foreach(string ext in new[]{"MKV","WebM","mp4"}) {
      var fake=new byte[9*1024*1024];
      var sequentialPieces=fake.Chunk(524288).SelectMany(p=>Bencode.Digest(p,p.Length)).ToArray();
      var seqName="clip."+ext;
      var seqInfo=Ascii("d6:lengthi"+fake.Length+"e4:name"+seqName.Length+":"+seqName+"12:piece lengthi524288e6:pieces"+sequentialPieces.Length+":").Concat(sequentialPieces).Append((byte)101).ToArray();
      var seqHash=Bencode.Digest(seqInfo,seqInfo.Length);
      using var deadline=new CancellationTokenSource(15000);
      var listener=new TcpListener(IPAddress.Loopback,0);listener.Start();
      int tailRequests=0;
      var seed=Seed(listener,seqInfo,fake,false,offset=>{if(offset>=fake.Length-524288)Interlocked.Increment(ref tailRequests);});
      using(var peer=await PeerSource.Open(seqHash,-1,deadline.Token,_=>{},(IPEndPoint)listener.LocalEndpoint)){
        Check(peer.Mime==(ext=="MKV"?"video/x-matroska":ext=="WebM"?"video/webm":"video/mp4"));
        await peer.PrimeAsync(1048576,deadline.Token);
        Check((Volatile.Read(ref tailRequests)>0)==(ext=="mp4"));
        await peer.CloseAsync().WaitAsync(deadline.Token);
        Check(peer.Owned==0 && peer.Connections==0);
      }
      listener.Stop();await seed.WaitAsync(deadline.Token);
      Console.WriteLine("PASS "+ext+" startup: only MP4 requires tail preflight; drains cleanly.");
    }
    var unsupported=Ascii("d6:lengthi"+media.Length+"e4:name8:clip.xyz12:piece lengthi524288e6:pieces"+pieces.Length+":").Concat(pieces).Append((byte)101).ToArray();
    bool unsupportedRejected=false;
    try{new Bencode(unsupported).ReadInfo(Bencode.Digest(unsupported,unsupported.Length),0);}
    catch(InvalidDataException){unsupportedRejected=true;}
    Check(unsupportedRejected);
    Console.WriteLine("PASS unsupported container metadata stays rejected.");
    foreach(int budget in new[]{16000000,30000000,48000000}){
      using var deadline=new CancellationTokenSource(8000);
      var local=new TcpListener(IPAddress.Loopback,0);local.Start();
      var slow=Seed(local,info,media,false);
      using(var peer=await PeerSource.Open(hash,-1,deadline.Token,_=>{},(IPEndPoint)local.LocalEndpoint,budget:budget)){
        using var cts=new CancellationTokenSource(3);
        try{await peer.PrimeAsync(media.Length,cts.Token);}catch(OperationCanceledException){}
        await peer.CloseAsync().WaitAsync(deadline.Token);
        Check(peer.Owned==0 && peer.Connections==0 && peer.HighWater+6000000<=budget);
        Console.WriteLine("PASS cancel and drain "+budget);
      }
      local.Stop();await slow.WaitAsync(deadline.Token);
    }
    foreach(bool corrupt in new[]{false,true}){
      using var deadline=new CancellationTokenSource(15000);
      var listener=new TcpListener(IPAddress.Loopback,0);listener.Start();
      var seed=Seed(listener,info,media,corrupt);
      if(corrupt){
          try{using var rejected=await PeerSource.Open(hash,-1,deadline.Token,_=>{},(IPEndPoint)listener.LocalEndpoint);throw new Exception();}
          catch(InvalidDataException){Console.WriteLine("PASS corrupt piece rejected at open");}
          listener.Stop();await seed.WaitAsync(deadline.Token);continue;
      }
      var other=new TcpListener(IPAddress.Loopback,0);other.Start();
      var second=Seed(other,info,media,false);
      using(var peer=await PeerSource.Open(hash,-1,deadline.Token,_=>{},(IPEndPoint)listener.LocalEndpoint,new[]{(IPEndPoint)other.LocalEndpoint})){
        await peer.PrimeAsync(media.Length,deadline.Token);
        Check(peer.Contributors>=2 && peer.Peak>=2);
        Console.WriteLine($"PASS simultaneous verified contributors {peer.Contributors}, peak {peer.Peak}");
        {
            using var bridge=new LoopbackRangeBridge(peer,peer.Mime,16000000-peer.Reservation);
            using var client=new HttpClient(new HttpClientHandler{UseProxy=false});
            foreach(var pair in new[]{(0,media.Length-1),(1,270000),(800000,1000000)}){
                using var req=new HttpRequestMessage(HttpMethod.Get,bridge.Uri);
                req.Headers.Range=new RangeHeaderValue(pair.Item1,pair.Item2);
                using var res=await client.SendAsync(req,deadline.Token);
                var got=await res.Content.ReadAsByteArrayAsync();
                Check((int)res.StatusCode==206 && got.AsSpan().SequenceEqual(media.AsSpan(pair.Item1,pair.Item2-pair.Item1+1)));
                bridge.MarkConsumedThrough(media.Length);
            }
            await bridge.CloseAsync();
            var snap=bridge.Snapshot();
            Check(snap.ChargedOwned==0 && snap.ActiveClients==0 && snap.ChargedPeak+peer.Reservation<=16000000);
            await peer.CloseAsync();
            Check(peer.Owned==0 && peer.Connections==0);
            Console.WriteLine("PASS exact 206, backward, forward, zero bytes/clients, peak plus peer reserve "+(snap.ChargedPeak+peer.Reservation));
        }
      }
      listener.Stop();other.Stop();await Task.WhenAll(seed,second).WaitAsync(deadline.Token);
    }
 }
}
