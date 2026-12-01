import {type Meta} from './media';
import {progressKey,type PlaybackProgress,type ProgressMap} from './playback-progress';
import {profileStorage} from './profile-storage';
import {runtimeSeconds} from './watch-time';

export type AchievementOrderMode='story'|'release';
export type AchievementLayout='timelines'|'compact';
export type AchievementStatus='locked'|'in-progress'|'unlocked';
export type AchievementCrest='avengers'|'harry-potter'|'star-wars'|'lotr';

export type SeriesMovie={
  id:string;
  title:string;
  shortTitle:string;
  year:number;
  runtimeMinutes:number;
  imdbRating:string;
  genres:string[];
  /** Used when a saga supports both story order and original theatrical release order. */
  releaseOrder?:number;
  /** Subtle fallback tint hue (degrees) used only when poster artwork is unavailable. */
  tint:number;
};

export type MovieSeriesAchievement={
  id:string;
  crest:AchievementCrest;
  title:string;
  achievementName:string;
  subtitle:string;
  era:string;
  /** Subtle ambient wash color behind the saga card backdrop. */
  wash:string;
  supportsOrderToggle?:boolean;
  movies:SeriesMovie[];
};

export type AchievementMovieProgress={
  movie:SeriesMovie;
  meta:Meta;
  orderNumber:number;
  watched:boolean;
  watchedAt?:number;
  inProgressPercent?:number;
  isNext:boolean;
};

export type SeriesAchievementProgress={
  series:MovieSeriesAchievement;
  movies:AchievementMovieProgress[];
  watchedCount:number;
  totalCount:number;
  percent:number;
  status:AchievementStatus;
  unlocked:boolean;
  unlockedAt?:number;
  nextMovie?:AchievementMovieProgress;
  watchedSeconds:number;
  totalSeconds:number;
  /** Backdrop lead movie: the next unwatched film, or the finale once unlocked. */
  backdropMeta:Meta;
};

export type AchievementsSummary={
  items:SeriesAchievementProgress[];
  unlockedCount:number;
  inProgressCount:number;
  lockedCount:number;
  totalSeries:number;
  watchedFilms:number;
  totalFilms:number;
  overallPercent:number;
  watchedSeconds:number;
  totalSeconds:number;
  lastWatched?:{movie:AchievementMovieProgress;series:MovieSeriesAchievement};
};

export const MOVIE_SERIES_ACHIEVEMENTS:MovieSeriesAchievement[]=[
  {
    id:'avengers',
    crest:'avengers',
    title:'The Avengers',
    achievementName:'Earth’s Mightiest',
    subtitle:'Watch all 4 Avengers crossover films in order',
    era:'2012 – 2019',
    wash:'radial-gradient(ellipse 80% 90% at 88% 25%, rgba(164, 52, 68, 0.34), rgba(74, 48, 120, 0.2) 48%, transparent 78%)',
    movies:[
      {id:'tt0848228',title:'The Avengers',shortTitle:'The Avengers',year:2012,runtimeMinutes:143,imdbRating:'8.0',genres:['Action','Science Fiction'],tint:212},
      {id:'tt2395427',title:'Avengers: Age of Ultron',shortTitle:'Age of Ultron',year:2015,runtimeMinutes:141,imdbRating:'7.3',genres:['Action','Science Fiction'],tint:356},
      {id:'tt4154756',title:'Avengers: Infinity War',shortTitle:'Infinity War',year:2018,runtimeMinutes:149,imdbRating:'8.4',genres:['Action','Adventure'],tint:282},
      {id:'tt4154796',title:'Avengers: Endgame',shortTitle:'Endgame',year:2019,runtimeMinutes:181,imdbRating:'8.4',genres:['Action','Adventure'],tint:254},
    ],
  },
  {
    id:'harry-potter',
    crest:'harry-potter',
    title:'Harry Potter',
    achievementName:'Hogwarts Alumnus',
    subtitle:'All 8 films in order from Year One to the Battle of Hogwarts',
    era:'2001 – 2011',
    wash:'radial-gradient(ellipse 80% 90% at 88% 25%, rgba(164, 114, 48, 0.3), rgba(50, 72, 108, 0.24) 50%, transparent 78%)',
    movies:[
      {id:'tt0241527',title:'Harry Potter and the Sorcerer’s Stone',shortTitle:'Sorcerer’s Stone',year:2001,runtimeMinutes:152,imdbRating:'7.6',genres:['Adventure','Fantasy'],tint:12},
      {id:'tt0295297',title:'Harry Potter and the Chamber of Secrets',shortTitle:'Chamber of Secrets',year:2002,runtimeMinutes:161,imdbRating:'7.4',genres:['Adventure','Fantasy'],tint:156},
      {id:'tt0304141',title:'Harry Potter and the Prisoner of Azkaban',shortTitle:'Prisoner of Azkaban',year:2004,runtimeMinutes:142,imdbRating:'7.9',genres:['Adventure','Fantasy'],tint:220},
      {id:'tt0330373',title:'Harry Potter and the Goblet of Fire',shortTitle:'Goblet of Fire',year:2005,runtimeMinutes:157,imdbRating:'7.7',genres:['Adventure','Fantasy'],tint:226},
      {id:'tt0373889',title:'Harry Potter and the Order of the Phoenix',shortTitle:'Order of the Phoenix',year:2007,runtimeMinutes:138,imdbRating:'7.5',genres:['Adventure','Fantasy'],tint:332},
      {id:'tt0417741',title:'Harry Potter and the Half-Blood Prince',shortTitle:'Half-Blood Prince',year:2009,runtimeMinutes:153,imdbRating:'7.6',genres:['Adventure','Fantasy'],tint:170},
      {id:'tt0926084',title:'Harry Potter and the Deathly Hallows: Part 1',shortTitle:'Deathly Hallows Pt. 1',year:2010,runtimeMinutes:146,imdbRating:'7.7',genres:['Adventure','Fantasy'],tint:210},
      {id:'tt1201607',title:'Harry Potter and the Deathly Hallows: Part 2',shortTitle:'Deathly Hallows Pt. 2',year:2011,runtimeMinutes:130,imdbRating:'8.1',genres:['Adventure','Fantasy'],tint:26},
    ],
  },
  {
    id:'star-wars',
    crest:'star-wars',
    title:'Star Wars: The Skywalker Saga',
    achievementName:'Jedi Master',
    subtitle:'Complete all 9 Skywalker episodes across all three trilogies',
    era:'1977 – 2019',
    wash:'radial-gradient(ellipse 80% 90% at 88% 25%, rgba(74, 114, 178, 0.3), rgba(164, 72, 54, 0.2) 52%, transparent 78%)',
    supportsOrderToggle:true,
    movies:[
      {id:'tt0120915',releaseOrder:4,title:'Star Wars: Episode I - The Phantom Menace',shortTitle:'I · Phantom Menace',year:1999,runtimeMinutes:136,imdbRating:'6.5',genres:['Action','Science Fiction'],tint:32},
      {id:'tt0121765',releaseOrder:5,title:'Star Wars: Episode II - Attack of the Clones',shortTitle:'II · Attack of the Clones',year:2002,runtimeMinutes:142,imdbRating:'6.6',genres:['Action','Science Fiction'],tint:14},
      {id:'tt0121766',releaseOrder:6,title:'Star Wars: Episode III - Revenge of the Sith',shortTitle:'III · Revenge of the Sith',year:2005,runtimeMinutes:140,imdbRating:'7.6',genres:['Action','Science Fiction'],tint:2},
      {id:'tt0076759',releaseOrder:1,title:'Star Wars: Episode IV - A New Hope',shortTitle:'IV · A New Hope',year:1977,runtimeMinutes:121,imdbRating:'8.6',genres:['Action','Science Fiction'],tint:30},
      {id:'tt0080684',releaseOrder:2,title:'Star Wars: Episode V - The Empire Strikes Back',shortTitle:'V · Empire Strikes Back',year:1980,runtimeMinutes:124,imdbRating:'8.7',genres:['Action','Science Fiction'],tint:214},
      {id:'tt0086190',releaseOrder:3,title:'Star Wars: Episode VI - Return of the Jedi',shortTitle:'VI · Return of the Jedi',year:1983,runtimeMinutes:131,imdbRating:'8.3',genres:['Action','Science Fiction'],tint:148},
      {id:'tt2488496',releaseOrder:7,title:'Star Wars: Episode VII - The Force Awakens',shortTitle:'VII · Force Awakens',year:2015,runtimeMinutes:138,imdbRating:'7.8',genres:['Action','Science Fiction'],tint:24},
      {id:'tt2527336',releaseOrder:8,title:'Star Wars: Episode VIII - The Last Jedi',shortTitle:'VIII · The Last Jedi',year:2017,runtimeMinutes:152,imdbRating:'6.9',genres:['Action','Science Fiction'],tint:354},
      {id:'tt2527338',releaseOrder:9,title:'Star Wars: Episode IX - The Rise of Skywalker',shortTitle:'IX · Rise of Skywalker',year:2019,runtimeMinutes:141,imdbRating:'6.4',genres:['Action','Science Fiction'],tint:228},
    ],
  },
  {
    id:'lotr',
    crest:'lotr',
    title:'The Lord of the Rings',
    achievementName:'Fellowship Complete',
    subtitle:'Journey from the Shire to Mount Doom across the trilogy',
    era:'2001 – 2003',
    wash:'radial-gradient(ellipse 80% 90% at 88% 25%, rgba(186, 134, 52, 0.32), rgba(45, 79, 58, 0.22) 50%, transparent 78%)',
    movies:[
      {id:'tt0120737',title:'The Lord of the Rings: The Fellowship of the Ring',shortTitle:'Fellowship of the Ring',year:2001,runtimeMinutes:178,imdbRating:'8.9',genres:['Adventure','Fantasy'],tint:148},
      {id:'tt0167261',title:'The Lord of the Rings: The Two Towers',shortTitle:'The Two Towers',year:2002,runtimeMinutes:179,imdbRating:'8.8',genres:['Adventure','Fantasy'],tint:214},
      {id:'tt0167260',title:'The Lord of the Rings: The Return of the King',shortTitle:'Return of the King',year:2003,runtimeMinutes:201,imdbRating:'9.0',genres:['Adventure','Fantasy'],tint:28},
    ],
  },
];

export function seriesMovieMeta(movie:SeriesMovie):Meta{
  return {
    id:movie.id,
    type:'movie',
    name:movie.title,
    releaseInfo:String(movie.year),
    runtime:`${movie.runtimeMinutes} min`,
    imdbRating:movie.imdbRating,
    genres:movie.genres,
  };
}

/** Curated Meta seeds so marking any achievement movie watched resolves immediately in Progress. */
export const achievementMovieMetas:Meta[]=MOVIE_SERIES_ACHIEVEMENTS.flatMap(series=>series.movies.map(seriesMovieMeta));

export function orderedSeriesMovies(series:MovieSeriesAchievement,orderMode:AchievementOrderMode='story'):SeriesMovie[]{
  if(series.supportsOrderToggle&&orderMode==='release'){
    return [...series.movies].sort((a,b)=>(a.releaseOrder??0)-(b.releaseOrder??0));
  }
  return series.movies;
}

function movieHistoryEntry(history:ProgressMap,movieId:string):PlaybackProgress|undefined{
  const key=progressKey('movie',movieId);
  const direct=history[key];
  let latest=direct;
  for(const [entryKey,entry] of Object.entries(history)){
    if(entryKey===key||entry.titleKey===key||entry.videoId===movieId){
      if(!latest||entry.updatedAt>latest.updatedAt)latest=entry;
    }
  }
  return latest;
}

function mergeMovieMeta(movie:SeriesMovie,known:Map<string,Meta>):Meta{
  const seed=seriesMovieMeta(movie);
  const live=known.get(progressKey('movie',movie.id));
  if(!live)return seed;
  return {
    ...seed,
    ...live,
    name:live.name||seed.name,
    releaseInfo:live.releaseInfo||seed.releaseInfo,
    runtime:live.runtime||seed.runtime,
    imdbRating:live.imdbRating||seed.imdbRating,
    genres:live.genres?.length?live.genres:seed.genres,
  };
}

export function achievementsSummary(
  history:ProgressMap,
  titles:Meta[]=[],
  orderModes:Partial<Record<string,AchievementOrderMode>>={},
):AchievementsSummary{
  const known=new Map<string,Meta>();
  for(const meta of titles){
    if(meta.type!=='movie')continue;
    const key=progressKey('movie',meta.id);
    if(!known.has(key))known.set(key,meta);
  }

  let unlockedCount=0,inProgressCount=0,lockedCount=0;
  let watchedFilms=0,totalFilms=0,watchedSeconds=0,totalSeconds=0;
  let lastWatched:{movie:AchievementMovieProgress;series:MovieSeriesAchievement}|undefined;

  const items:SeriesAchievementProgress[]=MOVIE_SERIES_ACHIEVEMENTS.map(series=>{
    const mode=orderModes[series.id]??'story';
    const ordered=orderedSeriesMovies(series,mode);
    const entries:AchievementMovieProgress[]=ordered.map((movie,index)=>{
      const entry=movieHistoryEntry(history,movie.id);
      const watched=!!entry?.completed;
      const inProgressPercent=!watched&&entry&&entry.position>0&&entry.duration>0
        ?Math.min(99,Math.max(1,Math.round(entry.position/entry.duration*100)))
        :undefined;
      return {
        movie,
        meta:mergeMovieMeta(movie,known),
        orderNumber:index+1,
        watched,
        watchedAt:watched?entry?.updatedAt:undefined,
        inProgressPercent,
        isNext:false,
      };
    });

    const nextIndex=entries.findIndex(item=>!item.watched);
    if(nextIndex>=0)entries[nextIndex].isNext=true;
    const nextMovie=nextIndex>=0?entries[nextIndex]:undefined;

    const watchedCount=entries.filter(item=>item.watched).length;
    const totalCount=entries.length;
    const percent=totalCount?Math.round(watchedCount/totalCount*100):0;
    const unlocked=totalCount>0&&watchedCount===totalCount;
    const status:AchievementStatus=unlocked?'unlocked':watchedCount>0?'in-progress':'locked';

    if(unlocked)unlockedCount++;
    else if(watchedCount>0)inProgressCount++;
    else lockedCount++;

    let seriesWatchedSec=0,seriesTotalSec=0,latestWatch=0;
    for(const item of entries){
      const sec=runtimeSeconds(item.meta.runtime)||item.movie.runtimeMinutes*60;
      seriesTotalSec+=sec;
      if(item.watched){
        seriesWatchedSec+=sec;
        const ts=item.watchedAt??0;
        if(ts>latestWatch)latestWatch=ts;
        if(!lastWatched||ts>(lastWatched.movie.watchedAt??0))lastWatched={movie:item,series};
      }
    }

    watchedFilms+=watchedCount;
    totalFilms+=totalCount;
    watchedSeconds+=seriesWatchedSec;
    totalSeconds+=seriesTotalSec;

    const backdropMeta=nextMovie?.meta??entries[entries.length-1].meta;

    return {
      series,
      movies:entries,
      watchedCount,
      totalCount,
      percent,
      status,
      unlocked,
      unlockedAt:unlocked&&latestWatch>0?latestWatch:undefined,
      nextMovie,
      watchedSeconds:seriesWatchedSec,
      totalSeconds:seriesTotalSec,
      backdropMeta,
    };
  });

  return {
    items,
    unlockedCount,
    inProgressCount,
    lockedCount,
    totalSeries:items.length,
    watchedFilms,
    totalFilms,
    overallPercent:totalFilms?Math.round(watchedFilms/totalFilms*100):0,
    watchedSeconds,
    totalSeconds,
    lastWatched,
  };
}

/** Find any achievements that transition from locked/in-progress to unlocked after adding watched movie IDs. */
export function newlyUnlockedAchievements(history:ProgressMap,addingMovieIds:string[]):MovieSeriesAchievement[]{
  if(!addingMovieIds.length)return [];
  const added=new Set(addingMovieIds);
  return MOVIE_SERIES_ACHIEVEMENTS.filter(series=>{
    const before=series.movies.every(movie=>!!movieHistoryEntry(history,movie.id)?.completed);
    if(before)return false;
    return series.movies.every(movie=>added.has(movie.id)||!!movieHistoryEntry(history,movie.id)?.completed);
  });
}

const PREFS_KEY='hasimio:achievements-prefs:v1';
export type AchievementPrefs={layout:AchievementLayout;orderModes:Record<string,AchievementOrderMode>};

export function loadAchievementPrefs():AchievementPrefs{
  try{
    const parsed=JSON.parse(profileStorage.getItem(PREFS_KEY)??'null');
    const layout:AchievementLayout=parsed?.layout==='compact'?'compact':'timelines';
    const orderModes:Record<string,AchievementOrderMode>={};
    if(parsed?.orderModes&&typeof parsed.orderModes==='object'){
      for(const [id,mode] of Object.entries(parsed.orderModes)){
        if(mode==='story'||mode==='release')orderModes[id]=mode;
      }
    }
    return {layout,orderModes};
  }catch{
    return {layout:'timelines',orderModes:{}};
  }
}

export function saveAchievementPrefs(prefs:AchievementPrefs){
  try{
    profileStorage.setItem(PREFS_KEY,JSON.stringify(prefs));
  }catch{/* Storage blocked or full; in-memory state still updates. */}
}
