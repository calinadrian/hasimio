using System;
using System.Linq;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;

namespace Hasimio.StreamProof
{
    // BEP 15. Only fixed public trackers, bounded IPv4 peers and outbound TCP.
    internal static class Tracker
    {
        internal static bool Public(IPAddress ip){
            byte[] b=ip.GetAddressBytes();
            if(b.Length!=4)return false;
            int a=b[0],s=b[1];
            return a>0 && a<224 && a!=10 && a!=127 && !(a==169 && s==254) &&
                !(a==100 && s>=64 && s<=127) && !(a==172 && s>=16 && s<=31) &&
                !(a==192 && (s==168 || s==0 || s==88)) && !(a==198 && (s==18 || s==19 || s==51)) &&
                !(a==203 && s==0 && b[2]==113);
        }
        internal static byte[] RandomBytes(int n){
            var b=new byte[n];using(var rng=RandomNumberGenerator.Create())rng.GetBytes(b);return b;
        }
        internal static int Get(byte[] b,int at)=>IPAddress.NetworkToHostOrder(BitConverter.ToInt32(b,at));
        internal static void Put(byte[] b,int at,int v)=>BitConverter.GetBytes(IPAddress.HostToNetworkOrder(v)).CopyTo(b,at);
        static async Task<byte[]> Exchange(UdpClient socket,byte[] request,int action,CancellationToken cancel){
            using(var limit=CancellationTokenSource.CreateLinkedTokenSource(cancel))
            using(limit.Token.Register(()=>socket.Dispose())){
                limit.CancelAfter(3500);
                RandomBytes(4).CopyTo(request,12);
                Put(request,8,action);
                await socket.SendAsync(request,request.Length).ConfigureAwait(false);
                var b=(await socket.ReceiveAsync().ConfigureAwait(false)).Buffer;
                if(b.Length<16 || b.Length>2048 || Get(b,0)!=action || Get(b,4)!=Get(request,12))throw new IOException();
                return b;
            }
        }
        internal static async Task<List<IPEndPoint>> Find(byte[] hash,byte[] peerId,CancellationToken stop
#if LOCAL_TEST
            , IPEndPoint local
#endif
        ){
#if LOCAL_TEST
            var hosts=new[]{"local:0"};
#else
            var hosts=new[]{"tracker.opentrackr.org:1337","open.demonii.com:1337","tracker.torrent.eu.org:451","open.stealth.si:80","tracker.dler.org:6969","exodus.desync.com:6969"};
#endif
            using(var limit=CancellationTokenSource.CreateLinkedTokenSource(stop)){
                var tasks=hosts.Select(host=>Query(host,hash,peerId,limit.Token
#if LOCAL_TEST
                    ,local
#endif
                )).ToList();
                var found=new List<IPEndPoint>();
                bool success=false;
                while(tasks.Count!=0){
                    var job=await Task.WhenAny(tasks).ConfigureAwait(false);
                    tasks.Remove(job);
                    var items=await job.ConfigureAwait(false);
                    if(items==null)continue;
                    success=true;
                    if(items.Count>0 && found.Count==0)limit.CancelAfter(1400);
                    found.AddRange(items);
                }
                stop.ThrowIfCancellationRequested();
                if(!success)throw new IOException("No tracker response");
                return found.Distinct().OrderBy(x=>Guid.NewGuid()).Take(80).ToList();
            }
        }
        static async Task<List<IPEndPoint>> Query(string endpoint,byte[] hash,byte[] peerId,CancellationToken stop
#if LOCAL_TEST
            ,IPEndPoint local
#endif
        ){
            var peers=new List<IPEndPoint>();
            try{
                stop.ThrowIfCancellationRequested();

#if LOCAL_TEST
                    if(!IPAddress.IsLoopback(local.Address))throw new IOException();
                    var ip=local.Address;
                    int portNumber=local.Port;
#else
                    var parts=endpoint.Split(':');var host=parts[0];int portNumber=int.Parse(parts[1]);
                    var dns=Dns.GetHostAddressesAsync(host);
                    if(await Task.WhenAny(dns,Task.Delay(3000,stop)).ConfigureAwait(false)!=dns)return null;
                    var ip=(await dns.ConfigureAwait(false)).First(Public);
#endif
                    using(var s=new UdpClient(AddressFamily.InterNetwork)){
                        s.Connect(ip,portNumber);
                        var init=new byte[16];Put(init,0,0x417);Put(init,4,0x27101980);
                        var id=await Exchange(s,init,0,stop).ConfigureAwait(false);
                        var req=new byte[98];Array.Copy(id,8,req,0,8);
                        hash.CopyTo(req,16);peerId.CopyTo(req,36);
                        Put(req,68,1);Put(req,80,2);RandomBytes(4).CopyTo(req,88);Put(req,92,64);
                        req[96]=0x1a;req[97]=0xe1;
                        var r=await Exchange(s,req,1,stop).ConfigureAwait(false);
                        if(r.Length<20 || (r.Length-20)%6!=0)return null;
                        for(int i=20;i<r.Length && peers.Count<80;i+=6){
                            var address=new IPAddress(new[]{r[i],r[i+1],r[i+2],r[i+3]});
                            int port=r[i+4]*256+r[i+5];
                            if(port>=1024 && Public(address))peers.Add(new IPEndPoint(address,port));
                        }
                    }

                return peers;
            }catch(Exception){return null;}
        }
    }
}
