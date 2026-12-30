import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {indexHistory,lastPlayedEpisode,progressKey,resumePosition,savedProgress,saveProgress,titleProgress,isFinishedProgress,playbackHistory,subscribeProgress,continueWatching,continueHidden,hideFromContinue,setWatched,restoreProgress,episodesBefore,nextEpisodeToWatch,upgradeCreditsBookmarks} from './playback-progress';

let data:Map<string,string>;
beforeEach(()=>{
  data=new Map();
  vi.stubGlobal('localStorage',{getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value),removeItem:(key:string)=>data.delete(key)});
});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('persistent playback progress',()=>{
  it('matches the original card lookup for grouped episodes, direct entries and missing titles',()=>{
    const history={
      'series:abc:1':{titleKey:'series:abc',position:70,duration:100,completed:false,updatedAt:2,videoId:'abc:1'},
      'series:abc:2':{titleKey:'series:abc',position:1,duration:1,completed:true,manual:true,updatedAt:3,videoId:'abc:2'},
      'movie:def':{titleKey:'movie:def',position:40,duration:120,completed:false,updatedAt:4}
    };
    const index=indexHistory(history);
    expect(index.get('movie:def')).toHaveLength(1);
    for(const meta of [{id:'abc',type:'series',name:'A'},{id:'def',type:'movie',name:'B'},{id:'ghi',type:'movie',name:'C'}]){
      expect(titleProgress(meta,history,index)).toEqual(titleProgress(meta,history));
    }
  });
  it('upgrades bookmarks left in the end credits to watched, once',()=>{
    saveProgress('movie:tt1',6800,7200);saveProgress('movie:tt2',6000,7200);
    saveProgress('series:tt3:1:1',1350,1440,{titleKey:'series:tt3',videoId:'tt3:1:1'});saveProgress('movie:tt4',55,60);
    const before=savedProgress('movie:tt1')!.updatedAt;
    expect(upgradeCreditsBookmarks()).toBe(true);
    expect(savedProgress('movie:tt1')).toMatchObject({completed:true,position:6800,updatedAt:before});
    expect(savedProgress('series:tt3:1:1')).toMatchObject({completed:true,titleKey:'series:tt3'});
    expect(savedProgress('movie:tt2')!.completed).toBe(false);expect(savedProgress('movie:tt4')!.completed).toBe(false);
    expect(upgradeCreditsBookmarks()).toBe(false);
  });
  it('keeps the playing position in its own small store and folds it into the history later',()=>{
    vi.stubGlobal('window',new EventTarget());
    const main='hasimio:playback-progress:v1',live='hasimio:playback-progress:live';
    setWatched(Array.from({length:50},(_,i)=>({key:`series:tt9:1:${i+1}`,titleKey:'series:tt9'})));saveProgress('movie:tt1',10,1000,{titleKey:'movie:tt1'});
    const before=data.get(main)!,changed=vi.fn(),unsubscribe=subscribeProgress(changed);
    // Playback ticks leave the whole history untouched, yet every reader sees the new position.
    saveProgress('movie:tt1',20,1000,{titleKey:'movie:tt1',live:true});saveProgress('movie:tt1',30,1000,{titleKey:'movie:tt1',live:true});
    expect(data.get(main)).toBe(before);expect(data.get(live)!.length).toBeLessThan(300);
    expect(changed).toHaveBeenCalledTimes(2);unsubscribe();
    expect(resumePosition('movie:tt1')).toBe(30);expect(playbackHistory()['movie:tt1']).toMatchObject({position:30,titleKey:'movie:tt1'});expect(Object.keys(playbackHistory())).toHaveLength(51);
    // A video never saved before appears too.
    data.delete(live);saveProgress('movie:tt2',5,1000,{live:true});expect(resumePosition('movie:tt2')).toBe(5);expect(data.get(main)).toBe(before);
    // Starting another video folds the earlier bookmark in, so a crash-time position is not overwritten.
    saveProgress('movie:tt3',7,1000,{live:true});expect(JSON.parse(data.get(main)!)['movie:tt2'].position).toBe(5);expect(resumePosition('movie:tt3')).toBe(7);
    // Pausing, seeking or leaving saves the whole history and clears the small store.
    saveProgress('movie:tt3',9,1000);expect(data.has(live)).toBe(false);expect(JSON.parse(data.get(main)!)['movie:tt3'].position).toBe(9);
    // Any other whole-history change folds the playing position in as well.
    saveProgress('movie:tt3',11,1000,{live:true});setWatched([{key:'movie:tt1'}]);expect(data.has(live)).toBe(false);expect(JSON.parse(data.get(main)!)['movie:tt3'].position).toBe(11);
    // Removing an entry cannot be undone by a leftover playing position.
    saveProgress('movie:tt3',12,1000,{live:true});restoreProgress({'movie:tt3':undefined});expect(playbackHistory()['movie:tt3']).toBeUndefined();
  });
  it('ignores a damaged or older playing position',()=>{
    saveProgress('movie:tt1',40,1000);const live='hasimio:playback-progress:live';
    data.set(live,'{broken');expect(resumePosition('movie:tt1')).toBe(40);
    data.set(live,JSON.stringify({key:'movie:tt1',entry:{position:-1,duration:1000,updatedAt:Date.now()+1000,completed:false}}));expect(resumePosition('movie:tt1')).toBe(40);
    data.set(live,JSON.stringify({key:'movie:tt1',entry:{position:5,duration:1000,updatedAt:1,completed:false}}));expect(resumePosition('movie:tt1')).toBe(40);
  });
  it('retains every watched episode when marking a series longer than the bookmark limit',()=>{
    const targets=Array.from({length:600},(_,i)=>({key:`series:long:1:${i+1}`,titleKey:'series:long',videoId:`long:1:${i+1}`}));
    setWatched(targets);
    expect(Object.values(playbackHistory()).filter(p=>p.completed)).toHaveLength(600);
  });
  it('notifies cards immediately when playback saves and unsubscribes cleanly',()=>{
    vi.stubGlobal('window',new EventTarget());
    const changed=vi.fn(),unsubscribe=subscribeProgress(changed);
    saveProgress('movie:tt123',50,100);expect(changed).toHaveBeenCalledTimes(1);
    unsubscribe();saveProgress('movie:tt123',60,100);expect(changed).toHaveBeenCalledTimes(1);
  });
  it('shows the latest played episode rather than the furthest episode or highest percentage',()=>{
    vi.spyOn(Date,'now').mockReturnValueOnce(1000).mockReturnValueOnce(2000);
    saveProgress('series:tt123:2:3',1700,1800,{titleKey:'series:tt123',videoId:'tt123:2:3'});
    saveProgress('series:tt123:1:1',600,1800,{titleKey:'series:tt123',videoId:'tt123:1:1'});
    const card=titleProgress({type:'series',id:'tt123',name:'Show'},playbackHistory());
    expect(card).toMatchObject({episode:'S1 · E1',percent:33,position:600});
  });
  it('retains anime season mapping on catalog previews and labels finished episodes',()=>{
    saveProgress('series:kitsu:11:14',1400,1400,{completed:true,titleKey:'series:kitsu:11',videoId:'kitsu:11:14',episodeLabel:'S2 · E1'});
    const card=titleProgress({type:'series',id:'kitsu:11',name:'Anime'},playbackHistory());
    expect(card).toMatchObject({episode:'S2 · E1',percent:100,completed:true});
  });
  it('shows no card progress for unwatched titles and handles older anime bookmarks',()=>{
    expect(titleProgress({type:'movie',id:'tt1',name:'Unwatched'},{})).toBeUndefined();
    saveProgress('series:kitsu:11:14',350,1400,{titleKey:'series:kitsu:11',videoId:'kitsu:11:14'});
    expect(titleProgress({type:'series',id:'kitsu:11',name:'Anime'},playbackHistory())).toMatchObject({episode:'Episode 14',percent:25});
  });
  it('restores a movie across fresh reads independently of the chosen source',()=>{
    const key=progressKey('movie','tt123');saveProgress(key,1234.5,7200);
    expect(resumePosition(progressKey('movie','tt123'))).toBe(1234.5);
    expect(savedProgress(key)?.duration).toBe(7200);
    // Rewinding replaces the old bookmark rather than keeping the furthest time.
    saveProgress(key,50,7200);expect(resumePosition(key)).toBe(50);
  });
  it('keeps each series and anime episode separate and recalls the last episode for its title',()=>{
    const time=vi.spyOn(Date,'now');time.mockReturnValue(1000);
    saveProgress(progressKey('series','tt123:1:1'),100,1800,{titleKey:'series:tt123',videoId:'tt123:1:1'});
    time.mockReturnValue(2000);
    saveProgress(progressKey('series','tt123:1:2'),300,1800,{titleKey:'series:tt123',videoId:'tt123:1:2'});
    saveProgress(progressKey('series','kitsu:11:1'),400,1400,{titleKey:'series:kitsu:11',videoId:'kitsu:11:1'});
    expect(resumePosition('series:tt123:1:1')).toBe(100);
    expect(resumePosition('series:tt123:1:2')).toBe(300);
    expect(resumePosition('series:kitsu:11:1')).toBe(400);
    expect(lastPlayedEpisode(['tt123:1:1','tt123:1:2'])).toBe('tt123:1:2');
    expect(lastPlayedEpisode(['kitsu:11:1'])).toBe('kitsu:11:1');
    expect(lastPlayedEpisode(['tt123:1:1'])).toBe('tt123:1:1');
  });
  it('starts finished videos from the beginning without discarding their history',()=>{
    saveProgress('movie:tt123',90,100);expect(resumePosition('movie:tt123')).toBe(90);
    saveProgress('movie:tt123',100,100,{completed:true});expect(resumePosition('movie:tt123')).toBe(0);
    expect(savedProgress('movie:tt123')?.completed).toBe(true);
  });
  it('ignores corrupt storage and invalid timing without breaking playback',()=>{
    data.set('hasimio:playback-progress:v1','broken JSON');expect(resumePosition('movie:tt123')).toBe(0);
    saveProgress('movie:tt123',10,100);expect(resumePosition('movie:tt123')).toBe(10);
    expect(setWatched([{key:'movie:tt123'}])).toBe(false);
    expect(restoreProgress({'movie:tt123':undefined})).toBe(false);
    expect(data.get('hasimio:playback-progress:v1')).toBe('broken JSON');
    saveProgress('movie:tt123',NaN,100);saveProgress('movie:tt123',20,Infinity);saveProgress('movie:tt123',-1,100);
    expect(resumePosition('movie:tt123')).toBe(10);
    vi.stubGlobal('localStorage',{getItem:()=>{throw Error('blocked');},setItem:()=>{throw Error('full');}});
    expect(()=>saveProgress('movie:tt123',10,100)).not.toThrow();expect(resumePosition('movie:tt123')).toBe(0);
  });
  it('reports manual saves and undo failures when the device is full',()=>{
    vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{throw Error('full');}});
    expect(setWatched([{key:'movie:tt123'}])).toBe(false);
    expect(restoreProgress({'movie:tt123':undefined})).toBe(false);
  });
  it('marks episodes and movies watched by hand and clears them again',()=>{
    const key='series:tt123:1:1',target={key,titleKey:'series:tt123',videoId:'tt123:1:1',episodeLabel:'S1 · E1'};
    setWatched([target]);
    expect(savedProgress(key)).toMatchObject({completed:true,manual:true});
    expect(savedProgress(key)!.position).toBe(savedProgress(key)!.duration);
    expect(resumePosition(key)).toBe(0);
    expect(titleProgress({type:'series',id:'tt123',name:'Show'},playbackHistory())).toMatchObject({episode:'S1 · E1',percent:100});
    setWatched([target],false);
    expect(savedProgress(key)).toMatchObject({completed:false,position:0});
    expect(titleProgress({type:'series',id:'tt123',name:'Show'},playbackHistory())).toBeUndefined();
    expect(resumePosition(key)).toBe(0);
  });
  it('keeps a known runtime when an episode is marked watched after playing part of it',()=>{
    const key='series:tt123:1:1',target={key,titleKey:'series:tt123',videoId:'tt123:1:1',episodeLabel:'S1 · E1'};
    saveProgress(key,600,1800,{titleKey:'series:tt123',videoId:'tt123:1:1',episodeLabel:'S1 · E1'});
    setWatched([target]);
    expect(savedProgress(key)).toMatchObject({position:1800,duration:1800,completed:true});
    expect(resumePosition(key)).toBe(0);
  });
  it('keeps the episode in progress visible when earlier episodes are marked watched',()=>{
    const time=vi.spyOn(Date,'now');time.mockReturnValue(1000);
    saveProgress('series:tt1:2:1',300,600,{titleKey:'series:tt1',videoId:'tt1:2:1',episodeLabel:'S2 · E1'});
    time.mockReturnValue(2000);
    setWatched([{key:'series:tt1:1:1',titleKey:'series:tt1',videoId:'tt1:1:1',episodeLabel:'S1 · E1'}]);
    expect(titleProgress({type:'series',id:'tt1',name:'Show'},playbackHistory())).toMatchObject({episode:'S2 · E1',percent:50});
    expect(lastPlayedEpisode(['tt1:1:1','tt1:2:1'])).toBe('tt1:2:1');
  });
  it('undoes a watched change by restoring the exact earlier bookmarks',()=>{
    const key='series:tt1:1:1',target={key,titleKey:'series:tt1',videoId:'tt1:1:1',episodeLabel:'S1 · E1'};
    saveProgress(key,120,1800,{titleKey:'series:tt1',videoId:'tt1:1:1',episodeLabel:'S1 · E1'});
    const before={[key]:savedProgress(key)};setWatched([target]);
    restoreProgress(before);expect(savedProgress(key)).toEqual(before[key]);
    const fresh='series:tt1:1:2',freshBefore={[fresh]:savedProgress(fresh)};setWatched([{...target,key:fresh,videoId:'tt1:1:2'}]);
    restoreProgress(freshBefore);expect(savedProgress(fresh)).toBeUndefined();
  });
  it('lists every episode before the chosen one in viewing order, keeping specials apart',()=>{
    const meta={id:'tt1',type:'series',name:'Show',videos:[{id:'s2',season:2,episode:1},{id:'s1e2',season:1,episode:2},{id:'special2',season:0,episode:2},{id:'special1',season:0,episode:1},{id:'s1e1',season:1,episode:1}]};
    expect(episodesBefore(meta,'s2').map(v=>v.id)).toEqual(['s1e1','s1e2']);
    expect(episodesBefore(meta,'special2').map(v=>v.id)).toEqual(['special1']);
    expect(episodesBefore(meta,'missing')).toEqual([]);
    expect(episodesBefore({...meta,videos:[]},'s2')).toEqual([]);
  });
  it('opens the episode after the last checked one when there is no playback yet',()=>{
    const meta={id:'tt1',type:'series',name:'Show',videos:[{id:'e3',season:1,episode:3},{id:'e1',season:1,episode:1},{id:'e2',season:1,episode:2}]};
    expect(nextEpisodeToWatch(meta,{})).toBeUndefined();
    setWatched([{key:'series:e2',titleKey:'series:tt1',videoId:'e2',episodeLabel:'S1 · E2'}]);
    expect(nextEpisodeToWatch(meta,playbackHistory())).toBe('e3');
    setWatched([{key:'series:e3',titleKey:'series:tt1',videoId:'e3',episodeLabel:'S1 · E3'}]);
    expect(nextEpisodeToWatch(meta,playbackHistory())).toBe('e3');
  });
  it('continues past a finished episode and resumes the most recent unfinished episode from the supplied history',()=>{
    const show={id:'show',type:'series',name:'Show',videos:[{id:'e3',season:2,episode:1},{id:'e1',season:1,episode:1},{id:'e2',season:1,episode:2}]};
    const episode=(videoId:string,updatedAt:number,completed:boolean)=>({position:completed?100:25,duration:100,completed,updatedAt,videoId,titleKey:'series:show'});
    saveProgress('series:e1',100,100,{videoId:'e1',titleKey:'series:show',completed:true});
    expect(nextEpisodeToWatch(show,playbackHistory())).toBe('e2');
    const history={'series:e1':episode('e1',1,true),'series:e2':episode('e2',2,true)};
    expect(nextEpisodeToWatch(show,history)).toBe('e3');
    expect(nextEpisodeToWatch(show,{...history,'series:e1':episode('e1',3,false)})).toBe('e1');
    expect(nextEpisodeToWatch(show,{...history,'series:e3':{...episode('e3',4,false),position:0}})).toBe('e3');
  });
  it('does not send Continue into an upcoming season or an optional special',()=>{
    const show={id:'show',type:'series',name:'Show',videos:[
      {id:'e1',season:1,episode:1,released:'2020-01-01'},
      {id:'e2',season:2,episode:1,released:'2999-01-01'},
      {id:'extra',season:0,episode:1,released:'2022-01-01'},
    ]};
    setWatched([{key:'series:e1',titleKey:'series:show',videoId:'e1'}]);
    expect(nextEpisodeToWatch(show,playbackHistory())).toBe('e1');
    expect(nextEpisodeToWatch({...show,videos:show.videos.filter(v=>v.id!=='e2')},playbackHistory())).toBe('e1');
  });
  it('lists unfinished titles newest first, once each, and drops finished ones',()=>{
    const film={id:'tt1',type:'movie',name:'Film'},done={id:'tt2',type:'movie',name:'Done'},show={id:'tt3',type:'series',name:'Show',videos:[{id:'tt3:1:1',episode:1},{id:'tt3:1:2',episode:2}]};
    const history={
      'movie:tt1':{position:30,duration:100,updatedAt:1,completed:false},
      'movie:tt2':{position:100,duration:100,updatedAt:5,completed:true},
      'series:tt3:1:1':{position:100,duration:100,updatedAt:3,completed:true,titleKey:'series:tt3',videoId:'tt3:1:1'},
      'series:tt3:1:2':{position:0,duration:100,updatedAt:2,completed:false,titleKey:'series:tt3',videoId:'tt3:1:2'},
      'movie:tt9':{position:10,duration:100,updatedAt:9,completed:false},
    };
    expect(continueWatching(history,[film,done,show]).map(m=>m.id)).toEqual(['tt3','tt1']);
    history['series:tt3:1:2']={...history['series:tt3:1:2'],position:100,completed:true,updatedAt:4};
    expect(continueWatching(history,[film,done,show]).map(m=>m.id)).toEqual(['tt1']);
  });
  it('keeps a removed title out of Continue watching until it is played again',()=>{
    const film={id:'tt1',type:'movie',name:'Film'},other={id:'tt2',type:'movie',name:'Other'};
    const history:Record<string,{position:number;duration:number;updatedAt:number;completed:boolean}>={'movie:tt1':{position:30,duration:100,updatedAt:5,completed:false},'movie:tt2':{position:30,duration:100,updatedAt:4,completed:false}};
    const hidden=hideFromContinue(history,'movie:tt1');
    expect(continueHidden()).toEqual({'movie:tt1':5});
    expect(continueWatching(history,[film,other],20,hidden).map(m=>m.id)).toEqual(['tt2']);
    history['movie:tt1']={...history['movie:tt1'],position:40,updatedAt:6};
    expect(continueWatching(history,[film,other],20,hidden).map(m=>m.id)).toEqual(['tt1','tt2']);
  });
  it('removes bulk-watched series regardless of timestamp ties, episode order, or catalog previews',()=>{
    const show={id:'tt10',type:'series',name:'Finished',videos:[{id:'tt10:1:2',season:1,episode:2},{id:'tt10:1:1',season:1,episode:1}]};
    setWatched(show.videos.map(video=>({key:progressKey(show.type,video.id),titleKey:'series:tt10',videoId:video.id})));
    const history=playbackHistory();
    expect(continueWatching(history,[show,{...show,videos:undefined}])).toEqual([]);
    expect(continueWatching(history,[{...show,videos:undefined},show])).toEqual([]);
  });
  it('does not invent a continuation when all known bookmarks are watched but metadata is missing',()=>{
    const show={id:'tt10',type:'series',name:'Finished'};
    setWatched([{key:'series:tt10:1:1',titleKey:'series:tt10',videoId:'tt10:1:1'}]);
    expect(continueWatching(playbackHistory(),[show])).toEqual([]);
    saveProgress('series:tt10:1:2',20,100,{titleKey:'series:tt10',videoId:'tt10:1:2'});
    expect(continueWatching(playbackHistory(),[show])).toEqual([show]);
  });
  it('keeps real unfinished playback even when a newer manual mark is complete',()=>{
    const show={id:'tt10',type:'series',name:'Still watching'};
    vi.spyOn(Date,'now').mockReturnValue(100);
    saveProgress('series:tt10:1:2',20,100,{titleKey:'series:tt10',videoId:'tt10:1:2'});
    vi.mocked(Date.now).mockReturnValue(200);
    setWatched([{key:'series:tt10:1:1',titleKey:'series:tt10',videoId:'tt10:1:1'}]);
    expect(continueWatching(playbackHistory(),[show])).toEqual([show]);
  });
  it('does not keep caught-up series for future episodes or optional specials',()=>{
    const show={id:'tt10',type:'series',name:'Caught up',videos:[{id:'tt10:1:1',season:1,episode:1},{id:'tt10:2:1',season:2,episode:1,released:'2999-01-01'},{id:'tt10:0:1',season:0,episode:1}]};
    setWatched([{key:'series:tt10:1:1',titleKey:'series:tt10',videoId:'tt10:1:1'}]);
    expect(continueWatching(playbackHistory(),[show])).toEqual([]);
    const released={...show,videos:show.videos.map(video=>video.season===2?{...video,released:'2020-01-01'}:video)};
    expect(continueWatching(playbackHistory(),[released])).toEqual([released]);
  });
  it('counts an announced season without dates as not out yet',()=>{
    const show={id:'tt11',type:'series',name:'Announced',videos:[{id:'tt11:1:1',season:1,episode:1,released:'2020-01-01'},{id:'tt11:2:1',season:2,episode:1}]};
    setWatched([{key:'series:tt11:1:1',titleKey:'series:tt11',videoId:'tt11:1:1'}]);
    expect(continueWatching(playbackHistory(),[show])).toEqual([]);
    expect(titleProgress(show,playbackHistory())?.status).toBe('Caught up');
    expect(isFinishedProgress(titleProgress(show,playbackHistory()))).toBe(true);
  });
  it('identifies finished movies and completed or caught-up series, not partially watched ones',()=>{
    const film={id:'tt20',type:'movie',name:'Film'};
    const show={id:'tt21',type:'series',name:'Show',videos:[{id:'tt21:1:1',season:1,episode:1,released:'2020-01-01'},{id:'tt21:1:2',season:1,episode:2,released:'2020-01-08'}]};
    expect(isFinishedProgress(titleProgress(film,{}))).toBe(false);
    setWatched([{key:'movie:tt20',titleKey:'movie:tt20',videoId:'tt20'}]);
    expect(isFinishedProgress(titleProgress(film,playbackHistory()))).toBe(true);
    setWatched([{key:'series:tt21:1:1',titleKey:'series:tt21',videoId:'tt21:1:1'}]);
    expect(isFinishedProgress(titleProgress(show,playbackHistory()))).toBe(false);
    setWatched([{key:'series:tt21:1:2',titleKey:'series:tt21',videoId:'tt21:1:2'}]);
    expect(isFinishedProgress(titleProgress(show,playbackHistory()))).toBe(true);
  });
});
