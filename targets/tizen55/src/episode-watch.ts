import {releaseTime,releasedEpisodes,type Meta,type Video} from './media';
import {episodeOrder,type PlaybackProgress} from './playback-progress';

export function isUpcomingEpisode(video:Video,now=Date.now()){
  const time=releaseTime(video.released);
  return time!==undefined&&time>now;
}
// Don't invent dates for partial provider records. Only a known future episode is locked.
export function watchableEpisodes(videos:Video[],now=Date.now()){
  return videos.filter(video=>video.episode!=null&&!isUpcomingEpisode(video,now));
}
export function hasWatchProgress(progress:PlaybackProgress|undefined){
  return !!progress&&(progress.completed||progress.position>0);
}
// Card quick actions may mark every released regular episode (or specials
// when those are the only known episodes). A known upcoming-only series
// must not fall through to a synthetic title-level or future-episode mark.
export type SeriesCardWatchPlan={kind:'title'}|{kind:'unreleased'}|{kind:'episodes';episodes:Video[]};
export function seriesCardWatchPlan(meta:Meta,now=Date.now()):SeriesCardWatchPlan{
  const episodes=(meta.videos??[]).filter(v=>v.episode!=null);
  if(!episodes.length)return {kind:'title'};
  const regular=episodes.filter(v=>v.season!==0);
  const pool=regular.length?regular:episodes;
  const released=releasedEpisodes([...pool].sort(episodeOrder),now,meta.metadataPartial);
  return released.length?{kind:'episodes',episodes:released}:{kind:'unreleased'};
}
