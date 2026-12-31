import {useEffect,useRef,useState,type KeyboardEvent} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,ChevronDown,RefreshCw,ArrowUpRight,Library,Clock3,Film} from 'lucide-react';
import {type Meta,calendarEvents,releaseRange,releaseTime,episodeLabel} from './media';
import PosterImage from './PosterImage';
import './calendar.css';

const mediaType=(meta:Meta)=>meta.category==='anime'||meta.type==='anime'?'Anime':meta.type==='movie'?'Movie':'Series';
const releaseDate=(value:string)=>new Date(releaseTime(value)!);
const time=(value:string)=>value.includes('T')?releaseDate(value).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}):'Time unknown';
const dateLabel=(date:Date)=>date.toLocaleDateString(undefined,{month:'short',day:'numeric',...(date.getFullYear()!==new Date().getFullYear()?{year:'numeric' as const}:{})});
function Artwork({meta}:{meta:Meta}){return <span className="cal-artwork"><Film size={18}/><PosterImage meta={meta}/></span>;}
export default function Calendar({library,syncing,onRefresh,onOpen,onDiscover}:{library:Meta[];syncing:boolean;onRefresh:()=>void;onOpen:(meta:Meta,videoId?:string)=>void;onDiscover:()=>void}){
  const today=new Date();
  const grid=useRef<HTMLDivElement>(null),focusDay=useRef<number|undefined>(undefined);
  const [month,setMonth]=useState(()=>new Date(today.getFullYear(),today.getMonth(),1));
  const [day,setDay]=useState<number|undefined>(today.getDate());
  const events=calendarEvents(library,month),count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate(),offset=(month.getDay()+6)%7;
  const trailing=(7-(offset+count)%7)%7,sameMonth=month.getFullYear()===today.getFullYear()&&month.getMonth()===today.getMonth();
  const tracked=library.map(meta=>({meta,...releaseRange(meta,today.getTime())})).sort((a,b)=>a.nextTime-b.nextTime);
  const upcoming=tracked.filter(item=>item.next),first=upcoming[0]?.next;
  const agenda=events.filter(event=>day===undefined||event.day===day);
  const selected=day===undefined?undefined:new Date(month.getFullYear(),month.getMonth(),day);
  const titleCount=new Set(events.map(event=>event.meta.type+':'+event.meta.id)).size;
  useEffect(()=>{if(focusDay.current){grid.current?.querySelector<HTMLButtonElement>('[data-calendar-day=\"'+focusDay.current+'\"]')?.focus();focusDay.current=undefined;}},[month]);
  const monthTitle=month.toLocaleDateString(undefined,{month:'long',year:'numeric'});
  function jump(date:Date,select=false){setMonth(new Date(date.getFullYear(),date.getMonth(),1));setDay(select?date.getDate():undefined);}
  function relative(date:Date){return date.toDateString()===today.toDateString()?'Today':dateLabel(date);}
  function navigateDay(event:KeyboardEvent<HTMLButtonElement>,current:number){
    const moves:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
    if(!(event.key in moves))return;event.preventDefault();const target=current+moves[event.key];
    if(target<1||target>count){const date=new Date(month.getFullYear(),month.getMonth(),target);focusDay.current=date.getDate();jump(date,true);return;}
    setDay(target);event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[data-calendar-day="'+target+'"]')?.focus();
  }
  return <div className="watch-calendar">
    <div className="cal-heading"><h1>Calendar</h1>{library.length>0&&<button className="button secondary cal-refresh" aria-label={syncing?'Updating release dates':'Refresh dates'} onClick={onRefresh} disabled={syncing||!library.length}><RefreshCw size={16} className={syncing?'spin':''}/><span>{syncing?'Updating dates…':'Refresh dates'}</span></button>}</div>
    {upcoming.length>0&&<section className="cal-coming" aria-label="Upcoming releases"><div className="cal-section-heading"><h2>Coming up</h2><button className="cal-text-action" onClick={()=>jump(releaseDate(first!.released!),true)}>Next release <ArrowUpRight size={14}/></button></div><div className="cal-upcoming-list">{upcoming.slice(0,3).map(({meta,next})=><button className="cal-upcoming" key={meta.type+':'+meta.id} onClick={()=>jump(releaseDate(next!.released!),true)} aria-label={'Show '+meta.name+' release on '+dateLabel(releaseDate(next!.released!))}><Artwork meta={meta}/><span className="cal-upcoming-copy"><span className="cal-upcoming-date">{relative(releaseDate(next!.released!))}{next!.released!.includes('T')&&<span>{time(next!.released!)}</span>}</span><strong>{meta.name}</strong><small>{mediaType(meta)} · {episodeLabel(meta,next!)}</small></span><ChevronRight size={16}/></button>)}</div></section>}
    {!library.length?<div className="empty-state"><CalendarDays size={38}/><h3>No releases to show yet</h3><p>Save a movie, series, or anime and its release dates appear here.</p><button className="button primary" onClick={onDiscover}>Discover titles <ArrowUpRight size={15}/></button></div>:<>
    <section className="cal-month" aria-label="Release calendar">
      <div className="cal-month-toolbar"><div><h2>{monthTitle}</h2><p>{events.length} {events.length===1?'release':'releases'}<span>·</span>{titleCount} {titleCount===1?'title':'titles'} this month</p></div><div className="cal-month-controls"><input type="month" aria-label="Jump to month" value={month.getFullYear()+'-'+String(month.getMonth()+1).padStart(2,'0')} onChange={event=>{if(event.target.value){const [year,number]=event.target.value.split('-').map(Number);jump(new Date(year,number-1,1));}}}/><button className="button quiet" onClick={()=>jump(new Date(),true)}>Today</button><div className="cal-month-arrows"><button className="icon-button" aria-label="Previous month" onClick={()=>jump(new Date(month.getFullYear(),month.getMonth()-1,1))}><ChevronLeft size={19}/></button><button className="icon-button" aria-label="Next month" onClick={()=>jump(new Date(month.getFullYear(),month.getMonth()+1,1))}><ChevronRight size={19}/></button></div></div></div>
      <div className="cal-workspace"><div className="cal-month-view"><div className="cal-grid" ref={grid} role="group" aria-label={monthTitle+' release days'}>
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(name=><div className="cal-weekday" key={name} aria-hidden="true">{name}</div>)}
        {Array.from({length:offset},(_,index)=><div className="cal-day cal-blank" aria-hidden="true" key={'before'+index}/>)}
        {Array.from({length:count},(_,index)=>{const number=index+1,isToday=sameMonth&&number===today.getDate(),releases=events.filter(event=>event.day===number),date=new Date(month.getFullYear(),month.getMonth(),number),weekend=date.getDay()===0||date.getDay()===6;return <button className={'cal-day'+(weekend?' cal-weekend':'')+(isToday?' cal-today':'')+(day===number?' cal-selected':'')} key={number} data-calendar-day={number} tabIndex={day===number||(day===undefined&&number===(sameMonth?today.getDate():1))?0:-1} aria-current={isToday?'date':undefined} aria-pressed={day===number} aria-label={date.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'})+', '+releases.length+' '+(releases.length===1?'release':'releases')} onClick={()=>setDay(number)} onKeyDown={event=>navigateDay(event,number)}><span className="cal-day-top"><span className="cal-day-number">{number}</span>{releases.length>0&&<span className="cal-day-count">{releases.length}</span>}</span><span className="cal-day-events">{releases.slice(0,2).map(event=><span className="cal-event" key={event.meta.id+':'+event.video.id} title={event.meta.name+' · '+episodeLabel(event.meta,event.video)}><Artwork meta={event.meta}/><span className="cal-event-copy"><span>{event.meta.name}</span><small>{episodeLabel(event.meta,event.video)}</small></span></span>)}{releases.length>2&&<span className="cal-more">+{releases.length-2} more</span>}</span>{releases.length>0&&<span className="cal-day-dots" aria-hidden="true">{releases.slice(0,3).map((_,i)=><i key={i}/>)}</span>}</button>;})}
        {Array.from({length:trailing},(_,index)=><div className="cal-day cal-blank" aria-hidden="true" key={'after'+index}/>)}
      </div><div className="cal-grid-note"><span><i/> Today</span><span><Clock3 size={13}/> Your local time</span></div></div>
      <aside className="cal-agenda" aria-label="Release agenda"><div className="cal-agenda-heading"><div><h3>{selected?(sameMonth&&day===today.getDate()?'Today':selected.toLocaleDateString(undefined,{weekday:'long'})):'This month'}</h3><p>{selected?selected.toLocaleDateString(undefined,{month:'long',day:'numeric'}):monthTitle}<span>·</span>{agenda.length} {agenda.length===1?'release':'releases'}</p></div>{day!==undefined&&<button className="cal-text-action" onClick={()=>setDay(undefined)}>View month</button>}</div>
        <div className="cal-agenda-list" aria-live="polite">{agenda.map((event,index)=>{const showDate=day===undefined&&(index===0||agenda[index-1].day!==event.day);return <div key={event.meta.type+':'+event.meta.id+':'+event.video.id}>{showDate&&<div className="cal-agenda-date">{new Date(month.getFullYear(),month.getMonth(),event.day).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}</div>}<button className="cal-agenda-item" onClick={()=>onOpen(event.meta,event.video.id)}><Artwork meta={event.meta}/><span className="cal-agenda-copy"><strong>{event.meta.name}</strong><span>{mediaType(event.meta)} · {episodeLabel(event.meta,event.video)}</span>{event.meta.type!=='movie'&&<small>{event.video.title||event.video.name||'Episode'}</small>}<span className="cal-agenda-time"><Clock3 size={12}/>{time(event.video.released!)}{event.time<today.getTime()&&<small>Released</small>}</span></span><ChevronRight size={15}/></button></div>;})}
        {!agenda.length&&<div className="cal-agenda-empty">
          <CalendarDays size={24}/>
          <h4>{events.length&&selected?'No releases this day':'No releases this month'}</h4>
          <p>{events.length&&selected?'View the month to see your other release dates.':library.length?'New dates for your saved titles will appear here when announced.':'Save a title to follow its release dates here.'}</p>
          {events.length&&selected?<button className="cal-text-action" onClick={()=>setDay(undefined)}>See this month <ChevronRight size={14}/></button>
            :first?<button className="cal-text-action" onClick={()=>jump(releaseDate(first.released!),true)}>Go to next release <ChevronRight size={14}/></button>
            :!library.length?<button className="cal-text-action" onClick={onDiscover}>Discover titles <ChevronRight size={14}/></button>:null}
        </div>}
        </div>
      </aside></div>
    </section>
    {!!library.length&&<details className="cal-tracking"><summary><span><h2>Tracked titles</h2><small>{library.length} in your library · {upcoming.length} with upcoming dates</small></span><ChevronDown size={19}/></summary><div className="cal-tracked-list">{tracked.map(({meta,next,last})=>{return <div className="cal-tracked-title" key={meta.type+':'+meta.id}><button className="cal-tracked-name" onClick={()=>onOpen(meta)}><Artwork meta={meta}/><span><strong>{meta.name}</strong><small>{mediaType(meta)}{next?' · '+episodeLabel(meta,next):''}</small></span></button><div className="cal-tracked-date">{next?<><button className="cal-text-action" onClick={()=>jump(releaseDate(next.released!),true)}>{dateLabel(releaseDate(next.released!))}<ArrowUpRight size={13}/></button><small>{time(next.released!)}{next.released!.includes('T')&&' · local time'}</small></>:<><span>{meta.type==='movie'&&last?'Released '+dateLabel(releaseDate(last.released!)):meta.metadataError?'Update unavailable':!meta.metadataFetchedAt&&syncing?'Loading release dates…':'Date not announced'}</span><small>{meta.metadataError||(meta.type==='movie'&&last?'Original release date':last?'Latest known: '+dateLabel(releaseDate(last.released!)):'Waiting for a published release date')}</small></>}</div></div>;})}</div></details>}
    <p className="cal-provider-note">Dates come from your metadata providers and use your device’s timezone. Schedules can change; unannounced dates are never estimated.</p>
    </>}
  </div>;
}
