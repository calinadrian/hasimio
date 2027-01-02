using System;
using System.Collections.Generic;
using System.Linq;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using Tizen.NUI;
using Tizen.NUI.BaseComponents;
using Hasimio.StreamProof;

sealed partial class StreamPreview
{
    const int ExternalSelection=-2;
    enum ExternalPage { Main,Searching,Languages,Versions,Downloading,Error }
    ExternalPage externalPage;
    OnlineSubtitle[] externalResults=new OnlineSubtitle[0],externalVersions=new OnlineSubtitle[0];
    string[] externalLanguages=new string[0];
    OnlineSubtitle externalVersion,downloadingVersion;
    TimedCaptionTrack externalTrack;
    int externalIndex,externalStart,languageIndex,languageStart;
    string externalMessage="";
    CancellationTokenSource subtitleRequestCancel;
    Task<OnlineSubtitle[]> subtitleSearch;
    Task<TimedCaptionTrack> subtitleDownload;
    Task retiredSubtitleWork;
    readonly Stopwatch subtitleRequestClock=new Stopwatch();

    bool ExternalAvailable=>media!=null && OnlineVideoContext.ValidId(media.ExternalVideoId)&&OnlineVideoContext.ValidLanguage(media.PreferredSubtitleLanguage);
    bool ExternalRow(int index)=>ExternalAvailable&&externalTrack!=null&&index==subtitleCount;
    int SearchRow=>subtitleCount+(externalTrack!=null?1:0);
    int MainLast=>ExternalAvailable?SearchRow:subtitleCount-1;
    int ActiveMainRow=>subtitleSelected==ExternalSelection?subtitleCount:subtitleSelected;
    string CurrentSubtitleLabel()=>subtitleSelected==ExternalSelection&&externalVersion!=null?
        SubtitleLanguages.Display(externalVersion.Language)+" (OpenSubtitles)":SubtitleName(subtitleSelected);

    void CancelSubtitleRequest()
    {
        // Detach UI ownership first; a late completion can never apply a file.
        var cancel=subtitleRequestCancel;subtitleRequestCancel=null;
        Task retired=(Task)subtitleSearch??subtitleDownload;subtitleSearch=null;subtitleDownload=null;
        subtitleRequestClock.Stop();
        if(retired!=null){
            retiredSubtitleWork=retired;
            _=retired.ContinueWith(t=>GC.KeepAlive(t.Exception),CancellationToken.None,
                TaskContinuationOptions.OnlyOnFaulted|TaskContinuationOptions.ExecuteSynchronously,TaskScheduler.Default);
        }
        // Some HTTP implementations can block during cancellation; never block
        // NUI input. Don't start another request until this one fully settles.
        if(cancel!=null)_=Task.Run(()=>{try{cancel.Cancel();}catch{}finally{cancel.Dispose();}});
    }
    void ResetExternalSubtitles()
    {
        CancelSubtitleRequest();externalPage=ExternalPage.Main;
        externalResults=new OnlineSubtitle[0];externalVersions=new OnlineSubtitle[0];externalLanguages=new string[0];
        externalTrack=null;externalVersion=null;downloadingVersion=null;externalMessage="";
        externalIndex=externalStart=languageIndex=languageStart=0;
    }
    bool StartSubtitleRequest()
    {
        if(retiredSubtitleWork!=null&&!retiredSubtitleWork.IsCompleted){
            externalMessage="Previous request is ending. Try again shortly.";return false;
        }
        retiredSubtitleWork=null;
        if(captionSceneFailed){externalMessage="Subtitle display unavailable on this TV.";return false;}
        if(!CanChangeSubtitle || !ExternalAvailable || subtitleRequestCancel!=null)return false;
        subtitleRequestCancel=CancellationTokenSource.CreateLinkedTokenSource(stop.Token);
        subtitleRequestClock.Restart();externalMessage="";return true;
    }
    void BeginExternalSearch()
    {
        if(!StartSubtitleRequest()){externalPage=ExternalPage.Error;return;}
        string video=media.ExternalVideoId,language=media.PreferredSubtitleLanguage;
        var token=subtitleRequestCancel.Token;
        externalPage=ExternalPage.Searching;externalIndex=externalStart=0;
        subtitleSearch=Task.Run(()=>OnlineSubtitles.SearchAsync(video,language,token),token);
    }
    void BeginExternalDownload(OnlineSubtitle selected)
    {
        if(selected==null||!externalVersions.Contains(selected)||!StartSubtitleRequest())return;
        var token=subtitleRequestCancel.Token;
        downloadingVersion=selected;externalPage=ExternalPage.Downloading;
        subtitleDownload=Task.Run(()=>OnlineSubtitles.DownloadAsync(selected,token),token);
    }
    void CompleteSubtitleRequest()
    {
        var cancel=subtitleRequestCancel;subtitleRequestCancel=null;
        subtitleSearch=null;subtitleDownload=null;subtitleRequestClock.Stop();cancel?.Dispose();
    }
    void PollExternalSubtitles()
    {
        if(subtitleSearch!=null){
            if(!subtitleSearch.IsCompleted){
                if(subtitleRequestClock.ElapsedMilliseconds>=21000){CancelSubtitleRequest();externalPage=ExternalPage.Error;externalMessage="OpenSubtitles search timed out. Try again.";}
                return;
            }
            var completedSearch=subtitleSearch;CompleteSubtitleRequest();
            try{
                externalResults=completedSearch.GetAwaiter().GetResult();
                externalLanguages=externalResults.Select(x=>x.Language).Distinct(StringComparer.Ordinal).ToArray();
                externalIndex=externalStart=0;externalPage=ExternalPage.Languages;
            }catch{externalPage=ExternalPage.Error;externalMessage="OpenSubtitles is unavailable. Try again.";}
        }
        if(subtitleDownload!=null){
            if(!subtitleDownload.IsCompleted){
                if(subtitleRequestClock.ElapsedMilliseconds>=31000){CancelSubtitleRequest();externalPage=ExternalPage.Versions;externalMessage="Subtitle download timed out. Choose a version again.";}
                return;
            }
            var completedDownload=subtitleDownload;CompleteSubtitleRequest();
            try{
                var track=completedDownload.GetAwaiter().GetResult();
                if(!subtitleMenuOpen||!CanChangeSubtitle)return;
                if(captionSceneFailed){externalPage=ExternalPage.Versions;externalMessage="Subtitle display unavailable on this TV.";return;}
                InvalidateCaption();subtitleSuspended=false;
                externalTrack=track;externalVersion=downloadingVersion;subtitleSelected=ExternalSelection;
                externalPage=ExternalPage.Main;note="Subtitles: "+CurrentSubtitleLabel();CloseSubtitleMenu();
            }catch{externalPage=ExternalPage.Versions;externalMessage="Subtitle unavailable or unsupported. Try another version.";}
            downloadingVersion=null;
        }
    }
    void ReturnToMainSubtitleMenu()
    {
        CancelSubtitleRequest();externalPage=ExternalPage.Main;externalMessage="";
        subtitleCursor=SearchRow;subtitleStart=Math.Max(-1,subtitleCursor-SubtitleRows+1);
    }
    bool HandleExternalKeys(bool back,bool ok,bool up,bool down,bool left)
    {
        if(externalPage==ExternalPage.Main)return false;
        if(back||left){
            if(externalPage==ExternalPage.Downloading){CancelSubtitleRequest();externalPage=ExternalPage.Versions;externalMessage="";}
            else if(externalPage==ExternalPage.Versions){
                externalPage=ExternalPage.Languages;externalIndex=languageIndex;externalStart=languageStart;externalMessage="";
            }else ReturnToMainSubtitleMenu();
            return true;
        }
        int count=externalPage==ExternalPage.Languages?externalLanguages.Length:
            externalPage==ExternalPage.Versions?externalVersions.Length:0;
        if(count>0&&(up||down)){
            externalIndex=Math.Max(0,Math.Min(count-1,externalIndex+(down?1:-1)));
            if(externalIndex<externalStart)externalStart=externalIndex;
            if(externalIndex>=externalStart+SubtitleRows)externalStart=externalIndex-SubtitleRows+1;
        }
        if(ok&&externalPage==ExternalPage.Error){BeginExternalSearch();return true;}
        if(ok&&count>0){
            if(externalPage==ExternalPage.Languages){
                languageIndex=externalIndex;languageStart=externalStart;
                externalVersions=externalResults.Where(item=>item.Language==externalLanguages[externalIndex]).ToArray();
                externalIndex=externalStart=0;externalPage=ExternalPage.Versions;externalMessage="";
            }else BeginExternalDownload(externalVersions[externalIndex]);
        }
        return true;
    }
    void DrawExternalSubtitleMenu()
    {
        subtitleTitle.Text="OpenSubtitles";
        string summary=externalPage==ExternalPage.Searching?"Searching this movie or episode…":
            externalPage==ExternalPage.Downloading?"Downloading the chosen subtitle…":
            externalPage==ExternalPage.Languages?(externalLanguages.Length==0?"No subtitles were returned":"Choose language"):
            externalPage==ExternalPage.Versions?"Choose version · Timing may differ":
            "Search failed";
        if(!String.IsNullOrEmpty(externalMessage))summary=externalMessage;
        if(subtitleSummary.Text!=summary)subtitleSummary.Text=summary;
        int count=externalPage==ExternalPage.Languages?externalLanguages.Length:
            externalPage==ExternalPage.Versions?externalVersions.Length:0;
        for(int i=0;i<SubtitleRows;i++){
            int index=externalStart+i;
            if(index>=count){subtitleRows[i].Hide();continue;}
            string text;
            if(externalPage==ExternalPage.Languages){
                string language=externalLanguages[index];text=SubtitleLanguages.Display(language)+"  ("+externalResults.Count(x=>x.Language==language)+")";
            }else{
                var item=externalVersions[index];
                string release=item.Release.Length>43?item.Release.Substring(0,42)+"…":item.Release;
                text=(index+1)+". "+release;
            }
            if(subtitleLabels[i].Text!=text)subtitleLabels[i].Text=text;
            subtitleRows[i].BackgroundColor=index==externalIndex?new Color(.72f,.071f,.17f,1f):new Color(.12f,.10f,.12f,1f);
            subtitleRows[i].Show();
        }
        string footer=externalPage==ExternalPage.Searching||externalPage==ExternalPage.Downloading?"Back  Cancel":
            externalPage==ExternalPage.Error?"OK  Retry     |     Back  Close":
            count==0?"Back  Close":"Up / Down  Move     |     OK  Select     |     Back  Previous";
        if(subtitleFooter.Text!=footer)subtitleFooter.Text=footer;
        subtitleMenu.Show();
    }
}
