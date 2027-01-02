using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using CacheProof;

namespace Hasimio.StreamProof
{
    // Bounded outbound peers share a single verified piece cache. No uploads, magnet URLs, DHT, incoming peers or file writes.
    internal sealed class PeerSource : IChunkSource, IDisposable
    {
        const int Block=16384;
        readonly byte[] hash,id=Tracker.RandomBytes(20);
        
        readonly byte[] header=new byte[4];
        Queue<IPEndPoint> peers;
        TcpClient tcp;
        NetworkStream wire;
        Bencode info;
        
        bool unchoked;
        byte[] bitfield;
        static int denied,corrupt,missing;
        internal static int Allowed,Blocks,Verified,Size;
        internal static int Tried,Connected,Handshake,Extended,Metadata,Parsed;
        internal static volatile string Last="-";
        internal static string Stats=>" tried="+Tried+" tcp="+Connected+" hello="+Handshake+" ext="+Extended+" meta="+Metadata+" accepted="+Parsed+" allow="+Allowed+" blocks="+Blocks+" verified="+Verified+" size="+Size+" last="+Last;
        
        public long Length=>info.Length;
        public string Mime=>info.Mime;
        public int Reservation {get; private set;}
        PeerSource(byte[] key){hash=key;}
        static void Check(bool ok){if(!ok)throw new InvalidDataException();}
        public void Dispose(){if(cache!=null)CloseAsync().GetAwaiter().GetResult();else Disconnect();}
        void Disconnect(){try{tcp?.Dispose();}finally{tcp=null;wire=null;unchoked=false;}}
        async Task<byte[]> Read(int n,CancellationToken cancel){
            Check(n>=0 && n<=65536);
            var result=n==4?header:new byte[n];
            for(int offset=0;offset<n;){
                int got=await wire.ReadAsync(result,offset,n-offset,cancel).ConfigureAwait(false);
                if(got<=0)throw new EndOfStreamException();
                offset+=got;
            }
            return result;
        }
        Task Send(byte[] body,CancellationToken cancel){
            var packet=new byte[body.Length+4];Tracker.Put(packet,0,body.Length);body.CopyTo(packet,4);
            return wire.WriteAsync(packet,0,packet.Length,cancel);
        }
        async Task<byte[]> Next(int kind,CancellationToken cancel){
            for(int tries=0;tries<128;tries++){
                var msg=await Read(Tracker.Get(await Read(4,cancel).ConfigureAwait(false),0),cancel).ConfigureAwait(false);
                if(msg.Length==0)continue;
                if(msg[0]==5 && msg.Length<=4097)bitfield=msg;
                if(msg[0]==4 && msg.Length==5 && bitfield!=null){
                    int added=Tracker.Get(msg,1);
                    if(added>=0 && added/8+1<bitfield.Length)bitfield[1+added/8]|=(byte)(128>>(added%8));
                }
                if(msg[0]==0){unchoked=false;if(kind==7){Interlocked.Increment(ref denied);throw new IOException();}}
                if(msg[0]==1)unchoked=true;
                if(msg[0]==kind)return msg;
            }
            throw new IOException();
        }
        async Task Connect(CancellationToken cancel){
            Interlocked.Increment(ref Tried);var address=peers.Dequeue();
            var socket=tcp=new TcpClient(AddressFamily.InterNetwork){NoDelay=true,ReceiveBufferSize=524288};
            using(cancel.Register(()=>socket.Dispose())){
                await socket.ConnectAsync(address.Address,address.Port).ConfigureAwait(false);
                Interlocked.Increment(ref Connected);wire=socket.GetStream();
                byte[] hello=new byte[68];
                hello[0]=19;Encoding.ASCII.GetBytes("BitTorrent protocol").CopyTo(hello,1);
                hello[25]=16;hash.CopyTo(hello,28);id.CopyTo(hello,48);
                await wire.WriteAsync(hello,0,68,cancel).ConfigureAwait(false);
                var remote=await Read(68,cancel).ConfigureAwait(false);
                Check(remote.Take(20).SequenceEqual(hello.Take(20)) && remote.Skip(28).Take(20).SequenceEqual(hash));
                if(info!=null){
                    if((remote[25]&16)!=0)await Send(Encoding.ASCII.GetBytes("\u0014\0d1:mdee"),cancel).ConfigureAwait(false);
                    await Send(new byte[]{2},cancel).ConfigureAwait(false);return;
                }
                Interlocked.Increment(ref Handshake);Check((remote[25]&16)!=0);
                await Send(Encoding.ASCII.GetBytes("\u0014\0d1:md11:ut_metadatai1eee"),cancel).ConfigureAwait(false);
                var ext=await Next(20,cancel).ConfigureAwait(false);Check(ext[1]==0);
                var handshake=new Bencode(ext,2).Map();
                long code=(long)((Dictionary<string,object>)handshake["m"])["ut_metadata"];
                long length=(long)handshake["metadata_size"];
                Check(code>0 && code<=255 && length>0 && length<=524288);
                Interlocked.Increment(ref Extended);var data=new byte[(int)length];
                for(int at=0;at<length;at+=Block){
                    int index=at/Block;
                    byte[] ask=Encoding.ASCII.GetBytes("\u0014\0d8:msg_typei0e5:piecei"+index+"ee");
                    ask[1]=(byte)code;await Send(ask,cancel).ConfigureAwait(false);
                    var reply=await Next(20,cancel).ConfigureAwait(false);Check(reply[1]==1);
                    var parser=new Bencode(reply,2);var fields=parser.Map();
                    Check((long)fields["msg_type"]==1 && (long)fields["piece"]==index &&
                        (long)fields["total_size"]==length && reply.Length-parser.At==Math.Min(Block,length-at));
                    Buffer.BlockCopy(reply,parser.At,data,at,reply.Length-parser.At);
                }
                var parsed=new Bencode(data);
                Interlocked.Increment(ref Metadata);parsed.ReadInfo(hash,fileIndex);Interlocked.Increment(ref Parsed);
                await Send(new byte[]{2},cancel).ConfigureAwait(false);
                info=parsed;
            }
        }
        int fileIndex;
        async Task<PeerSource> TryHandshake(CancellationToken stop){
            using(var limit=CancellationTokenSource.CreateLinkedTokenSource(stop)){
                limit.CancelAfter(3800);
                try{
                    await Connect(limit.Token).ConfigureAwait(false);
                    Size=info.Piece;
                    var socket=tcp;
                    using(limit.Token.Register(()=>socket.Dispose())){
                        if(!unchoked)await Next(1,limit.Token).ConfigureAwait(false);
                        Interlocked.Increment(ref Allowed);
                        return this;
                    }
                }
                catch(Exception e){Last=e.GetType().Name;Disconnect();return null;}
            }
        }
        sealed class Pieces : IChunkSource
        {
            readonly PeerSource owner;
            internal Pieces(PeerSource source){owner=source;}
            public long Length=>owner.info.Total;
            public Task<int> FillAsync(long offset,byte[] buffer,CancellationToken cancel)=>
                owner.Download((int)(offset/owner.info.Piece),buffer,cancel);
        }

        // At most six readers. Each owns one wire and one outstanding piece.
        // Payload arrays are allocated only by RollingCache after reservation.
        readonly object sync=new object();
        readonly Queue<PeerSource> idle=new Queue<PeerSource>();
        readonly CancellationTokenSource lifetime=new CancellationTokenSource();
        readonly SemaphoreSlim ready=new SemaphoreSlim(0);
        readonly SemaphoreSlim replenish=new SemaphoreSlim(0);
        readonly List<Task> discovery=new List<Task>();
        RollingCache cache;
        int connected,connecting,searching,active,peak,contributors,contributed;
        int ahead;
        PeerSource companion;
        int companionActive,sharedPieces,primaryActive;
        readonly SemaphoreSlim capacityChanged=new SemaphoreSlim(0);
        public int Shared=>Volatile.Read(ref sharedPieces);
        public int CombinedPeak=>Math.Max(peak,Volatile.Read(ref overlap));
        int overlap;
        public async Task AddMirror(byte[] key,CancellationToken cancel){
            if(key.SequenceEqual(hash) || companion!=null)return;
            using(var limit=CancellationTokenSource.CreateLinkedTokenSource(cancel,lifetime.Token)){
                limit.CancelAfter(32000);
                var other=await Open(key,-1,limit.Token,_=>{},budget:16000000,mirror:true).ConfigureAwait(false);
                if(other.Length!=Length || other.Mime!=Mime || other.info.Piece>524288){
                    await other.CloseAsync().ConfigureAwait(false);return;
                }
                companion=other;
            }
        }
        long delivered;
        Task closing;
        public static string Failures=>" denied="+denied+" corrupt="+corrupt+" missing="+missing+" blocks="+Blocks;
        public int Contributors=>Volatile.Read(ref contributors)+(Shared>0?companion?.Contributors??0:0);
        public int Peak=>Volatile.Read(ref peak);
        public int Connections=>Volatile.Read(ref connected)+(companion?.Connections??0);
        public long Received=>Interlocked.Read(ref delivered);
        public long Owned=>cache.Snapshot().Owned+(companion?.Owned??0);
        public long HighWater=>cache.Snapshot().Peak;
        public int PieceSize=>info.Piece;
        public int Window=>ahead;
        public Task CloseAsync(){
            lock(sync)return closing??(closing=Drain());
        }
        void CloseIdle()
        {
            Exception failed=null;
            lock(sync){
                while(idle.Count>0)try{idle.Dequeue().Disconnect();}catch(Exception ex){if(failed==null)failed=ex;}
                connected=0;
            }
            try{Disconnect();}catch(Exception ex){if(failed==null)failed=ex;}
            if(failed!=null)throw failed; // never report an unverified drain
        }
        async Task Drain(){
            Exception cancellationFailure=null;
            try{lifetime.Cancel();}catch(AggregateException ex){cancellationFailure=ex;}
            try{
                await cache.CloseAsync().ConfigureAwait(false);
                if(cancellationFailure!=null)throw cancellationFailure;
            }finally{
                try{if(companion!=null)await companion.CloseAsync().ConfigureAwait(false);}
                finally{
                    try{await Task.WhenAll(discovery).ConfigureAwait(false);}
                    finally{CloseIdle();}
                }
            }
        }
        // Keep idle discovery lanes parked while the selected source's pool is
        // full. If a socket dies, use an unused address from the ORIGINAL
        // filtered tracker response; never fetch another source or tracker.
        // Six connected + in-flight handshakes remain the hard upper bound.
        void WakeDiscoveryLocked()
        {
            if(peers.Count>0 && connected+connecting<6 && replenish.CurrentCount<8)replenish.Release();
        }
        async Task Discover(CancellationToken ct){
            try{
                while(!ct.IsCancellationRequested){
                    IPEndPoint address=null;
                    Bencode known=null;
                    lock(sync){
                        if(peers.Count==0)return;
                        if(connected+connecting<6){address=peers.Dequeue();connecting++;known=info;}
                    }
                    if(address==null){await replenish.WaitAsync(ct).ConfigureAwait(false);continue;}
                    PeerSource live=null;
                    try{
                        var node=new PeerSource(hash){fileIndex=fileIndex,peers=new Queue<IPEndPoint>(new[]{address}),info=known};
                        id.CopyTo(node.id,0);
                        live=await node.TryHandshake(ct).ConfigureAwait(false);
                    }finally{
                        lock(sync){
                            connecting--;
                            if(live!=null){
                                if(ct.IsCancellationRequested || connected>=6)live.Disconnect();
                                else{
                                    if(info==null)info=live.info;
                                    live.info=info;
                                    connected++;idle.Enqueue(live);ready.Release();
                                }
                            }else if(info!=null && ready.CurrentCount<16)ready.Release();
                            WakeDiscoveryLocked();
                        }
                    }
                }
            }catch(OperationCanceledException) when(ct.IsCancellationRequested){}
            finally{lock(sync){searching--;if(searching==0)ready.Release(16);}}
        }
        // A second metadata layout is only a candidate. Its pieces are
        // verified separately, then rechecked against the selected torrent.
        async Task<int> Download(int index,byte[] buffer,CancellationToken ct){
            var other=companion;
            long fileOffset=(long)index*info.Piece-info.Offset;
            if(other==null || fileOffset<0 || fileOffset>Length-buffer.Length)
                return await Primary(index,buffer,ct).ConfigureAwait(false);
            // Give the next reserved piece to the first free lane. A slow
            // socket cannot acquire a backlog while faster ones sit idle.
            bool mirror;
            while(true){
                ct.ThrowIfCancellationRequested();
                lock(sync){
                    if(companionActive<Math.Min(4,other.Connections)){
                        companionActive++;mirror=true;break;
                    }
                    if(primaryActive<connected || (connected==0 && other.Connections==0)){
                        primaryActive++;mirror=false;break;
                    }
                }
                await capacityChanged.WaitAsync(ct).ConfigureAwait(false);
            }
            lock(sync)overlap=Math.Max(overlap,primaryActive+companionActive);
            try{
                if(!mirror)return await Primary(index,buffer,ct).ConfigureAwait(false);
                try{
                    int done=0;
                    while(done<buffer.Length){
                        long at=other.info.Offset+fileOffset+done;
                        using(var part=await other.cache.AcquireAsync(at,ct).ConfigureAwait(false)){
                            int start=(int)(at-part.Start),count=Math.Min(buffer.Length-done,part.Count-start);
                            part.CopyTo(start,buffer,done,count);done+=count;
                        }
                    }
                    Check(Bencode.Digest(buffer,buffer.Length).SequenceEqual(info.Hashes.Skip(index*20).Take(20)));
                    Interlocked.Increment(ref sharedPieces);Interlocked.Add(ref delivered,buffer.Length);
                    return buffer.Length;
                }catch(Exception){ct.ThrowIfCancellationRequested();}
                return await Primary(index,buffer,ct).ConfigureAwait(false);
            }finally{
                lock(sync){
                    if(mirror)companionActive--;else primaryActive--;
                    if(capacityChanged.CurrentCount<16)capacityChanged.Release();
                }
            }
        }
        bool CanSupply(int index)
        {
            return bitfield==null || index/8+1<bitfield.Length && (bitfield[1+index/8]&(128>>(index%8)))!=0;
        }
        async Task<int> Primary(int index,byte[] buffer,CancellationToken ct){
            Exception last=null;
            while(true){
                ct.ThrowIfCancellationRequested();
                PeerSource node=null;
                lock(sync){
                    // A missing bitfield piece is not a broken socket. Retain
                    // the peer for other pieces; only take a compatible idle
                    // connection for this demand. Payload SHA verification is
                    // unchanged and never relies on advertised availability.
                    int candidates=idle.Count;
                    for(int i=0;i<candidates;i++){
                        var candidate=idle.Dequeue();
                        if(candidate.CanSupply(index)){node=candidate;active++;peak=Math.Max(peak,active);overlap=Math.Max(overlap,active+companionActive);break;}
                        idle.Enqueue(candidate);
                    }
                    if(node==null && active==0){
                        if(searching==0 && connected==0)throw last??new IOException("No responding peer");
                        if(connected>0 && peers.Count==0 && connecting==0)throw last??new IOException("No available peer supplies the requested piece");
                        // The pool is full but none can serve this piece. Make
                        // at most one free slot for a known, unused address;
                        // preserve every other useful peer and the pool cap.
                        if(connected>=6 && peers.Count>0 && idle.Count>0){
                            idle.Dequeue().Disconnect();connected--;WakeDiscoveryLocked();
                        }
                    }
                }
                if(node==null){await ready.WaitAsync(ct).ConfigureAwait(false);continue;}
                bool ok=false;
                try{
                    await node.Fetch(index,buffer,ct).ConfigureAwait(false);
                    ok=true;
                    if(Interlocked.Exchange(ref node.contributed,1)==0)Interlocked.Increment(ref contributors);
                    Interlocked.Add(ref delivered,buffer.Length);
                    return buffer.Length;
                }catch(Exception e){last=e;node.Disconnect();ct.ThrowIfCancellationRequested();}
                finally{
                    lock(sync){
                        active--;
                        if(ok)idle.Enqueue(node);else{connected--;WakeDiscoveryLocked();}
                        if(ready.CurrentCount<16)ready.Release(connected==0?16:1);
                    }
                }
            }
        }
        internal static async Task<PeerSource> Open(byte[] key,int file,CancellationToken cancel,Action<string> stage
#if LOCAL_TEST
            ,IPEndPoint fixture=null, IPEndPoint[] others=null
#endif
            ,int budget=16000000,bool mirror=false,bool pair=false
        ){
            Check(key.Length==20 && file>=-1 && file<=255 && budget>=16000000 && budget<=48000000);
            var s=new PeerSource(key){fileIndex=file};
            try{
#if LOCAL_TEST
                s.peers=new Queue<IPEndPoint>(new[]{fixture}.Concat(others??new IPEndPoint[0]));
#else
                s.peers=new Queue<IPEndPoint>(await Tracker.Find(key,s.id,cancel).ConfigureAwait(false));
#endif
                stage(s.peers.Count==0?"no-peers":"metadata");
                if(s.peers.Count==0)throw new IOException();
                int count=Math.Min(mirror?5:8,s.peers.Count);
                s.searching=count;
                for(int i=0;i<count;i++)s.discovery.Add(s.Discover(s.lifetime.Token));
                await s.ready.WaitAsync(cancel).ConfigureAwait(false);
                if(s.info==null)throw new IOException("Missing verified metadata");
                // Leave 2 MB for the loopback bridge; reserve 3 MB for bounded
                // wire scratch, framing and metadata alongside whole pieces.
                s.Reservation=budget-2000000;
                // A paired transfer has a separate 2 MB verified cache and
                // scratch/metadata allowance inside the original reservation.
                if(mirror && s.info.Piece>524288)throw new IOException();
                int capacity=mirror?2000000:budget-(pair?11000000:6000000);
                s.cache=new RollingCache(new Pieces(s),capacity,s.info.Piece);
                s.ahead=Math.Max(1,Math.Min(48,capacity/s.info.Piece-2));
                stage("pieces");
                using(await s.cache.AcquireAsync(s.info.Offset,cancel).ConfigureAwait(false)){}
                return s;
            }catch{
                try{s.lifetime.Cancel();}
                finally{
                    if(s.cache!=null)await s.CloseAsync().ConfigureAwait(false);
                    else{
                        try{await Task.WhenAll(s.discovery).ConfigureAwait(false);}
                        finally{s.CloseIdle();}
                    }
                }
                throw;
            }
        }
        async Task Fetch(int index,byte[] piece,CancellationToken stop){
            int n=piece.Length;
            if(bitfield!=null && (index/8+1>=bitfield.Length || (bitfield[1+index/8]&(128>>(index%8)))==0)){
                Interlocked.Increment(ref missing);throw new IOException("Missing piece");
            }
            var current=tcp;
            using(var limit=CancellationTokenSource.CreateLinkedTokenSource(stop))
            using(limit.Token.Register(()=>current.Dispose())){
                limit.CancelAfter(6500);
                var ct=limit.Token;
                var waiting=new HashSet<int>();
                int sent=0,received=0;
                while(received<n){
                    int batch=Math.Min(64-waiting.Count,(n-sent+Block-1)/Block);
                    if(batch>0){
                        var request=new byte[17*batch];
                        for(int i=0;i<batch;i++){
                            int count=Math.Min(Block,n-sent),at=17*i;
                            Tracker.Put(request,at,13);request[at+4]=6;
                            Tracker.Put(request,at+5,index);Tracker.Put(request,at+9,sent);Tracker.Put(request,at+13,count);
                            waiting.Add(sent);sent+=count;
                        }
                        await wire.WriteAsync(request,0,request.Length,ct).ConfigureAwait(false);
                    }
                    var packet=await Next(7,ct).ConfigureAwait(false);
                    Interlocked.Increment(ref Blocks);
                    int offset=Tracker.Get(packet,5);
                    Check(Tracker.Get(packet,1)==index && waiting.Remove(offset) && packet.Length-9==Math.Min(Block,n-offset));
                    Buffer.BlockCopy(packet,9,piece,offset,packet.Length-9);received+=packet.Length-9;
                    limit.CancelAfter(6500);
                }
                if(!Bencode.Digest(piece,n).SequenceEqual(info.Hashes.Skip(index*20).Take(20))){Interlocked.Increment(ref corrupt);throw new InvalidDataException();}
                Interlocked.Increment(ref Verified);
            }
        }
        // Lookahead is a bounded set of leases. Old pages can be evicted
        // immediately after completion; a decoder seek has its own demand pin.
        readonly HashSet<int> queued=new HashSet<int>();
        int lastStart=-1;
        async Task Warm(int index){
            try{using(await cache.AcquireAsync((long)index*info.Piece,lifetime.Token).ConfigureAwait(false)){}}
            catch(Exception){/* demand reads handle retry and report errors */}
            finally{lock(sync)queued.Remove(index);}
        }
        void Schedule(long offset){
            int index=(int)((info.Offset+offset)/info.Piece);
            lock(sync){
                if(index==lastStart || lifetime.IsCancellationRequested)return;
                lastStart=index;
                int window=Math.Min(ahead,Math.Max(3,Connections*2));
                for(int i=index;i<index+window && (long)i*info.Piece<info.Offset+Length && queued.Count<window;i++)
                    if(queued.Add(i))_ = Warm(i);
            }
        }
        public async Task PrimeAsync(int bytes,CancellationToken token){
            Schedule(0);
            // MP4 may need a moov atom at the end before the native decoder can open.
            // Sequential MKV/WebM must not fail startup just because a peer has not downloaded the final piece.
            // Any later decoder demand is still served through the same verified cache.
            if(Length>8000000 && Mime=="video/mp4"){using(await cache.AcquireAsync(info.Offset+Length-1,token).ConfigureAwait(false)){}}
            long end=info.Offset+Math.Min(Length,Math.Min(bytes,(long)ahead*info.Piece));
            for(long pos=info.Offset;pos<end;){
                Schedule(pos-info.Offset);
                using(var part=await cache.AcquireAsync(pos,token).ConfigureAwait(false))pos=part.Start+part.Count;
            }
        }
        public async Task<int> FillAsync(long offset,byte[] buffer,CancellationToken cancel){
            Check(offset>=0 && buffer.Length>0 && buffer.Length<=RollingCache.MaxChunkBytes && offset<=Length-buffer.Length);
            long pos=info.Offset+offset;
            for(int done=0;done<buffer.Length;){
                cancel.ThrowIfCancellationRequested();
                var demand=cache.AcquireAsync(pos,cancel);
                Schedule(pos-info.Offset);
                using(var part=await demand.ConfigureAwait(false)){
                    int start=(int)(pos-part.Start),count=Math.Min(buffer.Length-done,part.Count-start);
                    part.CopyTo(start,buffer,done,count);done+=count;pos+=count;
                }
            }
            return buffer.Length;
        }
    }
}
