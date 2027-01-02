using System;
using Hasimio.StreamProof;
internal static class ControlsTests
{
    static void Check(bool yes){if(!yes)throw new Exception("Native transport/seek invariant failed.");}
    internal static void Run()
    {
        Check(!PlaybackNavigation.MayExitClosing(9999));
        Check(PlaybackNavigation.MayExitClosing(10000));
        Check(PlaybackNavigation.Target(600,18000,-3000)==0);
        Check(PlaybackNavigation.Target(17000,18000,10000)==17500);
        Check(PlaybackNavigation.Target(1000,0,5000)==1000);
        Check(PlaybackNavigation.Target(int.MaxValue-100,18000,10000)==17500);
        Check(PlaybackNavigation.EvaluateSeek(true,false,0,0,50,true,true)==SeekResult.Reached);
        Check(PlaybackNavigation.EvaluateSeek(true,false,6000,10000,500,true,true)==SeekResult.Pending);
        Check(PlaybackNavigation.EvaluateSeek(true,false,6000,10000,6500,true,true)==SeekResult.Unconfirmed);
        Check(PlaybackNavigation.EvaluateSeek(true,false,10000,10000,6500,false,false)==SeekResult.Interrupted);
        Check(PlaybackNavigation.EvaluateSeek(false,false,1000,10000,4501,true,false)==SeekResult.Pending);
        Check(PlaybackNavigation.EvaluateSeek(false,false,1000,10000,6500,true,false)==SeekResult.Slow);
        Check(PlaybackNavigation.EvaluateSeek(false,false,1000,10000,50000,true,true)==SeekResult.Unconfirmed);
        Check(PlaybackNavigation.EvaluateSeek(false,false,1000,10000,50000,true,false)==SeekResult.Interrupted);
        Check(PlaybackNavigation.EvaluateSeek(true,true,1000,10000,10,true,false)==SeekResult.Failed);
        Check(PlaybackNavigation.EvaluateSeek(true,true,1000,10000,10,false,false)==SeekResult.Interrupted);
        Console.WriteLine("PASS bounded seeks, boundary hops, approximate keyframes, delayed and faulted seek recovery, genuine stalled interruption.");
        var show=new ControlVisibility();
        Check(!show.Visible(0,false,false));show.Reveal(100);
        Check(show.Visible(100,false,false)&&show.Visible(5099,false,false)&&!show.Visible(5100,false,false));
        Check(show.Visible(10000,true,false)&&show.Visible(10000,false,true));
        show.Reveal(10000);show.Hide();Check(!show.Visible(10001,false,false));
        var keys=new RemoteTransport();Check(keys.Press("ok",1));Check(!keys.Press("ok",200));keys.Release("ok");Check(keys.Press("ok",201));
        Check(keys.Press("left",300));Check(!keys.Press("left",800));Check(keys.Press("left",1600));
        Console.WriteLine("PASS playback controls auto-hide, paused/seeking always visible, held-key repeat suppression and release.");
        Check(MediaRequest.Parse("play-v4:clip|30|v1")?.PostStartStatus==true);
        Check(MediaRequest.Parse("play-v3:clip|30|v1")?.PostStartStatus==false);
        Check(MediaRequest.Parse("play-v4:play-v3:clip|30|v1")==null);
        Check(MediaRequest.Parse("play-v4:mp4|30|https://127.0.0.1/a.mp4")==null);
        Check(PlaybackFailure.Result(true,"decoder",true,true,true)=="error-seek-clean");
        Check(PlaybackFailure.Result(true,"decoder",true,false,true)=="error-interrupted-clean");
        Check(PlaybackFailure.Result(true,"decoder",false,true,true)=="error-decoder-clean");
        Check(PlaybackFailure.Result(true,"decoder",true,true,false)=="error-decoder-clean");
        Check(PlaybackFailure.Result(false,"decoder",true,true,true)=="error-clean");
        Console.WriteLine("PASS v4 post-start failure only after clock advance, v3 and legacy result compatibility.");
    }
}
