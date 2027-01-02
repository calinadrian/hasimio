using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
namespace Tizen.Applications {
 public class AppControl { public string ApplicationId,Operation,Uri,Mime,Category; public ExtraDataCollection ExtraData=new ExtraDataCollection(); public static AppControl LastSent; public static bool FailSend; public static void SendLaunchRequest(AppControl a){ if(FailSend)throw new InvalidOperationException("Synthetic return failure"); LastSent=a; } public class ExtraDataCollection { readonly Dictionary<string,string[]> d=new Dictionary<string,string[]>(); public void Add(string k,string s)=>d[k]=new[]{s}; public void Add(string k,string[] s)=>d[k]=s; public bool IsCollection(string k)=>d.ContainsKey(k); public bool TryGet(string k,out IEnumerable<string> v){v=d.TryGetValue(k,out var a)?a:null;return v!=null;} public bool TryGet(string k,out string v){v=d.TryGetValue(k,out var a)?a.SingleOrDefault():null;return v!=null;} public IEnumerable<string> GetKeys()=>d.Keys;}}
 public class AppControlOperations { public const string Default="default"; }
 public enum AppControlReplyResult { Failed,Succeeded } public class ReceivedAppControl:AppControl { public string CallerApplicationId;public bool IsReplyRequest=true; public void ReplyToLaunchRequest(AppControl a,AppControlReplyResult r){}}
 public class AppControlReceivedEventArgs:EventArgs {public ReceivedAppControl ReceivedAppControl;}
 public class Application {public static Application Current=new Application(); public AppInfo ApplicationInfo=new AppInfo();public DirInfo DirectoryInfo=new DirInfo();public class AppInfo { public string ApplicationId="org.hasimio.player"; } public class DirInfo{public string Resource,Data;}}
}
namespace Tizen.NUI {
 using Tizen.Applications;
 public class NUIApplication {public void Run(string[] args){}public bool Exited;public void Exit(){Exited=true;}protected virtual void OnCreate(){}protected virtual void OnPause(){}protected virtual void OnTerminate(){}protected virtual void OnAppControlReceived(AppControlReceivedEventArgs e){} }
 public enum ParentOrigin{TopLeft,Center,BottomCenter,BottomLeft,TopCenter} public enum PivotPoint{TopLeft,Center,BottomCenter,BottomLeft,TopCenter} public enum HorizontalAlignment{Begin,Center,End} public enum VerticalAlignment{Center,Top,Bottom,End} public enum ResizePolicyType{FillToParent,Fixed}
 public struct Size2D{public int Width,Height;public Size2D(int w,int h){Width=w;Height=h;}} public struct Position2D{public int X,Y; public Position2D(int x,int y){X=x;Y=y;}}
 public class Color {public readonly float R,G,B,A;public Color(float r,float g,float b,float a){R=r;G=g;B=b;A=a;}public static Color Black=new Color(0,0,0,1),White=new Color(1,1,1,1),Transparent=new Color(0,0,0,0);}
 public class Key{ public enum StateType{Down,Up};public StateType State;public string KeyPressedName;public int KeyCode;}
 public class Window { public static Window Instance=new Window(); public BaseComponents.View Root=new BaseComponents.View(); public Color BackgroundColor;public Size2D Size2D=new Size2D(1280,720);public event EventHandler<KeyEventArgs> KeyEvent; public BaseComponents.View GetDefaultLayer()=>Root;public class KeyEventArgs:EventArgs{public Key Key;} public void Emit(string name, bool down=true){KeyEvent?.Invoke(this,new KeyEventArgs{Key=new Key {KeyPressedName=name,State=down?Key.StateType.Down:Key.StateType.Up}});} }
 public class Timer {public Timer(int i){}public event EventHandler<EventArgs> Tick;public void Start(){}public void Stop(){}}
}
namespace Tizen.NUI.BaseComponents {using Tizen.NUI;
 public class View{public bool Visible=true;public List<View> Children=new List<View>(); public ParentOrigin ParentOrigin;public PivotPoint PivotPoint;public bool PositionUsesPivotPoint;public Size2D Size2D;public Position2D Position2D;public float PositionX,PositionY;public ResizePolicyType HeightResizePolicy,WidthResizePolicy;public Color BackgroundColor;public float Opacity;public static bool FailControlPanel;public void Add(View v){if(FailControlPanel&&v.Size2D.Width==1000)throw new InvalidOperationException("Synthetic scene construction failure");Children.Add(v);}public void Hide()=>Visible=false;public void Show()=>Visible=true;}
 public class TextLabel:View{public TextLabel(string s=""){Text=s;}public string Text;public Color TextColor;public float PixelSize,PointSize;public HorizontalAlignment HorizontalAlignment;public VerticalAlignment VerticalAlignment;public bool MultiLine,EnableMarkup;}
}
namespace Tizen.Multimedia {
 public class Display{public Display(Tizen.NUI.Window w){}} public enum PlayerDisplayMode{LetterBox} public class PlayerBufferingTime{public PlayerBufferingTime(int a,int b){}} public class MediaUriSource{public Uri Uri;public MediaUriSource(string u){Uri=new Uri(u);}}
 public enum PlayerState{Idle,Ready,Playing,Paused}
 public enum PlayerError{Unknown,SubtitleNotSupported}
 public class PlayerErrorOccurredEventArgs:EventArgs{public PlayerError Error;}
 public class SubtitleUpdatedEventArgs:EventArgs{public uint Duration;public string Text;}
 public class PlayerTrackInfo{
  public string[] Languages;public bool FailRead,FailSelection;public int SelectCalls,ReadCalls,LanguageCalls;int selected=0;
  public int GetCount(){ReadCalls++;if(FailRead)throw new NotSupportedException();return Languages.Length;}
  public string GetLanguageCode(int i){LanguageCalls++;if(FailRead)throw new NotSupportedException();return Languages[i];}
  public int Selected{get=>selected;set{SelectCalls++;if(FailSelection)throw new NotSupportedException();if(value<0||value>=Languages.Length)throw new ArgumentOutOfRangeException();selected=value;}}
 }
 public class Player:IDisposable {
  public static Player Current; public static bool AutoSeek=true,HoldPrepare;public static string[] DefaultSubtitleLanguages=new string[0];public PlayerTrackInfo SubtitleTrackInfo=new PlayerTrackInfo{Languages=DefaultSubtitleLanguages};public TaskCompletionSource<bool> PendingPrepare; public bool Disposed;public int Position,SeekCalls;public TaskCompletionSource<bool> PendingSeek;public int LatestTarget; public bool LatestAccurate;public Player(){Current=this;}
  public Display Display;public PlayerBufferingTime BufferingTime;public Settings DisplaySettings=new Settings();public class Settings{public PlayerDisplayMode Mode;}
  public Info StreamInfo=new Info();public class Info {public int GetDuration()=>12000;}
  public PlayerState State=PlayerState.Idle; public MediaUriSource Source; public void SetSource(MediaUriSource s){Source=s;if(!s.Uri.IsLoopback)throw new Exception("Test prohibits non-loopback source.");}
  public event EventHandler<EventArgs> PlaybackCompleted;public event EventHandler<PlayerErrorOccurredEventArgs> ErrorOccurred;public event EventHandler<SubtitleUpdatedEventArgs> SubtitleUpdated;
  public EventHandler<SubtitleUpdatedEventArgs> CaptionHandler()=>SubtitleUpdated;
  public void EmitSubtitle(string text,uint duration)=>SubtitleUpdated?.Invoke(this,new SubtitleUpdatedEventArgs{Text=text,Duration=duration});
  public async Task PrepareAsync(){using var client=new HttpClient();client.DefaultRequestHeaders.Range=new System.Net.Http.Headers.RangeHeaderValue(0,1023);using var r=await client.GetAsync(Source.Uri);if(r.StatusCode!=System.Net.HttpStatusCode.PartialContent||(await r.Content.ReadAsByteArrayAsync()).Length!=1024)throw new Exception("Synthetic fixture range failed");if(HoldPrepare){PendingPrepare=new TaskCompletionSource<bool>();await PendingPrepare.Task;}State=PlayerState.Ready;}
  public void Start(){State=PlayerState.Playing;}public void Pause(){State=PlayerState.Paused;}public int GetPlayPosition()=>Position;
  public Task SetPlayPositionAsync(int target,bool forward){SeekCalls++;LatestTarget=target;LatestAccurate=forward;PendingSeek=new TaskCompletionSource<bool>();if(AutoSeek){Position=target;PendingSeek.TrySetResult(true);}return PendingSeek.Task;}
  public void CompleteSeek(bool success){if(success){Position=LatestTarget;PendingSeek.TrySetResult(true);}else PendingSeek.TrySetException(new InvalidOperationException("Synthetic failure"));}
  public void TriggerCompleted()=>PlaybackCompleted?.Invoke(this,EventArgs.Empty);public void TriggerError(PlayerError error=PlayerError.Unknown)=>ErrorOccurred?.Invoke(this,new PlayerErrorOccurredEventArgs{Error=error});
  public void Stop(){State=PlayerState.Ready;}public void Dispose(){Disposed=true;}
 }
}
