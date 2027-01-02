import {useEffect,useMemo,useRef,useState,type CSSProperties,type KeyboardEvent} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,ChevronDown,RefreshCw,ArrowUpRight,Clock3,Film,ListVideo,X} from 'lucide-react';
import {type Meta,type Video,releaseTime,episodeLabel} from './media';
import {backdropSources,posterSources} from './poster-artwork';
import PosterImage,{ArtImage} from './PosterImage';
import {calendarIndex} from './calendar-index';
import type {ScanState} from './calendar-tracking';
import './calendar.css';

const mediaType=(meta:Meta)=>meta.category==='anime'||meta.type==='anime'?'Anime':meta.type==='movie'?'Movie':'Series';
const releaseDate=(value:string)=>new Date(releaseTime(value)!);
const time=(value:string)=>value.includes('T')?releaseDate(value).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}):'Time unknown';
const dateLabel=(date:Date)=>date.toLocaleDateString(undefined,{month:'short',day:'numeric',...(date.getFullYear()!==new Date().getFullYear()?{year:'numeric' as const}:{})});
function Artwork({meta}:{meta:Meta}){return <span className="cal-artwork"><Film size={18}/><PosterImage meta={meta}/></span>;}
function Landscape({meta}:{meta:Meta}){
  return <span className="cal-landscape" aria-hidden="true">
    <ArtImage sources={[...backdropSources(meta,'small'),...posterSources(meta)]}/>
  </span>;
}
const releaseKind=(meta:Meta,video:Video)=>
  meta.type==='movie'?'Movie release':mediaType(meta)+' · '+episodeLabel(meta,video);
function MonthPicker({month,onChange}:{month:Date;onChange:(date:Date)=>void}){
  const [year,setYear]=useState(month.getFullYear());
  const [open,setOpen]=useState(false);
  const picker=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const dismiss=(event:Event)=>{
      if(!picker.current?.contains(event.target as Node))setOpen(false);
    };
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('focusin',dismiss);
    return ()=>{
      document.removeEventListener('pointerdown',dismiss);
      document.removeEventListener('focusin',dismiss);
    };
  },[open]);
  function close(){setOpen(false);trigger.current?.focus({preventScroll:true});}
  return <div ref={picker} className="cal-month-picker" onKeyDown={event=>{
    if(open&&event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
  }}>
    <h2><button type="button" className="cal-month-trigger" ref={trigger}
      title="Jump to month" aria-expanded={open} onClick={()=>{setYear(month.getFullYear());setOpen(!open);}}>
      {month.toLocaleDateString(undefined,{month:'long',year:'numeric'})}
      <ChevronDown size={17} aria-hidden="true"/>
    </button></h2>
    {open&&<div className="cal-month-options" role="group" aria-label="Jump to month">
      <div className="cal-year">
        <button type="button" disabled={year<=100} aria-label="Previous year" onClick={()=>setYear(year-1)}><ChevronLeft size={17}/></button>
        <strong aria-live="polite">{year}</strong>
        <button type="button" disabled={year>=9999} aria-label="Next year" onClick={()=>setYear(year+1)}><ChevronRight size={17}/></button>
      </div>
      <div className="cal-months">
        {Array.from({length:12},(_,i)=>{
          const date=new Date(year,i,1);
          return <button type="button" key={i} aria-pressed={month.getTime()===date.getTime()}
            aria-label={date.toLocaleDateString(undefined,{month:'long',year:'numeric'})}
            onClick={()=>{onChange(date);close();}}>
            {date.toLocaleDateString(undefined,{month:'short'})}
          </button>;
        })}
      </div>
    </div>}
  </div>;
}
export default function Calendar({library,syncing,onRefresh,onOpen,onDiscover,scanStatus}:{library:Meta[];syncing:boolean;scanStatus?:ScanState;onRefresh:()=>void;onOpen:(meta:Meta,videoId?:string)=>void;onDiscover:()=>void}){
  const today=new Date();
  const grid=useRef<HTMLDivElement>(null),focusDay=useRef<number|undefined>(undefined);
  const tracking=useRef<HTMLDialogElement>(null);
  const [showTitles,setShowTitles]=useState(false);
  const [scope,setScope]=useState<'all'|'upcoming'>('all'),[visible,setVisible]=useState(40);
  function openTracking(filter:'all'|'upcoming'){setScope(filter);setVisible(40);setShowTitles(true);tracking.current?.showModal();}
  const agendaList=useRef<HTMLDivElement>(null);
  const [month,setMonth]=useState(()=>new Date(today.getFullYear(),today.getMonth(),1));
  const [day,setDay]=useState<number|undefined>(today.getDate());
  const minute=Math.floor(today.getTime()/60000);
  const {events,tracked}=useMemo(()=>calendarIndex(library,month,Date.now()),[library,month,minute]);
  const count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate(),offset=(month.getDay()+6)%7;
  const weeks=Math.ceil((offset+count)/7);
  const trailing=(7-(offset+count)%7)%7,sameMonth=month.getFullYear()===today.getFullYear()&&month.getMonth()===today.getMonth();
  const upcoming=tracked.filter(item=>item.next),first=upcoming[0]?.next;
  const list=scope==='upcoming'?upcoming:tracked;
  const unavailable=library.filter(m=>!!m.metadataError).length;
  const pending=library.filter(m=>!m.metadataError&&(!m.metadataFetchedAt||m.metadataPartial)).length;
  const noDate=tracked.filter(({meta,next})=>!next&&meta.metadataFetchedAt&&!meta.metadataError&&!meta.metadataPartial).length;
  const status=scanStatus==='offline'?'Offline · showing known dates':scanStatus==='paused'?'Provider errors · date checks resume automatically':scanStatus==='hidden'?'Date checks paused while hidden':syncing?'Checking release dates…':undefined;
  const agenda=events.filter(event=>day===undefined||event.day===day);
  useEffect(()=>{if(agendaList.current)agendaList.current.scrollTop=0;},[month,day]);
  const selected=day===undefined?undefined:new Date(month.getFullYear(),month.getMonth(),day);
  const titleCount=new Set(events.map(event=>event.meta.type+':'+event.meta.id)).size;
  useEffect(()=>{if(focusDay.current){grid.current?.querySelector<HTMLButtonElement>('[data-calendar-day=\"'+focusDay.current+'\"]')?.focus();focusDay.current=undefined;}},[month]);
  const monthTitle=month.toLocaleDateString(undefined,{month:'long',year:'numeric'});
  function jump(date:Date,select=false){setMonth(new Date(date.getFullYear(),date.getMonth(),1));setDay(select?date.getDate():undefined);}
  function revealAgenda(){
    requestAnimationFrame(()=>{
      const section=agendaList.current?.parentElement;
      if(!section)return;
      const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
      const row=section.querySelector('.cal-agenda-item,.cal-agenda-empty')??section;
      row.scrollIntoView({block:'nearest',behavior});
    });
  }
  function reveal(date:Date){
    jump(date,true);
    requestAnimationFrame(()=>{
      const target=grid.current?.querySelector<HTMLButtonElement>('[data-calendar-day="'+date.getDate()+'"]');
      target?.focus({preventScroll:true});
      const small=matchMedia('(max-width:760px)').matches;
      if(small)revealAgenda();
      else target?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    });
  }
  function relative(date:Date){
    const tomorrow=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1);
    return date.toDateString()===today.toDateString()?'Today':date.toDateString()===tomorrow.toDateString()?'Tomorrow':dateLabel(date);
  }
  function navigateDay(event:KeyboardEvent<HTMLButtonElement>,current:number){
    const moves:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
    if(!(event.key in moves))return;event.preventDefault();const target=current+moves[event.key];
    if(target<1||target>count){const date=new Date(month.getFullYear(),month.getMonth(),target);focusDay.current=date.getDate();jump(date,true);return;}
    setDay(target);event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[data-calendar-day="'+target+'"]')?.focus();
  }
  return <div className="watch-calendar" style={{'--weeks':weeks} as CSSProperties}>
    <div className="cal-heading">
      <div><h1>Calendar</h1>{!!library.length&&<p className="cal-coverage">{library.length} tracked · <button type="button" className="cal-count-link" aria-haspopup="dialog" onClick={()=>openTracking('upcoming')}>{upcoming.length} with upcoming dates</button>{status&&<span> · {status}</span>}</p>}</div>
      {!!library.length&&<div className="cal-actions">
        <button className="button secondary" aria-haspopup="dialog" aria-label="Tracked titles" onClick={()=>openTracking('all')}>
          <ListVideo size={18}/><span>Tracked titles</span>
        </button>
        <button className="button secondary cal-refresh" aria-label={syncing?'Updating release dates':'Refresh dates'} onClick={onRefresh} disabled={syncing||scanStatus==='offline'}>
          <RefreshCw size={16} className={syncing?'spin':''}/><span>{syncing?'Updating dates…':'Refresh dates'}</span>
        </button>
      </div>}
    </div>
    {upcoming.length>0&&<section className="cal-coming" aria-label="Upcoming releases">
      <div className="cal-upcoming-list">{upcoming.slice(0,3).map(({meta,next})=>{
        const date=releaseDate(next!.released!);
        return <button className="cal-upcoming" key={meta.type+':'+meta.id} onClick={()=>reveal(date)}
          aria-label={'Show '+meta.name+' release on '+dateLabel(date)+', '+time(next!.released!)}>
          <Landscape meta={meta}/>
          <span className="cal-upcoming-date">{relative(date)}{next!.released!.includes('T')&&<span>{time(next!.released!)}</span>}</span>
          <span className="cal-upcoming-copy"><strong>{meta.name}</strong><small>{releaseKind(meta,next!)}</small></span>
          <ChevronRight size={18} aria-hidden="true"/>
        </button>;
      })}</div>
    </section>}
    {!library.length?<div className="empty-state"><CalendarDays size={38}/><h3>No releases to show yet</h3><p>Save or watch a title, or import your Trakt library, to follow its published release dates.</p><button className="button primary" onClick={onDiscover}>Discover titles <ArrowUpRight size={15}/></button></div>:<>
    <section className="cal-month" aria-label="Release calendar">
      <div className="cal-month-toolbar">
        <div>
          <MonthPicker month={month} onChange={jump}/>
          <p>{events.length} {events.length===1?'release':'releases'}<span>·</span>{titleCount} {titleCount===1?'title':'titles'}</p>
        </div>
        <div className="cal-month-controls">
          <button className="button quiet" onClick={()=>jump(new Date(),true)}>Today</button>
          <div className="cal-month-arrows">
            <button className="icon-button" aria-label="Previous month" onClick={()=>jump(new Date(month.getFullYear(),month.getMonth()-1,1))}><ChevronLeft size={18}/></button>
            <button className="icon-button" aria-label="Next month" onClick={()=>jump(new Date(month.getFullYear(),month.getMonth()+1,1))}><ChevronRight size={18}/></button>
          </div>
        </div>
      </div>
      <div className="cal-workspace"><div className="cal-month-view"><div className="cal-grid" ref={grid} role="group" aria-label={monthTitle+' release days'}>
        {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(name=><div className="cal-weekday" key={name} aria-hidden="true">{name}</div>)}
        {Array.from({length:offset},(_,index)=><div className="cal-day cal-blank" aria-hidden="true" key={'before'+index}/>)}
        {Array.from({length:count},(_,index)=>{
          const number=index+1,date=new Date(month.getFullYear(),month.getMonth(),number);
          const isToday=sameMonth&&number===today.getDate(),weekend=date.getDay()===0||date.getDay()===6;
          const releases=events.filter(event=>event.day===number),feature=releases[0],multiple=releases.length>1;
          const summary=releases.map(event=>event.meta.name+' · '+episodeLabel(event.meta,event.video)).join('\n');
          return <button className={'cal-day'+(weekend?' cal-weekend':'')+(isToday?' cal-today':'')+(day===number?' cal-selected':'')+(feature?' has-release':'')+(multiple?' cal-day-multiple':'')}
            key={number} data-calendar-day={number} title={summary||undefined}
            tabIndex={day===number||(day===undefined&&number===(sameMonth?today.getDate():1))?0:-1}
            aria-current={isToday?'date':undefined} aria-pressed={day===number}
            aria-label={date.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'})+', '+releases.length+' '+(releases.length===1?'release':'releases')+(feature?', '+releases.map(event=>event.meta.name+' '+episodeLabel(event.meta,event.video)).join('; '):'')}
            onClick={()=>{setDay(number);if(matchMedia('(max-width:760px)').matches)revealAgenda();}}
            onKeyDown={event=>navigateDay(event,number)}>
            {feature&&!multiple&&<Landscape meta={feature.meta}/>}
            <span className="cal-day-top">
              <span className="cal-day-number">{number}</span>
              {multiple?<span className="cal-day-release-count">{releases.length} releases</span>
                :feature?.video.episode!=null&&<span className="cal-episode">E{feature.video.episode}</span>}
            </span>
            {feature&&<>
              {multiple?<span className={'cal-day-releases'+(releases.length>4?' cal-day-crowded':'')} data-release-count={releases.length} style={{'--release-rows':releases.length} as CSSProperties}>
                {releases.map(({meta,video})=><span className="cal-day-release" key={meta.type+':'+meta.id+':'+video.id}>
                  <Landscape meta={meta}/><strong>{meta.name}</strong>
                  {video.episode!=null&&<small>E{video.episode}</small>}
                </span>)}
              </span>:<span className="cal-event-copy">{feature.meta.name}</span>}
              <span className="cal-day-dots" aria-hidden="true">{releases.slice(0,3).map((_,i)=><i key={i}/>)}</span>
            </>}
          </button>;
        })}
        {Array.from({length:trailing},(_,index)=><div className="cal-day cal-blank" aria-hidden="true" key={'after'+index}/>)}
      </div></div>
      <aside className="cal-agenda" aria-label="Release agenda">
        <div className="cal-agenda-heading">
          <div>
            <h3>{selected?(sameMonth&&day===today.getDate()?'Today':selected.toLocaleDateString(undefined,{weekday:'long'})):'This month'}</h3>
            <p>{selected?selected.toLocaleDateString(undefined,{month:'long',day:'numeric'}):monthTitle}
              <span className="cal-agenda-count"> · {agenda.length} {agenda.length===1?'release':'releases'}</span>
            </p>
          </div>
          {day!==undefined&&<button className="cal-text-action" onClick={()=>setDay(undefined)}>View month</button>}
        </div>
        <div className="cal-agenda-scroll" ref={agendaList}><div className="cal-agenda-list" aria-live="polite">
          {agenda.map((event,index)=>{
            const showDate=day===undefined&&(index===0||agenda[index-1].day!==event.day);
            const {meta,video}=event;
            return <div key={meta.type+':'+meta.id+':'+video.id}>
              {showDate&&<div className="cal-agenda-date">
                {new Date(month.getFullYear(),month.getMonth(),event.day).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}
              </div>}
              <button className="cal-agenda-item" onClick={()=>onOpen(meta,video.id)}>
                <Artwork meta={meta}/>
                <span className="cal-agenda-copy">
                  <strong>{meta.name}</strong>
                  <span>{releaseKind(meta,video)}</span>
                  {meta.type!=='movie'&&<small>{video.title||video.name||'Episode'}</small>}
                  {(meta.type!=='movie'||video.released?.includes('T'))&&<span className="cal-agenda-time">
                    <Clock3 size={12}/>{time(video.released!)}{video.released?.includes('T')&&event.time<today.getTime()&&<small>Released</small>}
                  </span>}
                </span>
                <ChevronRight size={15}/>
              </button>
            </div>;
          })}
        {!agenda.length&&<div className="cal-agenda-empty">
          <CalendarDays size={24}/>
          <h4>{events.length&&selected?'No releases this day':'No releases this month'}</h4>
          <p>{events.length&&selected?'Select another date or view all releases this month.':library.length?'Only published dates from your tracked library appear here.':'Save a title to follow its release dates here.'}</p>
          {first?<button className="cal-text-action" onClick={()=>reveal(releaseDate(first.released!))}>Next release · {relative(releaseDate(first.released!))} <ChevronRight size={14}/></button>:null}
        </div>}
        </div></div>
      </aside></div>
    </section>
    <dialog className="cal-tracking" ref={tracking} aria-labelledby="tracking-title"
      onCancel={event=>{event.preventDefault();tracking.current?.close();}}
      onClose={()=>setShowTitles(false)} onClick={event=>{if(event.target===event.currentTarget)tracking.current?.close();}}>
      <div>
        <header><div><h2 id="tracking-title">{scope==='upcoming'?'All upcoming titles':'Tracked titles'}</h2>
          <p>{library.length} tracked · {upcoming.length} with upcoming dates</p></div>
          <button autoFocus className="icon-button" aria-label="Close tracked titles" onClick={()=>tracking.current?.close()}><X size={20}/></button>
        </header>
        <p className="cal-provider-note">Next published release per title, across all months. Times are local. Only confirmed dates appear in the calendar.<br/>{noDate} with no future date reported · {pending} pending or partial · {unavailable} unavailable</p>
        <div className="cal-list-filters"><button type="button" aria-pressed={scope==='all'} onClick={()=>{setScope('all');setVisible(40);}}>All tracked ({tracked.length})</button><button type="button" aria-pressed={scope==='upcoming'} onClick={()=>{setScope('upcoming');setVisible(40);}}>Upcoming ({upcoming.length})</button></div>
        {scope==='upcoming'&&!upcoming.length&&<p>No confirmed upcoming dates yet.</p>}
        <div className="cal-tracked-list">{showTitles&&list.slice(0,visible).map(({meta,next,last})=>
          <div className="cal-tracked-title" key={meta.type+':'+meta.id}>
            <button className="cal-tracked-name" onClick={()=>{tracking.current?.close();onOpen(meta);}}>
              <Artwork meta={meta}/><span><strong>{meta.name}</strong><small>{next?releaseKind(meta,next):mediaType(meta)}</small></span>
            </button>
            <div className="cal-tracked-date">{next?<><button className="cal-text-action"
              onClick={()=>{tracking.current?.close();reveal(releaseDate(next.released!));}}>
              {dateLabel(releaseDate(next.released!))}<ArrowUpRight size={13}/>
            </button>
            {next.released?.includes('T')&&<small>{time(next.released)} · local time</small>}</>:<>
              <span>{meta.type==='movie'&&last?'Released '+dateLabel(releaseDate(last.released!)):meta.metadataError?'Update unavailable':!meta.metadataFetchedAt?'Not checked yet':meta.metadataPartial?'Partial schedule':'No upcoming date reported'}</span>
              <small>{meta.metadataError||(meta.type==='movie'&&last?'Original release date':last?'Latest known: '+dateLabel(releaseDate(last.released!)):'Waiting for a published release date')}</small>
            </>}</div>
          </div>)}
        </div>
        {showTitles&&visible<list.length&&<button type="button" className="button secondary" onClick={()=>setVisible(n=>n+40)}>Show more ({list.length-visible} remaining)</button>}
      </div>
    </dialog>
    </>}
  </div>;
}
