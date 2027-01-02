using System;
using System.Threading;
using System.Threading.Tasks;

namespace Hasimio.StreamProof
{
    internal static class SourceStartup
    {
        // Legacy DNS resolution has no CancellationToken overload; stop waiting
        // when the app is cancelled/deadline expires. A late resolver operation
        // receives no source credentials or later network action.
        internal static async Task<T> AwaitBounded<T>(Task<T> operation,int timeoutMs,CancellationToken stop)
        {
            if(operation==null)throw new ArgumentNullException(nameof(operation));
            if(timeoutMs<1 || timeoutMs>30000)throw new ArgumentOutOfRangeException(nameof(timeoutMs));
            using(var limit=CancellationTokenSource.CreateLinkedTokenSource(stop)){
                var timer=Task.Delay(timeoutMs,limit.Token);
                if(await Task.WhenAny(operation,timer).ConfigureAwait(false)==operation){
                    limit.Cancel();stop.ThrowIfCancellationRequested();return await operation.ConfigureAwait(false);
                }
                _=operation.ContinueWith(t=>GC.KeepAlive(t.Exception),CancellationToken.None,
                    TaskContinuationOptions.OnlyOnFaulted|TaskContinuationOptions.ExecuteSynchronously,TaskScheduler.Default);
                stop.ThrowIfCancellationRequested();
                throw new TimeoutException("Source address lookup timed out");
            }
        }
    }
}
