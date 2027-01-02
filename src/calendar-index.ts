import {datedVideos,releaseTime,type Meta,type Video} from './media';

// A progressive import can hydrate hundreds of titles. Parse/sort each unchanged
// schedule only once, then binary search for the selected month / next release.
type Slot={video:Video;time:number};
const timelines=new WeakMap<Meta,Slot[]>();
function timeline(meta:Meta){
  let slots=timelines.get(meta);
  if(!slots){slots=datedVideos(meta).map(video=>({video,time:releaseTime(video.released)!})).sort((a,b)=>a.time-b.time);timelines.set(meta,slots);}
  return slots;
}
function lowerBound(a:Slot[],value:number){let l=0,r=a.length;while(l<r){const m=(l+r)>>>1;if(a[m].time<value)l=m+1;else r=m;}return l;}
export function calendarIndex(titles:Meta[],month:Date,now:number){
  const start=new Date(month.getFullYear(),month.getMonth(),1).getTime(),end=new Date(month.getFullYear(),month.getMonth()+1,1).getTime();
  const local=new Date(now),midnight=new Date(local.getFullYear(),local.getMonth(),local.getDate()).getTime();
  const events:{time:number;video:Video;day:number;meta:Meta}[]=[];
  const tracked=titles.map(meta=>{
    const slots=timeline(meta),last=slots[slots.length-1];
    let upcoming=lowerBound(slots,midnight);
    while(upcoming<slots.length&&slots[upcoming].time<now&&slots[upcoming].video.released?.includes('T'))upcoming++;
    const next=slots[upcoming];
    for(let i=lowerBound(slots,start);i<slots.length&&slots[i].time<end;i++){const slot=slots[i];events.push({...slot,day:new Date(slot.time).getDate(),meta});}
    return {meta,next:next?.video,nextTime:next?.time??Infinity,last:last?.video};
  }).sort((a,b)=>a.nextTime-b.nextTime);
  return {tracked,events:events.sort((a,b)=>a.time-b.time)};
}
