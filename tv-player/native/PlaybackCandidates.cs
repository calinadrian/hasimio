using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace Hasimio.StreamProof
{
    internal static class PlaybackCandidates
    {
        // A responsive connection alone isn't a playable source. Keep alternatives
        // until this candidate has supplied its verified startup buffer.
        internal static async Task<T> OpenReady<C,T>(C[] choices,
            Func<C,CancellationToken,Task<T>> open, Func<T,CancellationToken,Task> prime,
            Func<T,Task> close, int timeoutMs, CancellationToken stop) where T:class
        {
            if(choices.Length==0) throw new IOException("No playable files.");
            for(int i=0;i<choices.Length;i++){
                stop.ThrowIfCancellationRequested();
                using(var limit=CancellationTokenSource.CreateLinkedTokenSource(stop)){
                    limit.CancelAfter(timeoutMs);
                    T source=null;
                    try{
                        source=await open(choices[i],limit.Token).ConfigureAwait(false);
                        await prime(source,limit.Token).ConfigureAwait(false);
                        limit.Token.ThrowIfCancellationRequested();
                        return source;
                    }catch(Exception e) when (e is IOException || e is OperationCanceledException || e is System.Net.Sockets.SocketException || e is ObjectDisposedException || e is InvalidDataException){
                        if(source!=null) await close(source).ConfigureAwait(false);
                        stop.ThrowIfCancellationRequested();
                        if(i==choices.Length-1) throw;
                    }catch{
                        if(source!=null) await close(source).ConfigureAwait(false);
                        throw;
                    }
                }
            }
            throw new IOException("No source could start.");
        }
    }
}
