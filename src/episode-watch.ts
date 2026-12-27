import {releaseTime,type Video} from './media';
import type {PlaybackProgress} from './playback-progress';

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
