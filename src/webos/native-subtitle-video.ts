// Native OpenSubtitles lookup needs the exact catalogue video, not a series
// title or the previous episode. Never guess identities or forward provider
// links, filenames, account data, or caption text in the app-control intent.
const imdb=/^tt[0-9]{5,12}$(?![\s\S])/;
const episode=/^(tt[0-9]{5,12}):[0-9]{1,4}:[0-9]{1,5}$(?![\s\S])/;

export function nativeSubtitleVideo(type:unknown,title:unknown,videoId:unknown):string|undefined{
  if(typeof title!=='string'||!imdb.test(title)||typeof videoId!=='string')return;
  if(type==='movie')return videoId===title?videoId:undefined;
  if(type==='series'||type==='anime')return episode.exec(videoId)?.[1]===title?videoId:undefined;
}
export function nativeSubtitleLanguage(value:unknown){
  return typeof value==='string'&&/^[a-z]{2,3}(?:-[a-z]{2})?$(?![\s\S])/i.test(value)?value.toLowerCase():'eng';
}
