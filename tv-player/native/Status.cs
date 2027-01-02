using System;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

// Temporary TV-side status only. SDK loopback; no commands or request body.
internal static class CheckStatus {
    static TcpListener socket;
    internal static volatile string Text="initializing";
    internal static void Start(){
        try{
            var listener=new TcpListener(IPAddress.Loopback,38642);
            listener.Start(2);socket=listener;
            Task.Run(async()=>{
                try{
                    for(int i=0;i<480;i++){
                        using(var c=await listener.AcceptTcpClientAsync().ConfigureAwait(false)){
                            c.SendTimeout=400;
                            var b=Encoding.ASCII.GetBytes("HASIMIO-CHECK "+Text+"\n");
                            c.GetStream().Write(b,0,b.Length);
                        }
                    }
                }catch(Exception){}finally{listener.Stop();}
            });
        }catch(Exception){}
    }
    internal static void Stop(){try{socket?.Stop();}catch{}}
}
