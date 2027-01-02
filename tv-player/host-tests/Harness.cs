using System;using System.Linq;using System.Reflection;using System.Collections.Generic;using System.Threading;using Tizen.NUI;using Tizen.NUI.BaseComponents;using Tizen.Applications;using Tizen.Multimedia;using Hasimio.StreamProof;
class Harness {
 static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
 static FieldInfo Field(object o,string n)=>o.GetType().GetField(n,F)??throw new Exception("Missing "+n);
 static T Read<T>(object o,string n)=>(T)Field(o,n).GetValue(o);
 static void Write(object o,string n,object v)=>Field(o,n).SetValue(o,v);
 static object Call(object o,string n,params object[] args)=>o.GetType().GetMethod(n,F).Invoke(o,args);
 static void Tick(object app)=>Call(app,"Tick");
 static string Phase(object app)=>Field(app,"phase").GetValue(app).ToString();
 static IEnumerable<TextLabel> VisibleLabels(View v,bool ancestors=true){if(!v.Visible||!ancestors)yield break;if(v is TextLabel label)yield return label;foreach(var c in v.Children)foreach(var e in VisibleLabels(c))yield return e;}
 static string Labels()=>string.Join(" | ",VisibleLabels(Window.Instance.Root).Select(x=>x.Text));
 static void Assert(bool b,string m){if(!b)throw new Exception(m);}
 static void Key(string n){Window.Instance.Emit(n,true);Window.Instance.Emit(n,false);}

 static StreamPreview Start(string res){
  Window.Instance=new Window();AppControl.LastSent=null;Player.AutoSeek=true;
  Application.Current.DirectoryInfo.Resource=res;Application.Current.DirectoryInfo.Data=System.IO.Path.Combine(Environment.CurrentDirectory,"fixture-journal");var app=new StreamPreview();Call(app,"OnCreate");
  Write(app,"media",MediaRequest.Parse("play-v4:clip|30|v1"));Assert(Read<MediaRequest>(app,"media")!=null,"v4 intent rejected");
  Write(app,"accepted",true);Write(app,"pending",new string('a',32));Read<System.Diagnostics.Stopwatch>(app,"lifetime").Restart();
  Call(app,"StartPlayback");
  for(int i=0;i<200&&Phase(app)!="Playing";i++){Thread.Sleep(30);Tick(app);}
  Assert(Phase(app)=="Playing","Synthetic clip failed to enter Playing. phase "+Phase(app));Player p=Player.Current;
  p.Position=500;Tick(app);p.Position=1000;Tick(app);Assert(Read<bool>(app,"clockAdvanced"),"clock did not advance");return app;
 }
 static string Result(){var x=AppControl.LastSent;if(x==null)return null;return x.ExtraData.TryGet("hasimio.proof.result",out string v)?v:null;}
 static void Drain(StreamPreview app){for(int i=0;i<400&&Phase(app)!="Home";i++){Thread.Sleep(10);Tick(app);}Assert(Phase(app)=="Home","Back did not drain");}
 static void Age(object stopwatch,int millis){var f=stopwatch.GetType().GetField("_elapsed",F);if(f==null)throw new Exception("Stopwatch reflection missing");f.SetValue(stopwatch,(long)(millis*(double)System.Diagnostics.Stopwatch.Frequency/1000));}
 static void Main(string[] args){
  var app=Start(args[0]);Player p=Player.Current;
  Assert(Labels().Contains("PLAYING"),"first frame controls absent");Assert(!Read<TextLabel>(app,"label").Visible,"old full window label masks playback");
  Age(Read<System.Diagnostics.Stopwatch>(app,"lifetime"),6100);Tick(app);Assert(!Labels().Contains("PLAYING"),"playing overlay did not auto-hide after 5s");Key("Down");Assert(Labels().Contains("PLAYING"),"Down did not reveal after autohide");Key("Up");Tick(app);Assert(!Labels().Contains("PLAYING"),"Up didn't hide");
  Key("Down");Assert(Labels().Contains("PLAYING")&&Labels().Contains("Pause")&&Labels().Contains("Left / Right")&&Labels().Contains("0:01 / 0:12"),"Down lacks controls "+Labels());
  Window.Instance.Emit("XF86Down",true);Window.Instance.Emit("XF86Down",true);Assert(Read<bool>(app,"subtitleMenuOpen")&&Read<int>(app,"subtitleCursor")==-1,"held second Down unexpectedly moved menu focus");Window.Instance.Emit("XF86Down",false);Key("Back");Assert(Phase(app)=="Playing"&&Labels().Contains("PLAYING"),"Back from new subtitle menu exited playback");
  Window.Instance.Emit("OK",true);Window.Instance.Emit("OK",true);Assert(Phase(app)=="Paused"&&Labels().Contains("Resume"),"held OK toggled twice");Window.Instance.Emit("OK",false);
  Age(Read<System.Diagnostics.Stopwatch>(app,"lifetime"),12100);Key("Up");Tick(app);Assert(Labels().Contains("PAUSED")&&!Read<TextLabel>(app,"label").Visible,"pause overlay lost");
  Key("OK");Tick(app);Assert(Phase(app)=="Playing","OK release did not allow resume");Console.WriteLine("PASS actual OnRemote Down/Up, timed visibility, held/released OK, paused overlay (stub scene).");
  p.Position=600;Tick(app);Key("Left");Tick(app);Assert(Phase(app)=="Playing"&&p.Position==0&&!p.LatestAccurate,"600ms boundary seek did not settle: "+Phase(app));Key("Right");Tick(app);Assert(Phase(app)=="Playing"&&p.Position==3000&&!p.LatestAccurate,"forward exact target didn't settle");Console.WriteLine("PASS actual native boundary backseek + forward keyframe seek complete without forced exit.");
  Player.AutoSeek=false;p.Position=3200;Tick(app);Key("Right");Assert(Phase(app)=="Seeking","seek lock didn't enter");int calls=p.SeekCalls;
  Key("Left");Key("Right");Key("OK");Assert(p.SeekCalls==calls&&Phase(app)=="Seeking","overlapped seek");Key("Down");Assert(Labels().Contains("SEEKING"),"no seeking controls");
  Age(Read<System.Diagnostics.Stopwatch>(app,"deadline"),6500);Tick(app);Assert(Phase(app)=="Seeking"&&Labels().Contains("Waiting"),"slow seek closed rather than notice");p.CompleteSeek(true);Tick(app);Assert(Phase(app)=="Playing","late completed seek didn't settle");
  Key("Left");p.CompleteSeek(false);Tick(app);Assert(Phase(app)=="Playing"&&!p.Disposed,"usable seek failure closed player");Console.WriteLine("PASS actual native pending/slow seek, no overlapping seek, late completion and nonfatal errored seek.");
  Key("Right");Assert(Phase(app)=="Seeking","pending next seek setup");int held=p.SeekCalls;
  p.Position+=100;Tick(app);Age(Read<System.Diagnostics.Stopwatch>(app,"deadline"),51000);Tick(app);Assert(Phase(app)=="Playing","hard deadline with advancing usable source should continue");
  Key("Left");Assert(p.SeekCalls==held,"overlap after unconfirmed deadline");p.CompleteSeek(true);Tick(app);Key("Left");Assert(p.SeekCalls==held+1,"new seek stuck despite old settled");
  Key("Back");Drain(app);Assert(p.Disposed&&Result()=="cancelled-clean","Back during seek did not cancel: "+Result());p.CompleteSeek(false);p.TriggerError();p.TriggerCompleted();Tick(app);Assert(Phase(app)=="Home"&&Result()=="cancelled-clean","stale callbacks changed return");Console.WriteLine("PASS delayed outstanding seek remains locked, Back drains and stale callbacks do not alter result.");
  app=Start(args[0]);p=Player.Current;p.TriggerError();Tick(app);Drain(app);Assert(Result()=="error-interrupted-clean","post-start error misclassified: "+Result());
  app=Start(args[0]);p=Player.Current;Player.AutoSeek=false;Key("Right");Assert(Phase(app)=="Seeking","seek error setup");p.TriggerError();Tick(app);Drain(app);Assert(Result()=="error-seek-clean","post-start seek fatal mislabeled "+Result());Console.WriteLine("PASS genuine after-start playback and seek interruption use distinct nonce-qualified typed outcomes.");
  SubtitleTests(args[0]); ExternalSubtitleUi(args[0]);
 }

 static void SubtitleTests(string res){
  // Original synthetic caption strings only. The real Program drives the
  // existing generated clip through the real loopback bridge; Tizen's
  // subtitle track and native decoder callbacks are simulated by the shim.
  Player.DefaultSubtitleLanguages=new[]{"eng","ron","en",null,"fra","es","de","ita","por"};
  var app=Start(res);var p=Player.Current;
  Assert(p.SubtitleTrackInfo.ReadCalls==0,"optional subtitle SDK touched startup");
  Age(Read<System.Diagnostics.Stopwatch>(app,"lifetime"),6100);Tick(app);Key("Down");
  Assert(!Read<bool>(app,"subtitleMenuOpen")&&Labels().Contains("PLAYING"),"first Down no longer reveals transport");
  Key("Down");Assert(Read<bool>(app,"subtitleMenuOpen")&&Labels().Contains("English")&&Labels().Contains("Romanian")&&Labels().Contains("Track 4"),"subtitle menu lacks language/unknown labels: "+Labels());
  Assert(p.SubtitleTrackInfo.LanguageCalls<=4,"opening a menu enumerated invisible tracks");
  Key("Down");Key("OK");Assert(!Read<bool>(app,"subtitleMenuOpen")&&Read<int>(app,"subtitleSelected")==0&&p.SubtitleTrackInfo.Selected==0&&p.State==PlayerState.Playing,"track selection didn't retain playing state");
  var stale=p.CaptionHandler();p.EmitSubtitle("Generated blue square",1500);Tick(app);
  Assert(Labels().Contains("Generated blue square"),"caption not drawn");
  p.SubtitleTrackInfo.FailRead=true;Key("Down");Assert(Labels().Contains("Subtitle tracks unavailable"),"transient subtitle metadata failure not explained");Key("Back");
  Assert(Read<int>(app,"subtitleSelected")==0&&p.CaptionHandler()!=null,"Back silently disabled active subtitle on metadata failure");p.SubtitleTrackInfo.FailRead=false;
  p.EmitSubtitle("Generated blue square",1500);Tick(app);Assert(Labels().Contains("Generated blue square"),"transient read disabled callback");
  Assert(Read<View>(app,"captionPanel").Position2D.Y==-188,"caption overlaps controls");
  Key("Up");Tick(app);Assert(Read<View>(app,"captionPanel").Position2D.Y==-42,"captions didn't move near picture bottom");
  p.Position=2501;Tick(app);Assert(!Labels().Contains("Generated blue square"),"caption ignored media clock expiry");
  Key("OK");Assert(Phase(app)=="Paused","normal pause broke");
  p.EmitSubtitle("Paused test line",1200);Tick(app);Age(Read<System.Diagnostics.Stopwatch>(app,"lifetime"),15000);Tick(app);
  Assert(Labels().Contains("Paused test line"),"paused captions expired against wall time");
  Key("Down");Assert(Read<bool>(app,"subtitleMenuOpen"),"subtitle menu inaccessible while paused");Key("Down");Key("OK");
  Assert(p.State==PlayerState.Paused&&p.SubtitleTrackInfo.Selected==1&&Read<int>(app,"subtitleSelected")==1,"Romanian selection while paused resumed unexpectedly");
  stale?.Invoke(p,new SubtitleUpdatedEventArgs{Text="Stale old language",Duration=9000});Tick(app);
  Assert(!Labels().Contains("Stale old language")&&!Labels().Contains("Paused test line"),"old-language callback repainted");
  p.EmitSubtitle("Synthetic subtitle two",5000);Tick(app);Assert(Labels().Contains("Synthetic subtitle two"),"switched subtitle didn't display");
  Key("OK");Tick(app);Assert(Phase(app)=="Playing","resume broke");
  var beforeSeek=p.CaptionHandler();Player.AutoSeek=false;Key("Right");Assert(Phase(app)=="Seeking","seek broken");
  beforeSeek?.Invoke(p,new SubtitleUpdatedEventArgs{Text="Old seek cue",Duration=9000});Tick(app);
  Assert(!Labels().Contains("Old seek cue")&&!Labels().Contains("Synthetic subtitle two"),"caption leaked into seek");
  Key("Down");Assert(!Read<bool>(app,"subtitleMenuOpen"),"subtitle switch overlapped seek");
  p.CompleteSeek(true);Tick(app);Assert(Phase(app)=="Playing","new seek failed to settle");
  p.EmitSubtitle("Seek settled caption",2500);Tick(app);Assert(Labels().Contains("Seek settled caption"),"caption subscription not restored after seek");
  Key("Down");Assert(Read<bool>(app,"subtitleMenuOpen"),"menu not reachable after seek");
  Key("Up");Key("Up");Key("OK");Assert(Read<int>(app,"subtitleSelected")==-1&&p.SubtitleTrackInfo.Selected==1&&p.CaptionHandler()==null,"Off tried invalid SDK track or subscription retained");
  beforeSeek?.Invoke(p,new SubtitleUpdatedEventArgs{Text="Off leak",Duration=9000});Tick(app);Assert(!Labels().Contains("Off leak")&&!Labels().Contains("Seek settled caption"),"Off didn't clear old captions");
  Key("Down");for(int i=0;i<9;i++)Key("Down");Assert(Labels().Contains("Track 9")&&Read<int>(app,"subtitleCursor")==8,"scrolling failed at ninth subtitle");
  Key("Back");Assert(Phase(app)=="Playing"&&Read<int>(app,"subtitleSelected")==-1,"Back changed selected track or stopped playback");
  p.SubtitleTrackInfo.FailSelection=true;Key("Down");Key("Down");Key("OK");
  Assert(Phase(app)=="Playing"&&Read<int>(app,"subtitleSelected")==-1&&Labels().Contains("Couldn't select"),"unsupported track selection killed playback or was hidden");
  p.SubtitleTrackInfo.FailSelection=false;Key("Down");Key("Down");Key("OK");p.TriggerError(PlayerError.SubtitleNotSupported);Tick(app);
  Assert(Read<int>(app,"subtitleSelected")==-1&&Phase(app)=="Playing"&&!p.Disposed,"optional subtitle error killed otherwise healthy playback");
  Key("Back");Drain(app);Assert(p.CaptionHandler()==null&&p.Disposed,"close didn't detach or dispose");
  Console.WriteLine("PASS actual native selector: two Down presses, bounded language discovery, switch, real media clock, pause/resume, seek invalidation, Off, scrolling, cancel, unsupported selection/error, cleanup.");

  Player.DefaultSubtitleLanguages=new string[0];app=Start(res);p=Player.Current;Key("Down");Assert(Labels().Contains("No supported subtitle tracks"),"no-track state incorrect");
  Key("Back");p.SubtitleTrackInfo.FailRead=true;Key("Down");Assert(Labels().Contains("Subtitle tracks unavailable"),"SDK failure shown as missing tracks");
  Key("Back");Key("Back");Drain(app);Console.WriteLine("PASS no supported tracks and SDK error neutral; ordinary playback/Back work.");

  var inbox=new Hasimio.StreamProof.CaptionInbox();long epoch=inbox.Reset();
  inbox.Offer(epoch,"Original <i>plain</i>\r\nline\u0000\u202e",1000);Assert(inbox.At(500)=="Original <i>plain</i>\nline","caption filter removed ordinary text or retained control");
  Assert(inbox.At(1499).Length>0&&inbox.At(1500)=="","caption duration incorrect");
  inbox.Offer(epoch,new string('X',5000),uint.MaxValue);Assert(inbox.At(10000).Length==240,"caption size bound failed");
  Assert(inbox.At(40000)=="","caption duration maximum failed");
  long next=inbox.Reset();inbox.Offer(epoch,"Retired",30000);Assert(inbox.At(0)=="","retired callback accepted");
  inbox.Offer(next,"Fresh",100);Assert(inbox.At(2)=="Fresh","fresh generation not accepted");
  Assert(Hasimio.StreamProof.SubtitleLanguages.Label("../../raw",5)=="Track 6","untrusted language string exposed");
  Console.WriteLine("PASS caption text, duration, stale generations and language metadata bounds.");
 }

 static string OnlinePage(StreamPreview app)=>Field(app,"externalPage").GetValue(app).ToString();
 static void WaitOnline(StreamPreview app,string expected){
  for(int i=0;i<300&&OnlinePage(app)!=expected;i++){Thread.Sleep(10);Tick(app);}
  Assert(OnlinePage(app)==expected,"Online subtitle page should be "+expected+", got "+OnlinePage(app));
 }
 static void ExternalSubtitleUi(string res){
  int calls=0;
  OnlineSubtitles.TestHandlerFactory=()=>new ExternalSubtitleTests.FakeHandler((req,ct)=>{
   Interlocked.Increment(ref calls);return System.Threading.Tasks.Task.FromResult(ExternalSubtitleTests.Reply(req,req.RequestUri.Host=="opensubtitles-v3.strem.io"?ExternalSubtitleTests.ExampleJson:ExternalSubtitleTests.ExampleSrt));});
  Player.DefaultSubtitleLanguages=new string[0];var app=Start(res);var p=Player.Current;
  // Actual Program renders the existing generated clip; mock only its
  // approved current-title context. Production v5 tuple acceptance/rejection
  // is independently exercised through MediaRequest.Parse; no real media.
  var media=Read<MediaRequest>(app,"media");media.ExternalVideoId="tt1234567:2:5";media.PreferredSubtitleLanguage="ron";
  Assert(calls==0,"unsolicited external network activity");
  Key("Down");Assert(Labels().Contains("Search OpenSubtitles")&&Labels().Contains("Search shares IMDb ID")&&calls==0,"explicit search action/privacy hint missing");
  Key("Down");Key("OK");WaitOnline(app,"Languages");
  Assert(calls==1&&Labels().Contains("Romanian")&&Labels().Contains("English"),"language options unavailable");
  Key("OK");Assert(OnlinePage(app)=="Versions"&&Labels().Contains("Original Romanian release")&&calls==1,"language selection auto downloaded or release missing");
  Key("OK");WaitOnline(app,"Main");Assert(!Read<bool>(app,"subtitleMenuOpen")&&Read<int>(app,"subtitleSelected")==-2&&calls==2,"version didn't download and select");
  Tick(app);Assert(Labels().Contains("Original first square")&&p.State==PlayerState.Playing,"timed external caption not visible on actual overlay");
  Player.AutoSeek=false;Key("Right");Assert(Phase(app)=="Seeking"&&!Labels().Contains("Original first square"),"caption leaked during pending seek");
  p.CompleteSeek(true);Tick(app);Assert(Phase(app)=="Playing"&&Labels().Contains("Original blue triangle"),"external cue didn't follow settled seek");
  p.Position=2000;Tick(app);Assert(Labels().Contains("Original first square")&&Labels().Contains("Original blue triangle"),"backward clock/overlap not rendered");
  Key("OK");Tick(app);Age(Read<System.Diagnostics.Stopwatch>(app,"lifetime"),20000);Tick(app);Assert(Labels().Contains("Original first square")&&Phase(app)=="Paused","external cue didn't survive pause");
  Key("Down");Assert(Labels().Contains("Romanian (downloaded)")&&Labels().Contains("Off"),"downloaded track not selectable");
  Key("Up");Key("OK");Assert(Read<int>(app,"subtitleSelected")==-1&&!Labels().Contains("Original first square"),"Off doesn't hide external captions");
  Key("Down");Key("Down");Key("OK");Tick(app);Assert(Read<int>(app,"subtitleSelected")==-2&&Labels().Contains("Original first square")&&calls==2,"session-local external track couldn't be re-enabled");
  p.SubtitleTrackInfo.Languages=new[]{"en"};p.SubtitleTrackInfo.FailSelection=true;
  Key("Down");Key("Up");Key("OK");Tick(app);Assert(Read<int>(app,"subtitleSelected")==-2&&Labels().Contains("Original first square")&&Labels().Contains("restored downloaded subtitles"),"failed embedded switch discarded active external track");
  p.SubtitleTrackInfo.FailSelection=false;p.SubtitleTrackInfo.Languages=new string[0];

  var started=new System.Threading.Tasks.TaskCompletionSource<bool>(System.Threading.Tasks.TaskCreationOptions.RunContinuationsAsynchronously);
  var canceled=new System.Threading.Tasks.TaskCompletionSource<bool>(System.Threading.Tasks.TaskCreationOptions.RunContinuationsAsynchronously);
  OnlineSubtitles.TestHandlerFactory=()=>new ExternalSubtitleTests.FakeHandler(async(req,ct)=>{
    started.TrySetResult(true);try{await System.Threading.Tasks.Task.Delay(System.Threading.Timeout.Infinite,ct);}catch(OperationCanceledException){canceled.TrySetResult(true);throw;}
    throw new Exception();});
  Key("Down");Key("Down");Key("OK");Assert(started.Task.Wait(3000),"search didn't start");Assert(OnlinePage(app)=="Searching","search pending state absent");
  Key("Back");Assert(OnlinePage(app)=="Main"&&Read<int>(app,"subtitleSelected")==-2,"cancel lost prior selected external track");
  Assert(canceled.Task.Wait(3000),"Back didn't cancel provider request");Key("Back");Tick(app);
  Assert(Phase(app)=="Paused"&&Labels().Contains("Original first square"),"Back from external submenu stopped playback or lost captions");
  OnlineSubtitles.TestHandlerFactory=()=>new ExternalSubtitleTests.FakeHandler((req,ct)=>System.Threading.Tasks.Task.FromResult(ExternalSubtitleTests.Reply(req,"503",System.Net.HttpStatusCode.ServiceUnavailable)));
  // A retired async cancellation may still be settling. Wait rather than
  // overlap it, and retry only by intentional user action.
  for(int i=0;i<100;i++){var retired=Read<System.Threading.Tasks.Task>(app,"retiredSubtitleWork");if(retired==null||retired.IsCompleted)break;Thread.Sleep(10);}
  Key("Down");Key("Down");Key("OK");WaitOnline(app,"Error");Key("Back");Key("Back");Tick(app);
  Assert(Phase(app)=="Paused"&&Read<int>(app,"subtitleSelected")==-2&&Labels().Contains("Original blue triangle"),"provider error disrupted previous external caption/playback");
  Key("Back");Drain(app);Assert(Read<int>(app,"subtitleSelected")==-1&&Read<TimedCaptionTrack>(app,"externalTrack")==null&&p.Disposed,"external session data retained after exit");
  OnlineSubtitles.TestHandlerFactory=null;
  Console.WriteLine("PASS actual Program remote OpenSubtitles search → language → release → explicit download, timing/seek/pause, Off/re-enable, Back cancellation, provider-error preservation and session cleanup.");
 }
}
