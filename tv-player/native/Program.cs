using Tizen.Applications;
using System.Collections.Generic;
using System;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;
using CacheProof;
using Hasimio.StreamProof;

// Standalone, foreground-only prototype; no network provider, PC or user data.
// A real native Player reads a small generated silent clip through the bounded
// loopback Range bridge. Remote playback controls and strict cache accounting.
sealed partial class StreamPreview : NUIApplication
{
    const string ExpectedCaller="HasimioTV1.Hasimio", ExpectedReceiver="org.hasimio.player";
    const string IntentKey=ProtocolPolicy.IntentKey, NonceKey=ProtocolPolicy.NonceKey, Intent=ProtocolPolicy.Intent;
    bool accepted, suspended, sent, disposeFailed, cleanupFailed, returnFailed, launchRejected;
    string pending;
    readonly Stopwatch lifetime=new Stopwatch();
    void Show(string msg){note=msg;launchRejected=true;Draw();}
    sealed class Field
    {
        public string Value;
        public string Shape = "missing";
        public int Count;
        public bool Read;
        public bool Valid;
        public string Report => Shape + " / items " + Count + " / length " + (Value == null ? 0 : Value.Length) + " / " + (Valid ? "PASS" : "FAIL");
    }
    static Field InspectField(AppControl.ExtraDataCollection data, string key, int occurrences, Func<string,bool> validator)
    {
        var f = new Field();
        if (occurrences != 1) { f.Shape = occurrences == 0 ? "missing" : "duplicated"; return f; }
        try
        {
            if (data.IsCollection(key))
            {
                f.Shape = "array";
                IEnumerable<string> values;
                if (!data.TryGet(key, out values) || values == null) { f.Shape = "array unreadable"; return f; }
                using (var it = values.GetEnumerator())
                {
                    if (!it.MoveNext()) return f;
                    f.Count = 1; f.Value = it.Current;
                    if (it.MoveNext()) { f.Count = 2; f.Shape = "array >=2"; f.Value = null; return f; }
                }
                f.Read = f.Value != null;
            }
            else
            {
                f.Shape = "scalar";
                string value;
                if (!data.TryGet(key, out value) || value == null) { f.Shape = "scalar unreadable"; return f; }
                f.Value = value; f.Count = 1; f.Read = true;
            }
            f.Valid = f.Read && validator(f.Value);
        }
        catch { f.Shape = "getter error"; f.Value = null; f.Valid = false; }
        return f;
    }
    private static void Reject(ReceivedAppControl control)
    {
        try { if (control != null && control.IsReplyRequest) control.ReplyToLaunchRequest(new AppControl(), AppControlReplyResult.Failed); } catch { }
    }
    protected override void OnAppControlReceived(AppControlReceivedEventArgs e)
    {
        base.OnAppControlReceived(e);
        var control = e?.ReceivedAppControl;
        if (control == null) return;
        try
        {
            if (!String.Equals(control.CallerApplicationId, ExpectedCaller, StringComparison.Ordinal))
            { Reject(control); if (!accepted) Show("No accepted request from paired web app.\nCaller identity absent or did not match."); return; }
            if (accepted || phase!=Phase.Home) { Reject(control); return; }
            string mismatch=Application.Current.ApplicationInfo.ApplicationId!=ExpectedReceiver?"receiver":
                control.ApplicationId!=ExpectedReceiver?"explicit target":
                control.Operation!=AppControlOperations.Default?"operation":
                !control.IsReplyRequest?"reply request":
                !String.IsNullOrEmpty(control.Uri)?"URI":
                !String.IsNullOrEmpty(control.Mime)?"MIME":
                !String.IsNullOrEmpty(control.Category)?"category":null;
            if(mismatch!=null){Reject(control);Show("REJECTED field: "+mismatch);return;}
            var data = control.ExtraData;
            var projection = ProtocolPolicy.Project(data.GetKeys());
            if (!projection.IsValid)
            { Reject(control); Show("REJECTED: protocol key envelope.\nCaller and operation PASS.\nBounded key count " + projection.Total + "."); return; }
            var intent = InspectField(data, IntentKey, projection.IntentKeys, value => MediaRequest.Parse(value)!=null);
            var nonceField = InspectField(data, NonceKey, projection.NonceKeys, ProtocolPolicy.IsNonce);
            string report = "Caller and envelope PASS.\nKeys " + projection.Total + " / intent " + projection.IntentKeys + " / nonce " + projection.NonceKeys + " / ignored metadata " + projection.Ignored +
                "\nIntent: " + intent.Report + "\nNonce: " + nonceField.Report;
            if (!intent.Valid || !nonceField.Valid)
            { Reject(control); Show("REJECTED: payload validation.\n" + report); return; }
            // Acknowledge receipt only. Playback success requires the separate return launch.
            var ack=new AppControl();
            ack.ExtraData.Add("hasimio.proof.result",new[]{"accepted-v1"});
            ack.ExtraData.Add(NonceKey,new[]{nonceField.Value});
            try{control.ReplyToLaunchRequest(ack,AppControlReplyResult.Succeeded);}
            catch{Show("Acknowledgement failed");return;}
            media=MediaRequest.Parse(intent.Value);selected=Array.IndexOf(choices,media.Budget);
            accepted=true;
            pending=nonceField.Value;
            lifetime.Restart();
            EnsureTimer();
            
            if(media.ExplicitPlay || media.Local)StartPlayback();
            else {
                phase=Phase.Confirm;
                string detail=media.LookupId!=null?"Torrentio  •  "+media.LookupId+"\nPublic search without a debrid account.\nTrackers and peers can see your IP and content hash.":media.Check?"Torrentio  •  Big Buck Bunny (2008)\n"+(media.Hash==null?"Check provider directly":"Web lookup returned a matching source")+"\nTrackers and peers can see your IP and content hash.":media.Movie==null?"Public peer stream\nTrackers and peers can see your IP and content hash.":"HTTPS video from\n"+media.Movie.Host;
                SplashHide();label.Show();label.Text="HASIMIO PLAYER\n\n"+detail+"\n\nOnly play media you have permission to access.\nOK  Connect and play     •     Back  Cancel";
            }
        }
        catch { if(!accepted) Show("Invalid launch. Back to exit."); }
    }

    void ReturnToWidget(string result)
    {
        var token=pending;
        pending=null;
        if(suspended)return;
        if(!ProtocolPolicy.IsNonce(token) || lifetime.ElapsedMilliseconds>=21600000){returnFailed=true;return;}
        try {
            var request=new AppControl {ApplicationId=ExpectedCaller,Operation=AppControlOperations.Default};
            request.ExtraData.Add("hasimio.proof.result",result);
            request.ExtraData.Add(NonceKey,token);
            sent=true;
            AppControl.SendLaunchRequest(request);
        } catch(Exception) {
            sent=false;returnFailed=true;
            note="Could not return to Hasimio. Press Back to exit.";
        }
    }

    enum Phase { Home,Confirm,Opening,Preparing,Playing,Paused,Seeking,Closing }
    readonly CancellationTokenSource stop=new CancellationTokenSource();
    Task<IChunkSource> opening; MediaRequest media;
    Phase phase=Phase.Home,prior=Phase.Playing;
    int[] choices={16,30,48};int selected=1;int position,duration,target;
    TextLabel label;Tizen.NUI.Timer timer;
    Tizen.Multimedia.Player player;LoopbackRangeBridge bridge;Task prepare,seek,closing;
    DiagnosticJournal journal;
    volatile bool failed,completed;


    int pausedAt,firstClock;
    bool clockAdvanced,failureDuringSeek;
    long lastAdvanceAt=-1;
    readonly ControlVisibility controlVisibility=new ControlVisibility();
    readonly RemoteTransport transport=new RemoteTransport();
    bool pauseObserved,backWhilePaused;
    readonly Stopwatch pauseTime=new Stopwatch();
    readonly Stopwatch closeDeadline=new Stopwatch();
    string note="Open a video from Hasimio.",closeReason="",failureCode="source";
    readonly Stopwatch deadline=new Stopwatch();long lastEvictThrough;bool progressJournaled;
    static void Main(string[] args){new StreamPreview().Run(args);}
    int BudgetBytes { get {return choices[selected]*1000000;} }
    protected override void OnCreate()
    {
        base.OnCreate();Window.Instance.KeyEvent+=OnRemote;
        // Exact full-layer label initialization proven visibly on this model
        // in the legacy 5.5 Range/seek diagnostic. No untested Window.Size,
        // fixed-size layout, multiple labels or timer until the remote acts.
        label=new TextLabel(note);
        label.HorizontalAlignment=HorizontalAlignment.Center;label.VerticalAlignment=VerticalAlignment.Center;label.PointSize=19.0f;label.MultiLine=true;label.TextColor=Color.White;label.BackgroundColor=Color.Black;label.HeightResizePolicy=ResizePolicyType.FillToParent;label.WidthResizePolicy=ResizePolicyType.FillToParent;Window.Instance.GetDefaultLayer().Add(label);
        try{journal=new DiagnosticJournal(Tizen.Applications.Application.Current.DirectoryInfo.Data);}catch{}
        try{Draw();}catch(Exception){label.Text="Could not open Hasimio Player. Press Back to exit.";}
    }
    // A small native scene avoids blocking the decoder on remote images, web assets or fonts.
    View splash, track, gleam; TextLabel stageText;
    readonly Color ink=new Color(.035f,.032f,.037f,1f), accent=new Color(.87f,.11f,.22f,1f);
    View Tile(View parent,int x,int y,int w,int h,Color color){
        var v=new View { ParentOrigin=ParentOrigin.TopLeft,PivotPoint=PivotPoint.TopLeft,PositionUsesPivotPoint=true,
            Size2D=new Size2D(w,h),Position2D=new Position2D(x,y),BackgroundColor=color };
        parent.Add(v);return v;
    }
    TextLabel Line(View parent,string text,int x,int y,int w,int h,float size,Color color){
        var t=new TextLabel(text){ParentOrigin=ParentOrigin.TopLeft,PivotPoint=PivotPoint.TopLeft,PositionUsesPivotPoint=true,
            Size2D=new Size2D(w,h), Position2D=new Position2D(x,y), PixelSize=size, TextColor=color,
            HorizontalAlignment=HorizontalAlignment.Begin,VerticalAlignment=VerticalAlignment.Center};
        parent.Add(t);return t;
    }
    View controlPanel,controlRail,controlFill;
    bool controlsFailed;
    TextLabel controlMode,controlClock,controlKeys,controlNote;
    void HideControls(){if(controlPanel!=null)controlPanel.Hide();}
    // Safe-area bottom overlay, not a second full-screen layer. The compact
    // fixed 1000px card fits the proven Samsung TV 1280/1920 logical canvas.
    void ShowControls()
    {
        if(controlPanel==null){
            controlPanel=new View{ParentOrigin=ParentOrigin.BottomCenter,PivotPoint=PivotPoint.BottomCenter,
                PositionUsesPivotPoint=true,Size2D=new Size2D(1000,148),Position2D=new Position2D(0,-28),
                BackgroundColor=new Color(.035f,.032f,.037f,.92f)};
            Window.Instance.GetDefaultLayer().Add(controlPanel);
            Tile(controlPanel,24,18,5,21,accent);
            controlMode=Line(controlPanel,"HASIMIO",40,6,580,44,23,Color.White);
            controlClock=Line(controlPanel,"",620,6,356,44,23,Color.White);
            controlClock.HorizontalAlignment=HorizontalAlignment.End;
            controlRail=Tile(controlPanel,24,55,952,5,new Color(.25f,.22f,.24f,1f));
            controlFill=Tile(controlRail,0,0,1,5,accent);
            controlKeys=Line(controlPanel,"",24,72,952,34,22,Color.White);
            controlNote=Line(controlPanel,"",24,109,952,28,18,new Color(.72f,.70f,.72f,1f));
        }
        var mode=phase==Phase.Paused?"PAUSED":phase==Phase.Seeking?"SEEKING":"PLAYING";
        var modeText="HASIMIO   /   "+mode;
        if(controlMode.Text!=modeText)controlMode.Text=modeText;
        var clock=Time(position)+" / "+(duration>0?Time(duration):"--:--");
        if(controlClock.Text!=clock)controlClock.Text=clock;
        if(duration>0 && position>0){
            int w=Math.Max(1,Math.Min(952,(int)((long)position*952/duration)));
            controlFill.Size2D=new Size2D(w,5);controlFill.Show();
        }else controlFill.Hide();
        string keys=phase==Phase.Seeking?"Seeking   |   Back  Exit":
            (phase==Phase.Paused?"OK  Resume":"OK  Pause")+"   |   Left / Right  "+(media.Local?"3s":"10s")+"   |   Down  Subtitles   |   Back  Exit";
        if(controlKeys.Text!=keys)controlKeys.Text=keys;
        string detail=phase==Phase.Seeking || (note!="Playing"&&note!="Paused")?note:
            "Subtitles: "+CurrentSubtitleLabel()+"     |     Down again to choose     |     Up to hide";
        if(controlNote.Text!=detail)controlNote.Text=detail;
        label.Hide();controlPanel.Show();
    }
    void ShowFallbackControls()
    {
        // The root label has already been created and verified on this TV.
        // On retail NUI a custom card property may fail. Keep controls usable
        // using that same label, without covering the video with a black pane.
        HideControls();
        label.BackgroundColor=Color.Transparent;label.VerticalAlignment=VerticalAlignment.Bottom;
        string mode=phase==Phase.Paused?"Paused":phase==Phase.Seeking?"Seeking":"Playing";
        string text=mode+"   "+Time(position)+" / "+(duration>0?Time(duration):"--:--")+"\n"+
            (phase==Phase.Seeking?"Seeking   |   Back  Exit":
            (phase==Phase.Paused?"OK  Resume":"OK  Pause")+"   |   Left / Right  "+(media.Local?"3s":"10s")+"   |   Back  Exit")+"\n"+
            (phase==Phase.Seeking || (note!="Playing"&&note!="Paused")?note+"\n": "")+
            (phase==Phase.Seeking?"":"Down: Subtitles ("+CurrentSubtitleLabel()+")   |   Up: Hide controls")+"\n";
        if(label.Text!=text)label.Text=text;label.Show();
    }
    void SplashHide(){if(splash!=null)splash.Hide();}
    void Loading(string status){
        HideControls();
        if(splash==null){
            splash=new View{WidthResizePolicy=ResizePolicyType.FillToParent,HeightResizePolicy=ResizePolicyType.FillToParent,BackgroundColor=ink};
            Window.Instance.GetDefaultLayer().Add(splash);
            var card=new View{ParentOrigin=ParentOrigin.Center,PivotPoint=PivotPoint.Center,PositionUsesPivotPoint=true,Size2D=new Size2D(560,230)};
            splash.Add(card);
            Tile(card,0,9,5,21,accent);
            Line(card,"H A S I M I O",18,0,440,40,22,Color.White);
            stageText=Line(card,status,0,60,555,65, 40,Color.White);
            track=Tile(card,0,155,520,4,new Color(.22f,.19f,.21f,1f));
            gleam=Tile(track,0,0,94,4,accent);
            Line(card,"Back to cancel",0,180,520,35,19,new Color(.69f,.67f,.69f,1f));
        }
        if(stageText.Text!=status)stageText.Text=status;
        // Indeterminate movement, not an invented percentage. Only tick during startup.
        var wave=(Math.Sin(lifetime.ElapsedMilliseconds*.0027-Math.PI/2)+1)*.5;
        gleam.PositionX=(float)(wave*426);label.Hide();splash.Show();
    }
    void EnsureTimer()
    {
        if(timer!=null)return;timer=new Tizen.NUI.Timer(200);timer.Tick+=(s,e)=>Tick();timer.Start();
    }
    void OnRemote(object sender,Window.KeyEventArgs e)
    {
        string k=e.Key.KeyPressedName;
        bool back=k=="XF86Back"||k=="Escape"||k=="Back";
        bool ok=k=="Return"||k=="Enter"||k=="KP_Enter"||k=="XF86OK"||k=="OK"||k=="Select"||e.Key.KeyCode==13;
        bool left=k=="Left"||k=="XF86Left"||k=="KP_Left",right=k=="Right"||k=="XF86Right"||k=="KP_Right";
        bool down=k=="Down"||k=="XF86Down"||k=="KP_Down"||e.Key.KeyCode==40;
        bool up=k=="Up"||k=="XF86Up"||k=="KP_Up"||e.Key.KeyCode==38;
        string action=ok?"ok":left?"left":right?"right":down?"down":up?"up":back?"back":null;
        if(e.Key.State!=Key.StateType.Down){if(action!=null)transport.Release(action);return;}
        long now=lifetime.ElapsedMilliseconds;
        if(action!=null && !transport.Press(action,now))return;
        if(subtitleMenuOpen){HandleSubtitleKeys(back,ok,up,down,left,right);Draw();return;}
        if(back){
            if(phase==Phase.Closing){
                // If a non-cooperative platform/upstream operation has not drained,
                // the viewer can still leave. Never send a false clean result.
                if(PlaybackNavigation.MayExitClosing(closeDeadline.ElapsedMilliseconds)){pending=null;Exit();}
                return;
            }
            backWhilePaused=phase==Phase.Paused && pauseObserved;
            if(phase==Phase.Home){Exit();return;}
            BeginClose("Stopped with Back");return;
        }
        if(phase==Phase.Confirm && ok && now>800){StartPlayback();return;}
        if(phase==Phase.Playing||phase==Phase.Paused||phase==Phase.Seeking)
        {
            if(down){bool shown=controlVisibility.Visible(now,phase==Phase.Paused,phase==Phase.Seeking);controlVisibility.Reveal(now);
                if(shown&&CanChangeSubtitle)OpenSubtitleMenu();Draw();return;}
            if(up){controlVisibility.Hide();Draw();return;}
            if(!clockAdvanced)return; // A held Play key must not immediately pause the first frame.
            if(ok||left||right)controlVisibility.Reveal(now);
            if(phase==Phase.Seeking){Draw();return;} // One SDK seek in flight.
            if(seek!=null&&!seek.IsCompleted){note="Previous seek finishing";Draw();return;}
            if(ok){try{if(phase==Phase.Playing){Checkpoint("Pause requested");player.Pause();pausedAt=player.GetPlayPosition();pauseObserved=false;pauseTime.Restart();phase=Phase.Paused;note="Paused";}else{Checkpoint("Resume requested");player.Start();phase=Phase.Playing;note="Playing";}}catch(Exception ex){if(!PlayerUsable())BeginClose("Playback control failed: "+ex.GetType().Name);else note="Playback control unavailable";}Draw();return;}
            if(left||right){if(phase==Phase.Paused){note="Resume before seeking";Draw();return;}SeekBy((right?1:-1)*(media.Local?3000:10000));}
        }
    }
    void StartPlayback()
    {
        if(phase!=Phase.Home && phase!=Phase.Confirm)return;EnsureTimer();failed=completed=false;position=duration=0;lastEvictThrough=0;progressJournaled=false;clockAdvanced=false;failureDuringSeek=false;cleanupFailed=returnFailed=launchRejected=false;firstClock=0;lastAdvanceAt=-1;closeReason="";failureCode="source";controlVisibility.Hide();ResetSubtitles();
        try{
            string file=System.IO.Path.Combine(Tizen.Applications.Application.Current.DirectoryInfo.Resource,"engine-preview.mp4");
            phase=Phase.Opening;
            note="Opening media source…";
            opening=Task.Run(()=>media.Open(file,stop.Token));
            Draw();
        }catch(Exception ex){BeginClose("Source failed: "+ex.GetType().Name,"source");}
    }
    void PrepareSource()
    {
        bool obtained=false;
        try{
            var source=opening.GetAwaiter().GetResult();obtained=true;
            var peer=source as PeerSource;
            bridge=new LoopbackRangeBridge(source,peer?.Mime??"video/mp4",BudgetBytes-(peer?.Reservation??0));

            phase=Phase.Preparing;note="Opening native player…";Checkpoint("Opening loopback media session");Draw();
            Window.Instance.BackgroundColor=Color.Transparent;label.Show();
            player=new Tizen.Multimedia.Player();player.Display=new Tizen.Multimedia.Display(Window.Instance);
            player.SetSource(new Tizen.Multimedia.MediaUriSource(bridge.Uri.AbsoluteUri));try{player.DisplaySettings.Mode=Tizen.Multimedia.PlayerDisplayMode.LetterBox;}catch{}
            try{player.BufferingTime=new Tizen.Multimedia.PlayerBufferingTime(1500,3000);}catch{}
            player.PlaybackCompleted+=(s,e)=>completed=true;
            player.ErrorOccurred+=(s,e)=>{if(subtitleWasSelected&&e.Error==Tizen.Multimedia.PlayerError.SubtitleNotSupported)subtitleFaulted=true;else failed=true;};
            Checkpoint("Preparing native decoder");prepare=player.PrepareAsync();deadline.Restart();
        }catch(Exception ex){BeginClose("Open failed: "+ex.GetType().Name,obtained?(bridge==null?"source":"decoder"):null);}
    }
    bool PlayerUsable()
    {
        try{return player!=null && !failed && (player.State==Tizen.Multimedia.PlayerState.Playing || player.State==Tizen.Multimedia.PlayerState.Paused);}
        catch{return false;}
    }
    void SeekBy(int delta)
    {
        controlVisibility.Reveal(lifetime.ElapsedMilliseconds);
        if(duration<1000||player==null){note="Seeking is not available";Draw();return;}
        if(seek!=null&&!seek.IsCompleted){note="Previous seek finishing";Draw();return;}
        target=PlaybackNavigation.Target(position,duration,delta);
        if(Math.Abs(position-target)<400){note="At the seek limit";Draw();return;}
        try{
            prior=phase;phase=Phase.Seeking;SuspendCaption();lastEvictThrough=0;note="Seeking to "+Time(target);
            Checkpoint("Seek requested");seek=player.SetPlayPositionAsync(target,false);deadline.Restart();Draw();
        }catch(Exception ex){
            if(!PlayerUsable()){BeginClose("Seek failed: "+ex.GetType().Name);}
            else{phase=prior;note="Seek unavailable - continuing";if(!clockAdvanced){firstClock=position;deadline.Restart();}ResumeCaption();Draw();}
        }
    }
    void SettleSeek()
    {
        if(seek==null){BeginClose("Seek interrupted");return;}
        bool faulted=seek.IsFaulted||seek.IsCanceled;
        if(seek.IsFaulted)GC.KeepAlive(seek.Exception);
        bool advancing=lastAdvanceAt>=0 && lifetime.ElapsedMilliseconds-lastAdvanceAt<3500;
        var result=PlaybackNavigation.EvaluateSeek(seek.IsCompleted,faulted,position,target,
            deadline.ElapsedMilliseconds,PlayerUsable(),advancing);
        if(result==SeekResult.Pending)return;
        if(result==SeekResult.Slow){note="Waiting for video at "+Time(target);return;}
        if(result==SeekResult.Interrupted){BeginClose("Seek interrupted");return;}
        phase=prior;controlVisibility.Reveal(lifetime.ElapsedMilliseconds);
        note=result==SeekResult.Reached?"Seeked to "+Time(position):"Seek not confirmed - continuing";
        if(!clockAdvanced){firstClock=position;deadline.Restart();}
        // A delayed SDK completion may still arrive; keep the task and refuse
        // new seeks/transport commands until it completes. Never overlap it.
        if(seek.IsCompleted)seek=null;
        Checkpoint(note);
    }
    bool Tick()
    {
        try{
            if(phase==Phase.Opening && opening.IsCompleted)PrepareSource();
            if(phase==Phase.Preparing){if(failed||prepare.IsFaulted||prepare.IsCanceled){if(prepare.IsFaulted)GC.KeepAlive(prepare.Exception);BeginClose("Native decoder failed to prepare");}else if(prepare.IsCompleted){duration=player.StreamInfo.GetDuration();Checkpoint("Native Start requested");player.Start();phase=Phase.Playing;note="Playing";deadline.Restart();
                if(media.Resume>0 && media.Resume*1000<duration-2000)SeekBy(media.Resume*1000);
            }else if(deadline.ElapsedMilliseconds>45000){BeginClose("Prepare timeout");}}
            if(phase==Phase.Playing||phase==Phase.Paused||phase==Phase.Seeking){
                try{int old=position;position=player.GetPlayPosition();
                    if(phase!=Phase.Paused && position>old && position-old<=1500)lastAdvanceAt=lifetime.ElapsedMilliseconds;
                }catch{}
                if(failed)BeginClose("Native player reported an error");else if(completed)BeginClose("Native playback completed");
                else if(subtitleFaulted){subtitleFaulted=false;
                    if(subtitleSelected>=0){InvalidateCaption();subtitleSelected=-1;subtitleSuspended=false;note="Subtitles not supported by this player";controlVisibility.Reveal(lifetime.ElapsedMilliseconds);}
                    if(!PlayerUsable())BeginClose("Native player reported an error");}
            }
            if(phase==Phase.Paused && pauseTime.ElapsedMilliseconds>=1000 && player.State==Tizen.Multimedia.PlayerState.Paused){
                pauseObserved=Math.Abs(player.GetPlayPosition()-pausedAt)<=100;
            }
            if(phase==Phase.Seeking)SettleSeek();
            else if(seek!=null&&seek.IsCompleted){if(seek.IsFaulted)GC.KeepAlive(seek.Exception);seek=null;}
            if(subtitleMenuOpen)PollExternalSubtitles();
            if(subtitleSuspended)ResumeCaption();
            if(phase==Phase.Playing&&!clockAdvanced){
                if(position-firstClock>=300){clockAdvanced=true;controlVisibility.Reveal(lifetime.ElapsedMilliseconds);}
                else if(deadline.ElapsedMilliseconds>=45000){BeginClose("No playback progress after decoder start");}
            }
            if(phase==Phase.Playing&&bridge!=null){long safe=media.Local?FixtureConsumption.AtPlaybackPosition(position):0;if(safe>lastEvictThrough){bridge.MarkConsumedThrough(safe);lastEvictThrough=safe;}if(!progressJournaled&&clockAdvanced&&position>=700){progressJournaled=true;Checkpoint("Native position advanced through bounded bridge");}}
            if(phase==Phase.Closing&&closing!=null&&closing.IsCompleted){FinishClose();if(suspended){Exit();return false;}}
            if(phase!=Phase.Home && phase!=Phase.Closing && lifetime.ElapsedMilliseconds>21590000)BeginClose("Session timeout");
        }catch(Exception ex){if(phase!=Phase.Home&&phase!=Phase.Closing)BeginClose("Session error: "+ex.GetType().Name);else note="Preview state error: "+ex.GetType().Name;}
        if((phase==Phase.Confirm && lifetime.ElapsedMilliseconds>60000) || (phase==Phase.Opening && lifetime.ElapsedMilliseconds>120000))BeginClose("Source timeout");
        Draw();return true;
    }
    void Checkpoint(string text){var s=bridge?.Snapshot();string summary=s==null?"":("\nNative position "+position+"ms; Requests "+s.Requests+", 206 "+s.PartialResponses+", payload bytes "+s.BodyBytesWritten+"\nApp-owned charged "+s.ChargedOwned+" / "+s.BudgetBytes+"; peak "+s.ChargedPeak+"; evictions "+s.Cache.Evictions);journal?.Write(text+summary);}
    void BeginClose(string reason,string failure=null)
    {
        if(phase==Phase.Closing)return;
        ResetSubtitles();
        failureDuringSeek=phase==Phase.Seeking && reason!="Session timeout";
        failureCode=failure??(phase==Phase.Opening?PlaybackFailure.Opening(media?.Step):
            phase==Phase.Preparing || phase==Phase.Playing || phase==Phase.Paused || phase==Phase.Seeking?"decoder":"source");
        if(reason=="Session timeout" || (reason=="Source timeout" && failureCode=="source"))failureCode="timeout";
        closeReason=reason;phase=Phase.Closing;closeDeadline.Restart();note="Closing stream and clearing app-owned cache…";Checkpoint(reason);Draw();
        // Stop new Range reads and release all source/cache ownership irrespective
        // of a decoder Stop/Dispose error; close is asynchronous and observable.
        closing=Task.Run(()=>CloseSource());
        if(player!=null){try{if(player.State==Tizen.Multimedia.PlayerState.Playing||player.State==Tizen.Multimedia.PlayerState.Paused)player.Stop();}catch{}try{player.Dispose();}catch{disposeFailed=true;}player=null;}
        Window.Instance.BackgroundColor=Color.Black;label.Show();
    }
    async Task CloseSource()
    {
        stop.Cancel();
        try {if(bridge!=null)await bridge.CloseAsync().ConfigureAwait(false);}
        finally {
            if(opening!=null){
                IChunkSource source=null;
                try{source=await opening.ConfigureAwait(false);}catch{ /* failed probe owns no client */ }
                if(source is PeerSource peer)await peer.CloseAsync().ConfigureAwait(false);else (source as IDisposable)?.Dispose();
            }
        }
    }
    void FinishClose()
    {
        closeDeadline.Stop();var s=bridge?.Snapshot();bool drained=closing.Status==TaskStatus.RanToCompletion&&(s==null||s.ChargedOwned==0&&s.ActiveClients==0);
        string last=s==null?"No cache was opened.":"Requests "+s.Requests+"; 206 "+s.PartialResponses+"; bytes "+s.BodyBytesWritten+"\nPeak app-owned "+s.ChargedPeak+" / "+s.BudgetBytes+"; current "+s.ChargedOwned+"; active clients "+s.ActiveClients;
        note=closeReason+". Cache released: "+(drained?"PASS":"NOT VERIFIED");journal?.Write(note+"\n"+last);bridge=null;closing=null;prepare=null;seek=null;phase=Phase.Home;label.Show();
        if(!drained || disposeFailed){pending=null;cleanupFailed=true;note="Could not safely finish playback. Press Back to exit.";return;}
        bool played=s!=null && s.BodyBytesWritten>0 && s.ChargedPeak<=s.BudgetBytes && position>=700 && !failed;
        if(media.Check){
            string stage=media.Step;
            if(s!=null && s.BodyBytesWritten>0)stage="decoder";
            if(played && progressJournaled && position>=3000)stage="playing-"+(position/1000);
            else if(closeReason=="Stopped with Back" && s==null)stage="cancel";
            ReturnToWidget("test-"+stage);return;
        }
        if(media.Hash!=null && played && position>=1000 && duration>=position && duration<=21600000 &&
           (closeReason=="Stopped with Back" || (closeReason=="Native playback completed" && duration-position<=3000))){
            ReturnToWidget((closeReason=="Stopped with Back"?"stopped:":"ended:")+(position/1000)+":"+(duration/1000));return;
        }
        ReturnToWidget(closeReason=="Stopped with Back"?(backWhilePaused?"paused-stop-clean":"cancelled-clean"):
            closeReason=="Native playback completed" && played?"completed-clean":PlaybackFailure.Result(media.DetailedStatus,failureCode,clockAdvanced,failureDuringSeek,media.PostStartStatus));
    }
    static string Time(int ms){
        int sec=Math.Max(0,ms)/1000;
        return sec>=3600?(sec/3600)+":"+((sec/60)%60).ToString("00")+":"+(sec%60).ToString("00"):(sec/60)+":"+(sec%60).ToString("00");
    }
    void Draw()
    {
        if(label==null || phase==Phase.Confirm)return;
        if(phase!=Phase.Playing&&phase!=Phase.Paused&&phase!=Phase.Seeking){HideSubtitleMenu();HideCaption();}
        if(phase==Phase.Opening || phase==Phase.Preparing || ((phase==Phase.Playing||phase==Phase.Seeking)&&!clockAdvanced)){
            string stage=phase==Phase.Preparing || phase==Phase.Playing || phase==Phase.Seeking?"Starting playback":
                media.Step=="buffer"||media.Step=="pieces"?"Buffering video":media.Attempt>1?"Trying another source":"Preparing your video";
            Loading(stage);return;
        }
        SplashHide();
        if(phase==Phase.Playing||phase==Phase.Paused||phase==Phase.Seeking){
            label.Hide();
            if(subtitleMenuOpen){captions.At(position);DrawSubtitleMenu();if(subtitleMenuOpen)return;}
            bool controlsShown=controlVisibility.Visible(lifetime.ElapsedMilliseconds,phase==Phase.Paused,phase==Phase.Seeking);
            if(controlsShown){
                if(!controlsFailed){
                    try{ShowControls();}catch{controlsFailed=true;HideControls();}
                }
                if(controlsFailed)try{ShowFallbackControls();}catch{label.Hide();}
            }else HideControls();
            DrawCaption(controlsShown);
            return;
        }
        HideControls();
        string text=phase==Phase.Closing?(PlaybackNavigation.MayExitClosing(closeDeadline.ElapsedMilliseconds)?"Still closing playback. Press Back to exit.":"Returning to Hasimio"):
            accepted?"Returning to Hasimio":"Open a video from Hasimio";
        if(phase==Phase.Home){
            if(cleanupFailed||disposeFailed)text="Could not safely finish playback. Press Back to exit.";
            else if(returnFailed)text="Could not return to Hasimio. Press Back to exit.";
            else if(launchRejected&&!accepted)text="Could not open the video request. Press Back to exit.";
        }
        label.BackgroundColor=Color.Black;label.VerticalAlignment=VerticalAlignment.Center;
        if(label.Text!=text)label.Text=text;label.Show();
    }
    protected override void OnPause()
    {
        suspended=true;
        pending=null;
        if(phase!=Phase.Home && phase!=Phase.Closing)BeginClose("Suspended");
        base.OnPause();
        if(sent || phase==Phase.Home)Exit();
    }
    protected override void OnTerminate()
    {
        timer?.Stop();
        ResetSubtitles();
        try{player?.Dispose();}catch{}
        if(closing==null && phase!=Phase.Home)closing=Task.Run(()=>CloseSource());
        base.OnTerminate();
    }
}
