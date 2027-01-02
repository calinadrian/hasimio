using System;
using System.Collections.Generic;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;
using Tizen.Multimedia;
using Hasimio.StreamProof;

sealed partial class StreamPreview
{
    const int SubtitleRows=5, SubtitleTrackLimit=128;
    readonly CaptionInbox captions=new CaptionInbox();
    readonly Dictionary<int,string> subtitleNames=new Dictionary<int,string>();
    EventHandler<SubtitleUpdatedEventArgs> captionHandler;
    Player captionOwner;
    bool subtitleMenuOpen, subtitleSceneFailed, captionSceneFailed, subtitleReadFailed;
    bool subtitleSuspended;
    volatile bool subtitleFaulted, subtitleWasSelected;
    int subtitleCount, subtitleSelected=-1, subtitleCursor=-1, subtitleStart=-1;
    View subtitleMenu, captionPanel;
    TextLabel subtitleTitle,subtitleSummary,subtitleFooter,captionText;
    View[] subtitleRows;
    TextLabel[] subtitleLabels;

    bool CanChangeSubtitle => clockAdvanced && (phase==Phase.Playing||phase==Phase.Paused)
        && (seek==null||seek.IsCompleted) && PlayerUsable();
    void InvalidateCaption()
    {
        captions.Reset();
        var owner=captionOwner;var handler=captionHandler;
        captionOwner=null;captionHandler=null;
        if(owner!=null&&handler!=null)try{owner.SubtitleUpdated-=handler;}catch{}
        HideCaption();
    }
    void ResetSubtitles()
    {
        InvalidateCaption();ResetExternalSubtitles();subtitleSelected=-1;subtitleSuspended=false;
        subtitleCount=0;subtitleNames.Clear();subtitleReadFailed=false;subtitleWasSelected=subtitleFaulted=false;
        subtitleMenuOpen=false;HideSubtitleMenu();
    }
    void AttachCaption()
    {
        if(subtitleSelected<0 || !CanChangeSubtitle || captionHandler!=null)return;
        long generation=captions.Reset();Player owner=player;
        EventHandler<SubtitleUpdatedEventArgs> handler=(s,e)=>captions.Offer(generation,e.Text,e.Duration);
        try{owner.SubtitleUpdated+=handler;captionOwner=owner;captionHandler=handler;}
        catch{captions.Reset();subtitleSelected=-1;note="Subtitles unavailable on this TV";}
    }
    void SuspendCaption()
    {
        subtitleSuspended=subtitleSelected>=0;
        InvalidateCaption();
    }
    void ResumeCaption()
    {
        if(subtitleSuspended && CanChangeSubtitle){
            subtitleSuspended=false;AttachCaption();
        }
    }
    void HideSubtitleMenu(){try{if(subtitleMenu!=null)subtitleMenu.Hide();}catch{}}
    void HideCaption(){try{if(captionPanel!=null)captionPanel.Hide();}catch{}}
    void OpenSubtitleMenu()
    {
        if(!CanChangeSubtitle){note="Subtitles available when playback is ready";return;}
        if(subtitleSceneFailed){note="Subtitle menu unavailable on this TV";return;}
        subtitleCount=0;subtitleReadFailed=false;
        try{subtitleCount=Math.Max(0,Math.Min(SubtitleTrackLimit,player.SubtitleTrackInfo.GetCount()));subtitleNames.Clear();}
        catch{subtitleReadFailed=true;}
        // Missing metadata is not evidence that an active track vanished.
        // Preserve the existing callback and choice until the user explicitly
        // turns subtitles off or a successful count disproves the selection.
        if(!subtitleReadFailed && subtitleSelected>=subtitleCount){InvalidateCaption();subtitleSelected=-1;}
        externalPage=ExternalPage.Main;
        subtitleCursor=subtitleReadFailed&&subtitleSelected>=0?-1:ActiveMainRow;
        subtitleStart=Math.Max(-1,subtitleCursor-SubtitleRows+1);
        subtitleMenuOpen=true;HideControls();HideCaption();
    }
    string SubtitleName(int track)
    {
        if(track<0)return "Off";
        if(subtitleNames.TryGetValue(track,out string cached))return cached;
        string code=null;
        try{code=player.SubtitleTrackInfo.GetLanguageCode(track);}catch{}
        return subtitleNames[track]=SubtitleLanguages.Label(code,track);
    }
    void CloseSubtitleMenu()
    {
        if(externalPage!=ExternalPage.Main){CancelSubtitleRequest();externalPage=ExternalPage.Main;}
        subtitleMenuOpen=false;HideSubtitleMenu();
        controlVisibility.Reveal(lifetime.ElapsedMilliseconds);
    }
    void ChooseSubtitle()
    {
        if(ExternalAvailable&&subtitleCursor==SearchRow){BeginExternalSearch();return;}
        if(ExternalRow(subtitleCursor)){
            if(!CanChangeSubtitle||captionSceneFailed){note="Subtitles unavailable right now";CloseSubtitleMenu();return;}
            InvalidateCaption();subtitleSuspended=false;subtitleSelected=ExternalSelection;note="Subtitles: "+CurrentSubtitleLabel();CloseSubtitleMenu();return;
        }
        if(subtitleCursor<0){
            InvalidateCaption();subtitleSelected=-1;subtitleSuspended=false;
            note="Subtitles off";CloseSubtitleMenu();return;
        }
        if(!CanChangeSubtitle || captionSceneFailed || subtitleCursor>=subtitleCount){
            note="Subtitles unavailable right now";CloseSubtitleMenu();return;
        }
        int requested=subtitleCursor;
        if(requested==subtitleSelected){CloseSubtitleMenu();return;}
        bool restoreExternal=subtitleSelected==ExternalSelection&&externalTrack!=null&&!captionSceneFailed;
        InvalidateCaption();subtitleSelected=-1;subtitleSuspended=false;
        try{
            var info=player.SubtitleTrackInfo;
            if(requested>=info.GetCount())throw new InvalidOperationException();
            subtitleWasSelected=true;
            info.Selected=requested;
            if(info.Selected!=requested)throw new InvalidOperationException();
            subtitleSelected=requested;
            AttachCaption();
            if(subtitleSelected>=0)note="Subtitles: "+SubtitleName(requested);
            else if(restoreExternal){subtitleSelected=ExternalSelection;note="Embedded track unavailable; restored downloaded subtitles";}
        }catch{InvalidateCaption();subtitleSelected=restoreExternal?ExternalSelection:-1;note=restoreExternal?"Embedded track unavailable; restored downloaded subtitles":"Couldn't select this subtitle track";}
        CloseSubtitleMenu();
    }
    bool HandleSubtitleKeys(bool back,bool ok,bool up,bool down,bool left,bool right)
    {
        if(!subtitleMenuOpen)return false;
        if(HandleExternalKeys(back,ok,up,down,left))return true;
        if(back||left){CloseSubtitleMenu();return true;}
        if(up||down){
            subtitleCursor=Math.Max(-1,Math.Min(MainLast,subtitleCursor+(down?1:-1)));
            if(subtitleCursor<subtitleStart)subtitleStart=subtitleCursor;
            if(subtitleCursor>=subtitleStart+SubtitleRows)subtitleStart=subtitleCursor-SubtitleRows+1;
            return true;
        }
        if(ok){ChooseSubtitle();return true;}
        return true; // Transport keys never seek or pause behind the menu.
    }
    void DrawSubtitleMenu()
    {
        try{
            HideControls();HideCaption();label.Hide();
            if(subtitleMenu==null){
                subtitleMenu=new View{ParentOrigin=ParentOrigin.Center,PivotPoint=PivotPoint.Center,
                    PositionUsesPivotPoint=true,Size2D=new Size2D(640,414),BackgroundColor=ink};
                Window.Instance.GetDefaultLayer().Add(subtitleMenu);
                Tile(subtitleMenu,20,20,5,26,accent);
                subtitleTitle=Line(subtitleMenu,"Subtitles",37,9,570,48,31,Color.White);
                subtitleSummary=Line(subtitleMenu,"",24,57,592,36,19,new Color(.72f,.70f,.72f,1f));
                subtitleRows=new View[SubtitleRows];subtitleLabels=new TextLabel[SubtitleRows];
                for(int i=0;i<SubtitleRows;i++){
                    subtitleRows[i]=Tile(subtitleMenu,20,100+i*50,600,46,new Color(.12f,.10f,.12f,1f));
                    subtitleLabels[i]=Line(subtitleRows[i],"",14,0,572,46,24,Color.White);subtitleLabels[i].EnableMarkup=false;
                }
                subtitleFooter=Line(subtitleMenu,"",24,364,592,35,19,new Color(.75f,.73f,.75f,1f));
            }
            if(externalPage!=ExternalPage.Main){DrawExternalSubtitleMenu();return;}
            subtitleTitle.Text="Subtitles";
            string summary=subtitleReadFailed?"Subtitle tracks unavailable on this TV":
                subtitleCount==0?"No supported subtitle tracks in this video":(subtitleCount==SubtitleTrackLimit?"Showing first "+SubtitleTrackLimit:subtitleCount.ToString())+" subtitle "+(subtitleCount==1?"track":"tracks");
            if(ExternalAvailable)summary=(subtitleReadFailed?"Embedded tracks unavailable":subtitleCount==0?"No embedded tracks":subtitleCount+" embedded tracks")+" · Search shares IMDb ID";
            if(subtitleSummary.Text!=summary)subtitleSummary.Text=summary;
            for(int i=0;i<SubtitleRows;i++){
                int track=subtitleStart+i;
                if(track>MainLast){subtitleRows[i].Hide();continue;}
                string item=ExternalAvailable&&track==SearchRow?"Search OpenSubtitles":ExternalRow(track)?SubtitleLanguages.Display(externalVersion.Language)+" (downloaded)":SubtitleName(track);
                string text=(track==ActiveMainRow?"✓   ":"     ")+item;
                if(subtitleLabels[i].Text!=text)subtitleLabels[i].Text=text;
                subtitleRows[i].BackgroundColor=track==subtitleCursor?new Color(.72f,.071f,.17f,1f):new Color(.12f,.10f,.12f,1f);
                subtitleRows[i].Show();
            }
            string footer="Up / Down  Move     |     OK  Select     |     Back  Close";
            if(subtitleFooter.Text!=footer)subtitleFooter.Text=footer;
            subtitleMenu.Show();
        }catch{
            subtitleSceneFailed=true;CloseSubtitleMenu();note="Subtitle menu unavailable on this TV";
        }
    }
    void DrawCaption(bool withControls)
    {
        if(captionSceneFailed||subtitleSelected==-1||phase==Phase.Seeking||seek!=null&&!seek.IsCompleted){HideCaption();return;}
        string text=subtitleSelected==ExternalSelection?externalTrack?.At(position):captions.At(position);
        if(String.IsNullOrEmpty(text)){HideCaption();return;}
        try{
            if(captionPanel==null){
                captionPanel=new View{ParentOrigin=ParentOrigin.BottomCenter,PivotPoint=PivotPoint.BottomCenter,
                    PositionUsesPivotPoint=true,Size2D=new Size2D(1000,114),Position2D=new Position2D(0,-42),
                    BackgroundColor=new Color(.025f,.025f,.025f,.86f)};
                Window.Instance.GetDefaultLayer().Add(captionPanel);
                captionText=Line(captionPanel,"",20,0,960,114,29,Color.White);
                captionText.HorizontalAlignment=HorizontalAlignment.Center;captionText.MultiLine=true;captionText.EnableMarkup=false;
            }
            captionPanel.Position2D=new Position2D(0,withControls?-188:-42);
            if(captionText.Text!=text)captionText.Text=text;
            captionPanel.Show();
        }catch{captionSceneFailed=true;HideCaption();InvalidateCaption();subtitleSelected=-1;note="Subtitles unavailable on this TV";}
    }
}
