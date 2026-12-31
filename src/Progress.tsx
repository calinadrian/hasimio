import {useEffect,useMemo,useState,type CSSProperties} from 'react';
import {BarChart3,Check,ArrowDownWideNarrow,CircleCheck,Clapperboard,Clock3,Film,Flame,ListVideo,LoaderCircle,Play,RefreshCw,Search,Tv,X,type LucideIcon} from 'lucide-react';
import {type Meta} from './media';
import TVTimeImport from './TVTimeImport';
import PosterImage,{ArtImage} from './PosterImage';
import {FeatureHorizon} from './Poster';
import {backdropSources,posterSources} from './poster-artwork';
import {type ProgressMap} from './playback-progress';
import {activityCalendar,activityFacts,progressSummary,type ActivityCell,type MediaProgress,type ProgressSummary,type UpNext} from './progress-summary';
import {matchesTitle} from './english-meta';
import {formatWatchTime} from './watch-time';
import PagedCollection from './PagedCollection';
import './progress.css';

const number=(value:number)=>value.toLocaleString();
const plural=(count:number,one:string,many:string)=>`${number(count)} ${count===1?one:many}`;
const isAnime=(item:MediaProgress)=>item.meta.category==='anime'||item.meta.type==='anime'||item.meta.id.startsWith('kitsu:');
function when(value:number){
  const date=new Date(value),today=new Date();
  if(date.toDateString()===today.toDateString())return 'Today';
  const yesterday=new Date(today);yesterday.setDate(today.getDate()-1);
  if(date.toDateString()===yesterday.toDateString())return 'Yesterday';
  return date.toLocaleDateString(undefined,{month:'short',day:'numeric',...(date.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})});
}
/** A weekday date, with the year only when it is not this year. */
const longDate=(time:number)=>{
  const date=new Date(time);
  return date.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',...(date.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})});
};

/** An element (attach with the returned ref) and its width, kept current as the layout changes. */
function useWidth<T extends HTMLElement>(){
  const [element,setElement]=useState<T|null>(null),[width,setWidth]=useState(0);
  useEffect(()=>{
    if(!element)return;
    const measure=()=>setWidth(element.getBoundingClientRect().width);
    measure();const observer=new ResizeObserver(measure);observer.observe(element);
    return()=>observer.disconnect();
  },[element]);
  return {ref:setElement,element,width};
}
function Artwork({meta,named=false}:{meta:Meta;named?:boolean}){
  return <span className="progress-artwork"><span className="progress-artwork-fallback" aria-hidden="true"><Film size={22}/>{named&&<b>{meta.name}</b>}</span><PosterImage meta={meta}/></span>;
}
/** Time watched with its units set smaller than the numbers: 5d 17h 35m. */
function Duration({seconds}:{seconds:number}){
  const text=formatWatchTime(seconds),parts=[...text.matchAll(/(\d+)([a-z]+)/g)];
  return parts.length?<>{parts.map(([,value,unit],index)=><span key={unit}>{index?' ':''}{value}<small>{unit}</small></span>)}</>:<>{text}</>;
}

function Hero({summary,stats}:{summary:ProgressSummary;stats:{label:string;value:string;icon:LucideIcon}[]}){
  const last=summary.recent[0];
  return <section className="progress-hero" aria-label="Your totals" title={last?`Last watched · ${last.meta.name}`:undefined}>
    {last&&<div className="progress-hero-art" aria-hidden="true"><FeatureHorizon meta={last.meta}/><ArtImage sources={[...backdropSources(last.meta),...posterSources(last.meta)]} loading="eager"/></div>}
    <div className="progress-hero-content">
      <article className="progress-stat progress-stat-lead"><span><Clock3 size={16} aria-hidden="true"/>Time watched</span><strong><Duration seconds={summary.watchTime}/></strong></article>
      <div className={'progress-stats'+(summary.seriesStarted?'':' movies-only')}>{stats.map(({label,value,icon:Icon})=><article className="progress-stat" key={label}>
        <span><Icon size={16} aria-hidden="true"/>{label}</span><strong>{value}</strong>
      </article>)}</div>
    </div>
  </section>;
}

function UpNextCard({item,onOpen}:{item:UpNext;onOpen:(meta:Meta)=>void}){
  const status=item.resume!==undefined?<><b>Resume {item.label}</b> · {item.resume}% watched</>:item.airs?<><b>{item.label}</b> · airs {longDate(item.airs)}</>:<><b>{item.fresh?'New':'Next'}: {item.label}</b>{item.video.title&&!/^Episode #?[\d.]+$/i.test(item.video.title)?` · ${item.video.title}`:''}</>;
  return <button type="button" className={'progress-upnext-card'+(item.airs?' is-upcoming':'')} onClick={()=>onOpen(item.meta)}>
    <span className="progress-upnext-art" aria-hidden="true"><Film size={28}/><ArtImage sources={[...backdropSources(item.meta),...posterSources(item.meta)]}/></span>
    <span className="progress-upnext-play" aria-hidden="true"><Play size={18} fill="currentColor"/></span>
    <span className="progress-upnext-text">
      <strong>{item.meta.name}</strong>
      <small>{status}</small>
      <span className="progress-upnext-meter"><span className="progress-upnext-track" role="progressbar" aria-label={item.meta.name+' watched'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.percent}><span style={{width:item.percent+'%'}}/></span><span>{item.watched} of {item.total}</span></span>
    </span>
  </button>;
}

function Heatmap({summary}:{summary:ProgressSummary}){
  const {ref,element:frame,width}=useWidth<HTMLDivElement>();
  // A year when it fits with readable squares; half a year on narrow screens.
  const weeks=width&&width<620?26:53;
  const calendar=useMemo(()=>activityCalendar(summary.activity,Date.now(),weeks),[summary.activity,weeks]);
  const [tip,setTip]=useState<{cell:ActivityCell;left:number;top:number}>();
  const cells=calendar.columns.flat();
  const span=weeks===53?'the last year':'the last six months';
  return <div className="progress-heatmap" ref={ref} style={{'--weeks':weeks} as CSSProperties}
    onMouseLeave={()=>setTip(undefined)}
    onMouseOver={event=>{
      const target=(event.target as HTMLElement).closest<HTMLElement>('[data-cell]');
      const cell=target?cells[Number(target.dataset.cell)]:undefined;
      if(!target||!cell||!frame){setTip(undefined);return;}
      const box=target.getBoundingClientRect(),outer=frame.getBoundingClientRect();
      // Kept within the panel at either end of the year.
      setTip({cell,left:Math.min(Math.max(box.left-outer.left+box.width/2,80),outer.width-80),top:box.top-outer.top});
    }}>
    <div className="progress-heatmap-months" aria-hidden="true">{calendar.months.map(month=><span key={month.column} style={{gridColumn:month.column+1}}>{month.label}</span>)}</div>
    <div className="progress-heatmap-body">
      <div className="progress-heatmap-days" aria-hidden="true"><span/><span>Mon</span><span/><span>Wed</span><span/><span>Fri</span><span/></div>
      <div className="progress-heatmap-grid" role="img" aria-label={`${plural(calendar.total,'title','titles')} watched on ${plural(calendar.activeDays,'day','days')} in ${span}`}>
        {cells.map((cell,index)=>cell?<span key={cell.date} data-cell={index} className={'is-level-'+cell.level}/>:<span key={'empty'+index} className="is-future"/>)}
      </div>
    </div>
    {tip&&<span className="progress-heatmap-tip" role="presentation" style={{left:tip.left,top:tip.top}}><b>{tip.cell.count?`${number(tip.cell.count)} watched · ${formatWatchTime(tip.cell.seconds)}`:'Nothing watched'}</b>{longDate(tip.cell.time)}</span>}
  </div>;
}

function Activity({summary,mode}:{summary:ProgressSummary;mode:'both'|'activity'|'genres'}){
  const facts=useMemo(()=>activityFacts(summary.activity),[summary.activity]);
  const genres=summary.genres.slice(0,5),top=genres[0]?.seconds??0;
  return <div className={'progress-insights'+(genres.length&&mode==='both'?'':' is-single')}>
    {mode!=='genres'&&<section className="progress-panel progress-activity-panel" aria-label="Activity">
      <div className="progress-panel-heading"><h2>Activity</h2><span className="progress-legend" aria-hidden="true">Less<i className="is-level-0"/><i className="is-level-1"/><i className="is-level-2"/><i className="is-level-3"/><i className="is-level-4"/>More</span></div>
      <Heatmap summary={summary}/>
      <dl className="progress-facts">
        <div><dt>Last 7 days</dt><dd>{plural(facts.weekCount,'title','titles')}<small>{facts.weekSeconds?formatWatchTime(facts.weekSeconds):'Nothing yet'}</small></dd></div>
        <div><dt>Current streak</dt><dd>{facts.currentStreak>1&&<Flame size={18} aria-hidden="true"/>}{plural(facts.currentStreak,'day','days')}</dd></div>
        <div><dt>Longest streak</dt><dd>{plural(facts.longestStreak,'day','days')}</dd></div>
      </dl>
    </section>}
    {mode!=='activity'&&genres.length>0&&<section className="progress-panel progress-genres" aria-label="Top genres">
      <div className="progress-panel-heading"><h2>Top genres</h2><span>By time watched</span></div>
      <ol>{genres.map(item=><li key={item.genre}><span>{item.genre}</span><span className="progress-genre-bar" aria-hidden="true"><span style={{width:Math.max(4,Math.round(item.seconds/top*100))+'%'}}/></span><span>{formatWatchTime(item.seconds)}</span></li>)}</ol>
    </section>}
  </div>;
}

function SeriesCard({item,onOpen}:{item:MediaProgress;onOpen:(meta:Meta)=>void}){
  const known=item.total>0;
  return <button type="button" className={'progress-row'+(item.finished?' is-finished':'')} onClick={()=>onOpen(item.meta)}>
    <span className="progress-poster">
      <Artwork meta={item.meta} named/>
      {item.finished&&<span className="progress-row-state is-finished"><Check size={13} strokeWidth={3}/>Finished</span>}
      {known&&<span className="progress-row-track" role="progressbar" aria-label={item.meta.name+' watched'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.percent}><span style={{width:item.percent+'%'}}/></span>}
    </span>
    <span className="progress-row-text">
      <strong>{item.meta.name}</strong>
      <small><span title={known?undefined:'Episode total unavailable'} className={known?undefined:'progress-unknown'}>{known?<><span className="episode-long">{number(item.watched)} of {number(item.total)} episodes</span><span className="episode-short">{number(item.watched)} / {number(item.total)} ep.</span></>:plural(item.watched,'episode','episodes')+' watched'}</span>{known&&!item.finished&&<span className="progress-row-state">{item.percent}%</span>}</small>
    </span>
  </button>;
}
function MovieCard({item,onOpen}:{item:MediaProgress;onOpen:(meta:Meta)=>void}){
  const watched=when(item.lastUpdated);
  return <button type="button" className="progress-movie" onClick={()=>onOpen(item.meta)}>
    <span className="progress-poster">
      <Artwork meta={item.meta} named/>
      {!item.finished&&item.percent>0&&<span className="progress-row-track" role="progressbar" aria-label={item.meta.name+' watched'} aria-valuenow={item.percent}>
        <span style={{width:item.percent+'%'}}/>
      </span>}
    </span>
    <span className="progress-row-text"><strong>{item.meta.name}</strong>
      <small>{item.finished?'Watched '+(/^[A-Z][a-z]+day$/.test(watched)?watched.toLowerCase():watched):item.percent?item.percent+'% watched':'In progress'}</small>
    </span>
  </button>;
}
export default function Progress({history,titles,onOpen,onDiscover,loading=false,onRefresh,searchQuery,onSearchChange,onImported}:{history:ProgressMap;titles:Meta[];onImported:(titles:Meta[],message:string)=>void;onOpen:(meta:Meta)=>void;onDiscover:()=>void;loading?:boolean;onRefresh?:()=>void;searchQuery?:string;onSearchChange?:(value:string)=>void}){
  const summary=useMemo(()=>progressSummary(history,titles),[history,titles]);
  type Category='TV Series'|'Anime'|'Movies'|'Up next';
  const [chosen,setView]=useState<Category>();
  const view:Category=chosen??(summary.series.some(item=>!isAnime(item))?'TV Series':summary.series.length?'Anime':'Movies');
  const [panel,setPanel]=useState<'titles'|'activity'|'genres'|'recent'>('titles');
  const {ref:pageRef,width}=useWidth<HTMLElement>();
  const compactActivity=width>0&&width<=570&&summary.genres.length>0;
  const [queryInput,setQueryInput]=useState('');
  const [filter,setFilter]=useState('All'),[sort,setSort]=useState('recent');
  const query=searchQuery??queryInput;
  const changeQuery=(value:string)=>{if(onSearchChange)onSearchChange(value);else setQueryInput(value);};
  const search=query.trim().toLocaleLowerCase();
  const matches=(item:{meta:Meta})=>matchesTitle(item.meta,search);
  const empty=!summary.seriesStarted&&!summary.moviesWatched&&!summary.recent.length;
  const tracked=summary.titlesTracked;
  const series=summary.series.filter(matches);
  const titlesByType={
    'TV Series':series.filter(item=>!isAnime(item)),
    'Anime':series.filter(isAnime),
    'Movies':[...summary.unfinishedMovies,...summary.movies].filter(matches),
  };
  const upNext=summary.upNext.filter(matches);
  const categories=[...Object.keys(titlesByType),'Up next'] as (typeof view)[];
  const countFor=(key:typeof view)=>key==='Up next'?upNext.length:titlesByType[key].length;
  // Search every section, including movies, and reveal matches when the current tab has none.
  const current=search&&!countFor(view)?categories.find(countFor)??view:view;
  const activePanel=search?'titles':panel==='genres'&&!compactActivity?'activity':panel;
  const selected=current==='Up next'?[]:titlesByType[current];
  const unknown=selected.filter(item=>!item.total).length;
  const shown=selected.filter(item=>filter==='All'||(filter==='Finished'?item.finished:!item.finished))
    .sort((a,b)=>sort==='name'?a.meta.name.localeCompare(b.meta.name):sort==='completion'?b.percent-a.percent:b.lastUpdated-a.lastUpdated);
  const movies=current==='Movies';
  const label=movies?'movies':'series';
  const viewKey=JSON.stringify([current,filter,sort,search]);
  const choose=(next:typeof view)=>{setView(next);setFilter('All');};
  const stats=summary.seriesStarted?[
    {label:'Episodes watched',value:number(summary.episodesWatched),icon:Film},
    {label:'Movies watched',value:number(summary.moviesWatched),icon:Clapperboard},
    {label:'Series started',value:number(summary.seriesStarted),icon:Tv},
    {label:'Series finished',value:number(summary.seriesCompleted),icon:CircleCheck},
    {label:'Episodes left',value:number(summary.episodesRemaining),icon:ListVideo},
  ]:[
    {label:'Movies in progress',value:number(tracked-summary.moviesWatched),icon:Play},
    {label:'Movies watched',value:number(summary.moviesWatched),icon:Clapperboard},
  ];
  return <section className="progress-page" ref={pageRef}>
    <div className="progress-header">
      <div className="section-intro"><h1>Progress</h1>{!empty&&<span className="count-label">{plural(tracked,'title','titles')} tracked</span>}</div>
      {!empty&&!search&&<button type="button" className="button secondary progress-show-activity" aria-expanded={panel!=='titles'} aria-pressed={panel!=='titles'} aria-label={panel==='titles'?'Activity':'Hide activity'}
        aria-controls="progress-view" onClick={()=>setPanel(panel==='titles'?'activity':'titles')}>
        <BarChart3 size={17}/>{panel==='titles'||width<=370?'Activity':'Hide activity'}
      </button>}
      <TVTimeImport onImported={onImported}/>
    </div>
    {empty?<div className="empty-state"><BarChart3 size={38}/><h3>Your watch history starts here</h3><p>Play something or mark episodes and movies as watched to start tracking.</p><button className="button primary" onClick={onDiscover}><Play size={17} fill="currentColor"/> Find something to watch</button></div>:<>
      {!search&&activePanel==='titles'&&<Hero summary={summary} stats={stats}/>}
      {searchQuery===undefined&&<div className="progress-search"><Search size={18} aria-hidden="true"/><input type="search" aria-label="Search tracked titles" placeholder="Search your tracked titles" value={query} onChange={event=>changeQuery(event.target.value)}/>{query&&<button type="button" aria-label="Clear title search" onClick={()=>changeQuery('')}><X size={17}/></button>}</div>}
      <div id="progress-view">
        {activePanel==='titles'?<>
          <div className="progress-toolbar">
            <div className="progress-categories collection-tabs" role="group" aria-label="Tracked media">
              {categories.map(key=><button type="button" key={key} aria-pressed={key===current} onClick={()=>choose(key)}>
                {key}<span>{countFor(key)}</span>
              </button>)}
            </div>
            {current!=='Up next'&&<div className="progress-options">
              <div className="progress-filters" role="group" aria-label={'Filter '+label}>
                {['All','Watching','Finished'].map(value=><button type="button" key={value} aria-pressed={value===filter} onClick={()=>setFilter(value)}>
                  {value}<span>{value==='All'?selected.length:selected.filter(item=>item.finished===(value==='Finished')).length}</span>
                </button>)}
              </div>
              <label className="progress-sort">
                <ArrowDownWideNarrow size={18} aria-hidden="true"/>
                <select aria-label={'Sort '+label} value={sort} onChange={event=>setSort(event.target.value)}>
                  <option value="recent">Recent activity</option><option value="name">Title A–Z</option><option value="completion">Most complete</option>
                </select>
              </label>
              {!movies&&onRefresh&&<button className="progress-refresh" disabled={loading} onClick={onRefresh}
                title="Refresh episode totals" aria-label="Refresh episode totals">
                {loading?<LoaderCircle className="spin" size={17}/>:<RefreshCw size={17}/>}
              </button>}
            </div>}
          </div>
          {unknown>0&&<p className="progress-note" role="status">{loading?'Loading missing episode totals…':unknown+' '+(unknown===1?'series is':'series are')+' missing episode totals. Completion uses known totals only.'}</p>}
          {current==='Up next'&&upNext.length?
            <PagedCollection wide label="episodes" items={upNext} viewKey={viewKey} className="progress-upnext-grid">
              {item=><UpNextCard key={item.meta.type+':'+item.meta.id} item={item} onOpen={onOpen}/>}
            </PagedCollection>
          :shown.length?
            <PagedCollection label={label} items={shown} viewKey={viewKey} className={movies?'progress-movies':'progress-list'}>
              {item=>movies?<MovieCard key={item.meta.id} item={item} onOpen={onOpen}/>:<SeriesCard key={item.meta.type+':'+item.meta.id} item={item} onOpen={onOpen}/>}
            </PagedCollection>
          :<div className="progress-filter-empty">
            {search?<Search size={22}/>:<Check size={22}/>}
            <h3>{search?'No matching '+label:current==='Up next'?'No upcoming episodes':!selected.length?'No tracked '+current.toLowerCase()+' yet':filter==='Finished'?'No finished '+label+' yet':'All caught up'}</h3>
            <p>{search?'Try another title or change the filter.':!selected.length?'Watch a title to start tracking it here.':filter==='Finished'?'Completed titles will appear here.':'You’ve finished every title in this view.'}</p>
            {(search||filter!=='All')&&<button onClick={()=>{setFilter('All');changeQuery('');}}>Clear filters</button>}
          </div>}
        </>:<>
          <div className="progress-panels collection-tabs" role="group" aria-label="Viewing activity">
            <button type="button" aria-pressed={activePanel==='activity'} onClick={()=>setPanel('activity')}>Overview</button>
            {compactActivity&&<button type="button" aria-pressed={activePanel==='genres'} onClick={()=>setPanel('genres')}>Genres</button>}
            <button type="button" aria-pressed={panel==='recent'} onClick={()=>setPanel('recent')}>Recent activity</button>
          </div>
          {activePanel!=='recent'?<Activity summary={summary} mode={compactActivity?activePanel:'both'}/>: <div className="progress-history">
            <PagedCollection items={summary.recent} viewKey="history" label="recent titles" className="progress-recent" list>
              {item=><button className="progress-recent-row" key={item.meta.type+':'+item.meta.id+':'+item.label+':'+item.updatedAt} onClick={()=>onOpen(item.meta)}>
                <span className="progress-recent-poster"><Artwork meta={item.meta}/><span className={'progress-recent-mark'+(item.completed?' is-complete':'')} aria-hidden="true">{item.completed?<Check size={12} strokeWidth={3}/>:<Play size={11} fill="currentColor"/>}</span></span>
                <span className="progress-recent-text"><strong>{item.meta.name}</strong><small>{item.label}{!item.completed?' · '+item.percent+'%':''}</small><time dateTime={new Date(item.updatedAt).toISOString()}>{when(item.updatedAt)}</time></span>
              </button>}
            </PagedCollection>
            <p className="progress-note">Finished titles count their full runtime. Unfinished titles use saved playback time. Missing episode lengths use the series average when available.</p>
          </div>}
          {summary.runtimeMissing>0&&<p className="progress-note" role="status">{summary.runtimeMissing} watched {summary.runtimeMissing===1?'title has':'titles have'} no runtime and {summary.runtimeMissing===1?'is':'are'} excluded from watch time.</p>}
        </>}
      </div>
    </>}
  </section>;
}
