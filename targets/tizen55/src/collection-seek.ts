import {MOVIE_SERIES_ACHIEVEMENTS,type AchievementCrest} from './achievement-series';

// Only explicitly approved visual designs are used. All other collections
// continue to use the ordinary native range thumb; no substituted badges.
type WholeCollectionSeekCrest='xmen'|'spider'|'star-wars'|'lotr'|'harry-potter';
export type CollectionSeekCrest=WholeCollectionSeekCrest|'bat'|'fantastic-four'|'captain-america'|'iron-man'|'punisher'|'avengers'|'deadpool'|'shield';
const approved=(crest:AchievementCrest):crest is WholeCollectionSeekCrest=>
  crest==='xmen'||crest==='spider'||crest==='star-wars'||crest==='lotr'||crest==='harry-potter';
const markers=new Map<string,CollectionSeekCrest>();
for(const collection of MOVIE_SERIES_ACHIEVEMENTS){
  if(!approved(collection.crest))continue;
  for(const item of collection.items)markers.set(item.type+':'+item.id,collection.crest);
}

// The DC collection also contains Superman, Peacemaker and other unrelated
// titles. The approved Batman artwork is only for exact Batman/Gotham IDs;
// future additions to the wider DC universe must not inherit it by accident.
const batmanTitles=new Set([
  'movie:tt0372784','movie:tt0468569','movie:tt1345836','movie:tt1877830',
  'series:tt15435876', // The Penguin (The Batman's Gotham spin-off)
]);
for(const collection of MOVIE_SERIES_ACHIEVEMENTS){
  if(collection.id!=='dc-batman')continue;
  for(const item of collection.items){
    const key=item.type+':'+item.id;
    if(batmanTitles.has(key)&&!markers.has(key))markers.set(key,'bat');
  }
}

// The MCU achievement spans many different heroes. Route only explicitly
// approved, exact title keys; no broad MCU badge or name matching. Deadpool
// has its own approved design and overrides X-Men membership for these three
// titles alone. Other X-Men and Spider-Man titles keep their approved art.
const marvelTitles:Readonly<Record<string,CollectionSeekCrest>>={
  'movie:tt10676052':'fantastic-four', // The Fantastic Four: First Steps
  'movie:tt0458339':'captain-america','movie:tt1843866':'captain-america',
  'movie:tt3498820':'captain-america','movie:tt14513804':'captain-america',
  'movie:tt0371746':'iron-man','movie:tt1228705':'iron-man','movie:tt1300854':'iron-man',
  'series:tt5675620':'punisher',
  'movie:tt0848228':'avengers','movie:tt2395427':'avengers','movie:tt4154756':'avengers',
  'movie:tt4154796':'avengers','movie:tt21357150':'avengers', // Doomsday
  'movie:tt1431045':'deadpool','movie:tt5463162':'deadpool','movie:tt6263850':'deadpool',
  'series:tt2364582':'shield',
};
for(const collection of MOVIE_SERIES_ACHIEVEMENTS){
  if(collection.id!=='avengers'&&collection.id!=='x-men')continue;
  for(const item of collection.items){
    const key=item.type+':'+item.id;
    const crest=marvelTitles[key];
    if(crest&&(crest==='deadpool'||!markers.has(key)))markers.set(key,crest);
  }
}

/** No fuzzy title comparisons: an unrelated title with the same name stays a
 *  generic seekbar. Series episodes resolve to their exact parent IMDb ID. */
export function collectionSeekCrest(titleKey?:string,videoId?:string):CollectionSeekCrest|undefined{
  const explicit=titleKey&&markers.get(titleKey);
  if(explicit)return explicit;
  const episode=videoId?.match(/^(tt\d+):\d+:\d+$/);
  if(episode&&(!titleKey||titleKey.startsWith('series:')))return markers.get('series:'+episode[1]);
  if(videoId&&/^tt\d+$/.test(videoId)){
    const type=titleKey?.startsWith('series:')?'series':'movie';
    return markers.get(type+':'+videoId);
  }
  return undefined;
}

/** Preserve Chromium's native centre travel: a 13px (webOS 14px) thumb
 *  travels from its half-width to the opposite half-width of the range. */
export function seekCrestOffset(percent:number,thumbWidth:number){
  return thumbWidth*(.5-Math.min(100,Math.max(0,percent))/100);
}
/** HTML range values snap to their native step (0.1s, or 10s on webOS).
 * Align the replacement with that actual thumb, even between video frames. */
export function seekCrestPercent(position:number,duration:number,step:number){
  if(!(duration>0)||!(step>0))return 0;
  const maxStep=Math.floor(duration/step+1e-8);
  return Math.min(100,Math.max(0,Math.min(maxStep,Math.round(position/step))*step/duration*100));
}