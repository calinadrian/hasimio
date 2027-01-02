using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using Hasimio.StreamProof;
internal static class StartTests {
    static void Check(bool yes){if(!yes)throw new Exception("Startup handoff invariant failed.");}
    sealed class Fixture{internal int id;internal bool closed;}
    internal static async Task Run(){
        Check(MediaRequest.Parse("multitest|30|0-0-0-0-0-0-0-0-0")==null);
        Check(MediaRequest.Parse("lookup|30|tt1234567")!=null &&
              MediaRequest.Parse("lookup|30|tt1234567:2:5/120")?.Resume==120);
        Check(MediaRequest.Parse("play-v2:lookup|30|tt1234567:2:5/120")?.ExplicitPlay==true);
        Check(MediaRequest.Parse("lookup|30|tt1234567")?.ExplicitPlay==false);
        Check(MediaRequest.Parse("play-v2:play-v2:lookup|30|tt1234567")==null);
        Check(MediaRequest.Parse("play-v2:mp4|30|https://127.0.0.1/a.mp4")==null);
        Check(MediaRequest.Parse("play-v2:multitest|30|0-0-0-0-0-0-0-0-0")==null);
        Check(MediaRequest.Parse("play-v2:torrentio|30|tt1234567")==null);
        Check(MediaRequest.Parse("play-v3:lookup|30|tt1234567:2:5/120")?.DetailedStatus==true);
        Check(MediaRequest.Parse("play-v3:lookup|30|tt1234567")?.ExplicitPlay==true);
        Check(MediaRequest.Parse("play-v2:lookup|30|tt1234567")?.DetailedStatus==false);
        Check(MediaRequest.Parse("lookup|30|tt1234567")?.DetailedStatus==false);
        Check(MediaRequest.Parse("play-v3:play-v2:lookup|30|tt1234567")==null);
        Check(MediaRequest.Parse("play-v3:mp4|30|https://127.0.0.1/a.mp4")==null);
        foreach(var code in new[]{"lookup","empty","tracker","no-peers","metadata","buffer","pieces","decoder","timeout","source"}){
            Check(PlaybackFailure.Result(true,code)=="error-"+code+"-clean");
            Check(PlaybackFailure.Result(false,code)=="error-clean");
        }
        Check(PlaybackFailure.Opening("status-503")=="lookup");
        Check(PlaybackFailure.Opening("pair")=="buffer");
        Check(PlaybackFailure.Result(true,"https://not-returned.invalid/title")=="error-source-clean");
        Check(PlaybackFailure.Opening("untrusted-value")=="source");
        Console.WriteLine("PASS explicit v2/v3 intent, legacy compatibility, safe stage result allowlist and input validation.");
        var all=new List<Fixture>();var events=new List<string>();
        Func<int,CancellationToken,Task<Fixture>> open=(id,ct)=>{
            if(id==2)Check(all.Count==1 && all[0].closed);
            var f=new Fixture{id=id};all.Add(f);events.Add("open"+id);return Task.FromResult(f);};
        Func<Fixture,Task> close=f=>{Check(!f.closed);f.closed=true;events.Add("close"+f.id);return Task.CompletedTask;};
        Func<Fixture,CancellationToken,Task> prime=(f,ct)=>{events.Add("prime"+f.id);return f.id==1?Task.FromException(new IOException("Generated source supplied metadata, not media.")):Task.CompletedTask;};
        var winner=await PlaybackCandidates.OpenReady(new[]{1,2},open,prime,close,2500,CancellationToken.None);
        Check(winner.id==2 && !winner.closed && string.Join(",",events)=="open1,prime1,close1,open2,prime2");
        await close(winner);
        Console.WriteLine("PASS failed startup buffer closes first source before selecting second.");
        all.Clear();events.Clear();
        bool singleFailed=false;try{await PlaybackCandidates.OpenReady(new[]{1},open,prime,close,500,CancellationToken.None);}
        catch(IOException){singleFailed=true;}
        Check(singleFailed && all.Count==1 && all[0].closed);
        Console.WriteLine("PASS failed manual selection never changes file.");
        all.Clear();events.Clear();
        winner=await PlaybackCandidates.OpenReady(new[]{1,2},open,async(f,ct)=>{if(f.id==1)await Task.Delay(Timeout.Infinite,ct);},close,200,CancellationToken.None);
        Check(winner.id==2 && all[0].closed);await close(winner);
        Console.WriteLine("PASS unresponsive startup advances on time limit.");
        all.Clear();events.Clear();
        using(var user=new CancellationTokenSource()){
            bool canceled=false;
            try{await PlaybackCandidates.OpenReady(new[]{1,2},open,(f,ct)=>{user.Cancel();return Task.CompletedTask;},close,2000,user.Token);}
            catch(OperationCanceledException){canceled=true;}
            Check(canceled && all.Count==1 && all[0].closed);
        }
        Console.WriteLine("PASS Back during preparation drains and never opens a replacement.");
    }
}
