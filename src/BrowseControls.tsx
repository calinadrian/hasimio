import {useEffect,useRef,useState} from 'react';
import {Clapperboard,Download,LayoutGrid,Library,RefreshCw,Search,SearchX,SlidersHorizontal,Sparkles,Tv,Upload,X} from 'lucide-react';
import CardSizeControl from './CardSizeControl';
import type {CardSize} from './card-size';
import './browse-controls.css';

const types=[
  {name:'All',icon:LayoutGrid},
  {name:'Movies',icon:Clapperboard},
  {name:'Series',icon:Tv},
  {name:'Anime',icon:Sparkles},
];
import {libraryStatuses,type LibraryStatus} from './library-view';
export type LibrarySort='added'|'watched'|'name'|'year';
type LibraryOptions={
  resumeCount?:number;
  resuming?:boolean;
  onResume?:()=>void;
  count:number;
  savedCount:number;
  source:string;
  sources:{key:string;label:string}[];
  onSource:(key:string)=>void;
  counts:Record<LibraryStatus,number>;
  status:LibraryStatus;
  sort:LibrarySort;
  onStatus:(value:LibraryStatus)=>void;
  onSort:(value:LibrarySort)=>void;
  onExport:()=>void;
  onImport:(file?:File)=>void;
};

const searchLabels:Record<string,string>={
  Library:'Search your library',
  'Live TV':'Search channels',
  Progress:'Search within Progress',
  Achievements:'Search achievements',
};
export function SearchBox({page,value,onChange}:{page:string;value:string;onChange:(value:string)=>void}){
  const field=useRef<HTMLInputElement>(null);
  const label=searchLabels[page]??'Search titles or actors';
  const clear=()=>{onChange('');field.current?.focus();};
  return <div className="search" role="search" onClick={()=>field.current?.focus()}>
    <Search size={18} aria-hidden="true"/>
    <input ref={field} type={page==='Live TV'?'search':'text'} aria-label={label} aria-keyshortcuts="/" autoComplete="off" placeholder={label+'…'} value={value}
      onChange={event=>onChange(event.target.value)}
      onKeyDown={event=>{
        if(event.key!=='Escape'||event.nativeEvent.isComposing)return;
        event.preventDefault();
        if(value)clear();else field.current?.blur();
      }}/>
    {value?<button onClick={clear} aria-label="Clear search"><X size={16}/></button>:<kbd aria-hidden="true">/</kbd>}
  </div>;
}

function LibrarySourceFilter({library}:{library:LibraryOptions}){
  if(!library.sources.length)return null;
  return <label>Library source<select aria-label="Library source" value={library.source} onChange={event=>library.onSource(event.target.value)}>
    <option value="">All sources</option>
    {library.sources.map(source=><option key={source.key} value={source.key}>{source.label}</option>)}
  </select></label>;
}

function LibraryHeader({library}:{library:LibraryOptions}){
  const file=useRef<HTMLInputElement>(null);
  return <div className="section-intro library-header">
    <div><h1>Library</h1><span className="count-label">{library.count.toLocaleString()} {library.count===1?'title':'titles'}<span className="library-count-detail"> · Watch later, history{library.sources.length?' and lists':''}</span></span></div>
    <div className="library-actions">
      {!!library.resumeCount&&<button type="button" className="button secondary resume-library" aria-pressed={library.resuming}
        onClick={library.onResume} aria-label="Continue watching" title="Continue watching">
        <Clapperboard size={17} aria-hidden="true"/><span>Continue watching</span><small>{library.resumeCount}</small>
      </button>}
      <button className="button secondary" onClick={()=>file.current?.click()} title="Import library" aria-label="Import library">
        <Upload size={17} aria-hidden="true"/><span>Import</span>
      </button>
      <button className="button secondary" onClick={library.onExport} title="Export Watch later titles and extensions (not viewing history)" aria-label="Export Watch later" disabled={!library.savedCount}>
        <Download size={17} aria-hidden="true"/><span>Export</span>
      </button>
      <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Import library file" onChange={event=>{
        library.onImport(event.target.files?.[0]);
        event.currentTarget.value='';
      }}/>
    </div>
  </div>;
}

type Props={
  library?:LibraryOptions;
  query:string;
  filter:string;
  onFilter:(name:string)=>void;
  genre:string;
  genres:string[];
  onGenre:(name:string)=>void;
  loading:boolean;
  onRefresh:()=>void;
  cardSize?:CardSize;
};

// Desktop keeps the most-used navigation in the header and puts occasional
// display preferences behind one labeled button.
export function DesktopBrowseTools({query,filter,onFilter,genre,genres,onGenre,loading,onRefresh,cardSize,library}:Props){
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const changed=genre!=='All genres'||library&&(library.status!=='all'||library.sort!=='added'||!!library.source);
  useEffect(()=>{
    if(!open)return;
    const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};
    document.addEventListener('pointerdown',outside);
    return()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  return <>
    <div className="media-tabs filter-bar" role="group" aria-label="Media type">
      {types.map(({name,icon:Icon})=><button key={name} onClick={()=>onFilter(name)} aria-pressed={name===filter}>
        <Icon size={17} aria-hidden="true"/>
        {name==='All'&&!library&&!query.trim()?'For you':name}
      </button>)}
    </div>
    <div className="view-tools" ref={root} onBlur={event=>{
      if(event.relatedTarget instanceof Node&&!event.currentTarget.contains(event.relatedTarget))setOpen(false);
    }} onKeyDown={event=>{
      if(open&&event.key==='Escape'){event.preventDefault();setOpen(false);trigger.current?.focus();}
    }}>
      <button className="view-trigger" ref={trigger} title="Filters and display" aria-expanded={open} aria-label="Filters and display" onClick={()=>setOpen(!open)}>
        <SlidersHorizontal size={18}/><span>Filters</span>{changed&&<i/>}
      </button>
      {open&&<div className="view-picker" role="group" aria-label="Filters and display">
        <div className="view-heading"><strong>Filters and display</strong>
          <button aria-label="Close filters" onClick={()=>{setOpen(false);trigger.current?.focus();}}><X size={17}/></button>
        </div>
        {library&&<LibrarySourceFilter library={library}/>}
        <label>Genre<select aria-label="Filter by genre" value={genre} onChange={event=>onGenre(event.target.value)}>
          <option>All genres</option>
          {genre!=='All genres'&&!genres.includes(genre)&&<option>{genre}</option>}
          {genres.map(name=><option key={name}>{name}</option>)}
        </select></label>
        {changed&&<button className="view-reset" onClick={()=>{
          onGenre('All genres');library?.onSort('added');library?.onStatus('all');library?.onSource('');
          trigger.current?.focus();setOpen(false);
        }}>Reset filters{library?' and sorting':''}</button>}
        {cardSize&&<div className="view-size">Card size<CardSizeControl value={cardSize}/></div>}
        {!library&&<button className="view-refresh" disabled={loading} onClick={onRefresh}><RefreshCw size={16} className={loading?'spin':''}/>Refresh catalogs</button>}
      </div>}
    </div>
  </>;
}

export function DesktopBrowseHeading({library,query,genre,onGenre}:Props){
  return <>
    {library?<LibraryHeader library={library}/>:query&&<div className="section-intro results-header"><h1>Results for “{query}”</h1></div>}
    {(genre!=='All genres'||library?.source)&&<div className="active-browse-filters">
      {library?.source&&<button onClick={()=>library.onSource('')} aria-label="Clear library source">{library.sources.find(s=>s.key===library.source)?.label}<X size={15}/></button>}
      {genre!=='All genres'&&<button onClick={()=>onGenre('All genres')} aria-label={'Remove '+genre+' filter'}>{genre}<X size={15}/></button>}
    </div>}
  </>;
}

export function BrowseControls({library,query,filter,onFilter,genre,genres,onGenre,loading,onRefresh,cardSize}:Props){
  const [expanded,setExpanded]=useState(false);
  const active=genre!=='All genres'||!!library&&(library.status!=='all'||library.sort!=='added'||!!library.source);
  useEffect(()=>{if(!active)setExpanded(false);},[active]);
  return <>
    {library?<LibraryHeader library={library}/>:query&&<div className="section-intro results-header"><h1>Results for “{query}”</h1></div>}
    <div className={'filter-bar browse-tools'+(library?' library-filter-bar':'')}>
      <div className="segmented" role="group" aria-label="Media type">
        {types.map(({name,icon:Icon})=><button key={name} aria-pressed={filter===name}
          className={filter===name?'selected':''} onClick={()=>onFilter(name)}>
          <Icon size={16} aria-hidden="true"/>{name}
        </button>)}
      </div>
      <button type="button" className={'toggle-filters icon-button'+(active?' applied':'')} aria-controls="browse-filters"
        title="Filters and display" aria-label={active?'Filters and display, changes applied':'Filters and display'}
        aria-expanded={expanded} onClick={()=>setExpanded(open=>!open)}><SlidersHorizontal size={18}/></button>
      <div id="browse-filters" className={'filters'+(expanded?' expanded':'')}>
        <select aria-label="Filter by genre" value={genre} onChange={event=>onGenre(event.target.value)}>
          <option>All genres</option>
          {genre!=='All genres'&&!genres.includes(genre)&&<option>{genre}</option>}
          {genres.map(name=><option key={name}>{name}</option>)}
        </select>
        {library?<>
          <LibrarySourceFilter library={library}/>
          <select aria-label="Filter by watch status" value={library.status} onChange={event=>library.onStatus(event.target.value as LibraryStatus)}>
            {libraryStatuses.map(([id,label])=><option key={id} value={id}>{label} ({library.counts[id]})</option>)}
          </select>
          <select aria-label="Sort library" value={library.sort} onChange={event=>library.onSort(event.target.value as LibrarySort)}>
            <option value="added">Recently added</option><option value="watched">Last watched</option><option value="name">Title A–Z</option><option value="year">Release year</option>
          </select>
        </>:<button className="icon-button" disabled={loading} onClick={onRefresh} aria-label="Refresh catalogs" title="Refresh catalogs">
          <RefreshCw size={17} className={loading?'spin':''}/>
        </button>}
        {cardSize&&<CardSizeControl value={cardSize}/>}
      </div>
    </div>
  </>;
}

export function BrowseEmpty({emptyLibrary,failed,onDiscover,onReset,onRetry}:{
  emptyLibrary:boolean;failed:boolean;onDiscover:()=>void;onReset:()=>void;onRetry:()=>void;
}){
  return <div className="empty-state browse-empty">
    {emptyLibrary?<Library size={36}/>:<SearchX size={36}/>}
    <h3>{emptyLibrary?'Your library is empty':failed?'Couldn’t load titles':'No matching titles'}</h3>
    <p>{emptyLibrary?'Titles appear here when you save them to Watch later, start watching, or sync viewing history.':failed?'Check your connection or try again.':'Try a different search or clear your filters.'}</p>
    <button className="button primary" onClick={emptyLibrary?onDiscover:failed?onRetry:onReset}>
      {emptyLibrary?'Explore titles':failed?'Try again':'Clear search and filters'}
    </button>
  </div>;
}
