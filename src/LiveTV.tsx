import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,LoaderCircle,Play,Radio,RefreshCw,SlidersHorizontal,Square,Star} from 'lucide-react';
import {liveChannels,type LiveChannel} from './live-tv';
import {engineUrl} from './engine';
import LiveVideo from './LiveVideo';
import {isTizen} from './webos/platform';
import './live-tv.css';
import {liveTvTopRank} from './live-tv-top100';
import {profileStorage,storageKey} from './profile-storage';

const favoritesKey='hasimio:live-tv-favorites:v1';
function readFavorites():string[]{
  try{const value:unknown=JSON.parse(profileStorage.getItem(favoritesKey)??'[]');return Array.isArray(value)?[...new Set(value.filter((id):id is string=>typeof id==='string'))]:[];}catch{return [];}
}

export default function LiveTV({query,setQuery}:{query:string;setQuery:(value:string)=>void}){
  const [directory,setDirectory]=useState(liveChannels);
  const [directoryState,setDirectoryState]=useState('Updating servers…');
  const [updating,setUpdating]=useState(false);
  const inFlight=useRef<AbortController|null>(null);
  const refreshServers=useCallback(async(force=false)=>{
    if(inFlight.current)return;
    const controller=new AbortController();
    inFlight.current=controller;
    setUpdating(true);
    try{
      const response=await fetch(engineUrl('/api/live-tv/cool-etv/servers'+(force?'?refresh=1':'')),{
        cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])
      });
      if(!response.ok)throw Error();
      const {servers,checkedAt,stale}=await response.json();
      if(!servers||controller.signal.aborted)throw Error();
      setDirectory(previous=>previous.map(channel=>{
        const list=servers[channel.id];
        if(!Array.isArray(list)||!list.length||!list.every(server=>typeof server?.id==='string'&&/^(main|alternative|s[1-9]\d?)$/.test(server.id)&&typeof server.name==='string'))return channel;
        return {...channel,servers:list};
      }));
      setDirectoryState(!checkedAt||stale?'Using saved servers':'Updated '+new Date(checkedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));
    }catch{if(!controller.signal.aborted)setDirectoryState('Using saved servers');}
    finally{if(controller===inFlight.current){inFlight.current=null;setUpdating(false);}}
  },[]);
  useEffect(()=>{
    void refreshServers();
    const update=()=>{if(!document.hidden)void refreshServers();};
    const timer=setInterval(update,15*60000);
    document.addEventListener('visibilitychange',update);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);inFlight.current?.abort();inFlight.current=null;};
  },[refreshServers]);
  const [iptv,setIptv]=useState<LiveChannel[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
  const [checkedAt,setCheckedAt]=useState('');
  const filterBox=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const close=(e:PointerEvent)=>{if(filterBox.current&&!filterBox.current.contains(e.target as Node))filterBox.current.open=false;};
    document.addEventListener('pointerdown',close);
    return ()=>document.removeEventListener('pointerdown',close);
  },[]);
  const layout=useRef<HTMLDivElement>(null);
  const [source,setSource]=useState('all'),[group,setGroup]=useState('');
  const [selectedId,setSelectedId]=useState(liveChannels[0].id);
  const [collection,setCollection]=useState<'all'|'top'|'favorites'>('all');
  const [favorites,setFavorites]=useState(readFavorites),[favoriteError,setFavoriteError]=useState('');
  const [channelPage,setChannelPage]=useState(0);
  useEffect(()=>{
    const changed=(event:StorageEvent)=>{if(event.key===null||event.key===storageKey(favoritesKey))setFavorites(readFavorites());};
    window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);
  },[]);
  function toggleFavorite(id:string){
    const current=readFavorites(),next=current.includes(id)?current.filter(value=>value!==id):[...current,id];
    try{profileStorage.setItem(favoritesKey,JSON.stringify(next));setFavorites(next);setFavoriteError('');}
    catch{setFavoriteError('Your favorites could not be saved. Free some device storage and try again.');}
  }
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    void fetch(engineUrl('/api/live-tv/iptv-org/channels'),{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])}).then(async response=>{
      if(!response.ok)throw Error('IPTV-org channels could not be loaded.');
      const data=await response.json();
      const channels:LiveChannel[]=Array.isArray(data.channels)?data.channels.filter((channel:LiveChannel)=>
        typeof channel?.id==='string'&&typeof channel.name==='string'&&typeof channel.provider==='string'&&
        (channel.group==null||typeof channel.group==='string')&&Array.isArray(channel.servers)&&channel.servers.length&&
        channel.servers.every(server=>typeof server?.id==='string'&&typeof server.name==='string')
      ):[];
      if(!channels.length)throw Error('IPTV-org returned no channels.');
      if(!controller.signal.aborted){setIptv(channels);setCheckedAt(typeof data.checkedAt==='string'&&Number.isFinite(Date.parse(data.checkedAt))?data.checkedAt:'');}
    }).catch(()=>{if(!controller.signal.aborted)setError('IPTV-org channels could not be loaded. Check your connection and try again.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[reload]);
  const channels=useMemo(()=>[...directory,...iptv],[directory,iptv]);
  const selected=channels.find(channel=>channel.id===selectedId)??channels[0];
  const groups=useMemo(()=>[...new Set(iptv.map(channel=>channel.group).filter((value):value is string=>Boolean(value)))].sort(),[iptv]);
  const topRank=(channel:LiveChannel)=>channel.provider==='IPTV-org'?liveTvTopRank(channel.name):undefined;
  const topCount=useMemo(()=>channels.filter(channel=>channel.provider==='IPTV-org'&&liveTvTopRank(channel.name)!==undefined).length,[channels]);
  const favoriteCount=useMemo(()=>channels.filter(channel=>favorites.includes(channel.id)).length,[channels,favorites]);
  const filtered=useMemo(()=>{
    const result=channels.filter(channel=>(collection==='all'||(collection==='top'?channel.provider==='IPTV-org'&&liveTvTopRank(channel.name)!==undefined:favorites.includes(channel.id)))&&(source==='all'||channel.provider===source)&&(!group||channel.group===group)&&(!query.trim()||(channel.name+' '+(channel.group||'')).toLowerCase().includes(query.trim().toLowerCase())));
    return collection==='top'?result.sort((a,b)=>liveTvTopRank(a.name)!-liveTvTopRank(b.name)!):result;
  },[channels,source,group,query,collection,favorites]);
  const list=useRef<HTMLUListElement>(null);
  const [pageSize,setPageSize]=useState(5);
  useLayoutEffect(()=>{
    const el=list.current;
    if(!el)return;
    const measure=()=>{
      const minHeight=parseFloat(getComputedStyle(el).getPropertyValue('--row-min'))||58;
      setPageSize(Math.max(1,Math.floor(el.clientHeight/minHeight)));
    };
    measure();
    const observer=new ResizeObserver(measure);observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize)),currentPage=Math.min(channelPage,pageCount-1);
  const first=currentPage*pageSize,visible=filtered.slice(first,first+pageSize);
  useLayoutEffect(()=>setChannelPage(0),[collection,source,group,query]);
  function chooseCollection(value:typeof collection){setCollection(value);setSource('all');setGroup('');setQuery('');setChannelPage(0);}
  function chooseChannel(channel:LiveChannel){
    setSelectedId(channel.id);
    if(matchMedia('(max-width:850px)').matches)requestAnimationFrame(()=>{
      const player=layout.current?.querySelector<HTMLElement>('.live-tv-channel');
      player?.querySelector<HTMLButtonElement>('.live-tv-idle button')?.focus({preventScroll:true});
    });
  }
  return <section className="live-tv-page">
    <div className="live-tv-intro">
      <div className="live-tv-title"><h1>Live TV</h1><span className="live-tv-total">{channels.length.toLocaleString()} channels</span></div>
      <div className="live-tv-collections" role="group" aria-label="Channel collection">
        <button aria-pressed={collection==='all'} onClick={()=>chooseCollection('all')}>All channels</button>
        <button aria-pressed={collection==='top'} onClick={()=>chooseCollection('top')} title="Curated recommendations">Top 100 <span>{topCount}</span></button>
        <button aria-pressed={collection==='favorites'} onClick={()=>chooseCollection('favorites')}><Star size={15}/>Favorites <span>{favoriteCount}</span></button>
      </div>
    </div>
    {favoriteError&&<p className="live-tv-catalog-status" role="alert">{favoriteError}</p>}
    <div className="live-tv-layout" ref={layout}>
      <aside className="live-tv-browser" aria-label="Browse channels">
        <div className="live-tv-browser-tools">
          <details ref={filterBox} className="live-tv-filter-details" onKeyDown={event=>{
            if(event.key==='Escape'){event.currentTarget.open=false;event.currentTarget.querySelector('summary')?.focus();}
          }}><summary><SlidersHorizontal size={15}/>Filters{(source!=='all'||group)&&<span className="live-tv-filter-dot"/>}</summary>
            <div className="live-tv-filters">
              <label>Source<select value={source} onChange={event=>{setSource(event.target.value);setGroup('');}}><option value="all">All sources</option><option value="Cool-eTv">Cool-eTv</option><option value="IPTV-org">IPTV-org</option></select></label>
              {source!=='Cool-eTv'&&<label>Category<select value={group} onChange={event=>setGroup(event.target.value)}><option value="">All categories</option>{groups.map(value=><option key={value} value={value}>{value}</option>)}</select></label>}
              <button type="button" className="button secondary" onClick={()=>{if(filterBox.current){filterBox.current.open=false;filterBox.current.querySelector('summary')?.focus();}}}>Done</button>
            </div>
          </details>
          <div className="live-tv-list-heading"><span>{collection==='top'?'Recommended':collection==='favorites'?'Your favorites':'Channel guide'}</span><span role="status">{filtered.length.toLocaleString()}</span></div>
        </div>
        {loading&&<p className="live-tv-catalog-status" role="status"><LoaderCircle size={15} className="spin"/>Loading channels…</p>}
        {error&&<div className="live-tv-catalog-status catalog-warning" role="status">
          <span>{error}</span><button className="button secondary" onClick={()=>setReload(value=>value+1)}><RefreshCw size={14} aria-hidden="true"/>Retry</button>
        </div>}
        <ul className={'live-tv-channel-list'+(!loading&&!filtered.length?' no-results':'')} ref={list} style={{gridTemplateRows:'repeat('+pageSize+', minmax(0,1fr))'}} onKeyDown={event=>{
          if(event.key!=='PageUp'&&event.key!=='PageDown')return;
          event.preventDefault();
          setChannelPage(Math.min(pageCount-1,Math.max(0,currentPage+(event.key==='PageUp'?-1:1))));
          requestAnimationFrame(()=>list.current?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true}));
        }}>
          {visible.map(channel=>{const rank=topRank(channel),active=selected.id===channel.id,isFavorite=favorites.includes(channel.id);return <li key={channel.id} className={active?'is-selected':''}>
            <button className="live-tv-channel-select" aria-pressed={active} onClick={()=>chooseChannel(channel)}>
              <span className="live-tv-channel-monogram" aria-hidden="true">{collection==='top'&&rank?'#'+rank:channel.name.replace(/[^a-z0-9 ]/gi,'').split(' ').filter(Boolean).slice(0,2).map(word=>word[0]).join('')}</span>
              <span className="live-tv-row-copy"><strong>{channel.name.replace(/ \(\d+p\)/g,'')}</strong><small>{channel.group?.split(';')[0]||channel.provider}{active&&<span className="live-tv-selected-label"> · Selected</span>}</small></span>
            </button>
            <button className="live-tv-row-star" aria-pressed={isFavorite} aria-label={(isFavorite?'Remove '+channel.name+' from':'Add '+channel.name+' to')+' favorites'} title={isFavorite?'Remove from favorites':'Add to favorites'} onClick={()=>toggleFavorite(channel.id)}><Star size={16} fill={isFavorite?'currentColor':'none'}/></button>
          </li>;})}
        </ul>
        {!filtered.length&&!loading&&<div className="live-tv-empty"><Star size={25}/><strong>{collection==='favorites'&&favoriteCount===0?'Your favorites go here':'No channels found'}</strong><p>{collection==='favorites'&&favoriteCount===0?'Tap the star beside any channel to keep it close.':'Try another search or clear your filters.'}</p><button onClick={()=>chooseCollection('all')}>Browse all channels</button></div>}
        <div className="live-tv-list-footer"><span role="status">{filtered.length?(first+1)+'–'+(first+visible.length)+' of '+filtered.length.toLocaleString():'0 channels'}</span>
          <div>
            <button type="button" aria-label="Previous channels" disabled={!currentPage} onClick={()=>setChannelPage(currentPage-1)}><ChevronLeft size={17}/></button>
            <select aria-label="Channel page" value={currentPage} onChange={event=>setChannelPage(Number(event.target.value))}>
              {Array.from({length:pageCount},(_,i)=><option value={i} key={i}>{i+1} / {pageCount}</option>)}
            </select>
            <button type="button" aria-label="Next channels" disabled={currentPage===pageCount-1} onClick={()=>setChannelPage(currentPage+1)}><ChevronRight size={17}/></button>
          </div>
        </div>
      </aside>
      <ChannelPlayer updating={updating} directoryState={directoryState} refreshServers={()=>void refreshServers(true)} key={selected.id} channel={selected} favorite={favorites.includes(selected.id)} topRank={topRank(selected)} onFavorite={()=>toggleFavorite(selected.id)}/>
    </div>
    <p className="live-tv-note">English and Romanian channels from <a href="https://github.com/iptv-org/iptv" target="_blank" rel="noreferrer">IPTV-org</a>{checkedAt?' · Playback checked '+new Date(checkedAt).toLocaleDateString():''}. Channel availability and regional restrictions can change.</p>
  </section>;
}

function ChannelPlayer({channel,favorite,topRank,onFavorite,refreshServers,directoryState,updating}:{refreshServers:()=>void;directoryState:string;updating:boolean;channel:LiveChannel;favorite:boolean;topRank?:number;onFavorite:()=>void}){
  const [serverId,setServerId]=useState(()=>channel.servers.find(server=>server.supported!==false)?.id??channel.servers[0].id);
  const serverIndex=Math.max(0,channel.servers.findIndex(server=>server.id===serverId));
  const latestServers=useRef(channel.servers);
  latestServers.current=channel.servers;
  const setServerIndex=(index:number)=>setServerId(channel.servers[index].id);
  const [playing,setPlaying]=useState(false),[unavailable,setUnavailable]=useState(false);
  const cool=channel.provider==='Cool-eTv';
  const [attempt,setAttempt]=useState(0),[loading,setLoading]=useState(false),[slow,setSlow]=useState(false),[reconnecting,setReconnecting]=useState(false);
  const server=channel.servers[serverIndex];
  const verifiedTime=Date.parse(server.checkedAt??'');
  const failures=useRef(0),retryTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),session=useRef(Date.now().toString(36));
  const cancelRetry=()=>{clearTimeout(retryTimer.current);retryTimer.current=undefined;};
  useEffect(()=>()=>clearTimeout(retryTimer.current),[]);
  useEffect(()=>{if(!isTizen)return;const suspend=()=>{if(document.hidden){cancelRetry();setPlaying(false);setLoading(false);setReconnecting(false);setSlow(false);}};document.addEventListener('visibilitychange',suspend);return()=>document.removeEventListener('visibilitychange',suspend);},[]);
  useEffect(()=>{if(!playing||loading||reconnecting)return;const timer=setTimeout(()=>{failures.current=0;},20000);return()=>clearTimeout(timer);},[playing,loading,reconnecting,serverIndex,attempt]);
  function recover(){
    if(!playing||retryTimer.current!==undefined)return;
    const count=++failures.current;
    if(cool&&count===1)refreshServers();
    if(cool&&count>=channel.servers.length*2){
      setPlaying(false);setReconnecting(false);setLoading(false);setUnavailable(true);return;
    }
    setReconnecting(true);setLoading(true);setSlow(false);
    retryTimer.current=setTimeout(()=>{
      retryTimer.current=undefined;
      // A new directory may have arrived while the retry was pending.
      const options=latestServers.current;
      if(cool||count%2===0){
        const index=options.findIndex(option=>option.id===server.id);
        for(let offset=1;offset<=options.length;offset++){
          const next=options[(index+offset)%options.length];
          if(next.supported!==false){setServerId(next.id);break;}
        }
      }
      setAttempt(value=>value+1);
    },cool?1200:Math.min(30000,1000*2**Math.min(count-1,5)));
  }
  function loadingChanged(value:boolean){setLoading(value);if(!value){setSlow(false);setReconnecting(false);cancelRetry();}}

  useEffect(()=>{
    if(!playing||!loading)return;
    const timer=setTimeout(()=>setSlow(true),15000);
    return()=>clearTimeout(timer);
  },[playing,loading,serverIndex,attempt]);
  function open(index=serverIndex){
    if(channel.servers[index].supported===false)return;
    cancelRetry();failures.current=0;setUnavailable(false);
    setServerIndex(index);setAttempt(value=>value+1);setPlaying(true);setLoading(true);setSlow(false);setReconnecting(false);
  }
  function changeServer(index:number){
    setUnavailable(false);
    if(channel.servers[index].supported===false){cancelRetry();setServerIndex(index);setPlaying(false);setLoading(false);setReconnecting(false);setSlow(false);return;}
    if(playing)open(index);else setServerIndex(index);
  }
  const retryMessage=channel.servers.length>1?'Try the other server or reload the channel.':'Reload the channel or try again later.';
  const status=unavailable?'Stream unavailable':server.supported===false?'Unsupported format':reconnecting?'Reconnecting':loading?'Opening stream':playing?'Live now':'Ready to watch';
  const resolution=/\((\d+p)\)/.exec(channel.name)?.[1];
  return <section className="live-tv-channel" aria-label={channel.name}>
      <header className="live-tv-heading">
        <div className="live-tv-channel-title">
          <div className="live-tv-eyebrow"><span className={playing&&!loading?'live-tv-live-dot is-playing':'live-tv-live-dot'}/>{status}
            {topRank!==undefined&&<span className="live-tv-top-tag">Top 100 · #{topRank}</span>}
          </div>
          <h2>{channel.name.replace(/ \(\d+p\)/g,'')}</h2>
          <p>{channel.provider}{resolution&&<> <span aria-hidden="true">·</span> {resolution}</>}</p>
        </div>
        <button className="live-tv-favorite" aria-pressed={favorite} title={favorite?'Remove from favorites':'Add to favorites'} onClick={onFavorite} aria-label={(favorite?'Remove '+channel.name+' from':'Add '+channel.name+' to')+' favorites'}><Star size={20} fill={favorite?'currentColor':'none'}/></button>
      </header>
      {Number.isFinite(verifiedTime)&&<p className="live-tv-note">{server.name} playback verified <time dateTime={server.checkedAt}>{new Date(verifiedTime).toLocaleString()}</time></p>}
      <div className="live-tv-stage" aria-busy={loading}>
        {playing?<>
          <LiveVideo url={engineUrl('/api/live-tv/'+channel.id+'/'+server.id+'/index.m3u8'+(attempt?'?reconnect='+session.current+'-'+attempt:''))} onLoading={loadingChanged} onError={recover}/>
          {loading&&<div className="live-tv-loading" role="status"><LoaderCircle size={18} className="spin"/>{reconnecting?'Reconnecting': 'Opening'} {server.name.toLowerCase()}…</div>}
        </>:<div className="live-tv-idle">
          {unavailable?<p role="status">No compatible stream. Try another channel or refresh the servers.</p>:<Radio size={44} strokeWidth={1.5} aria-hidden="true"/>}
          {server.supported===false
            ?<p>This format can’t play here. Choose another stream or channel.</p>
            :<button className="button primary" onClick={()=>open()}><Play size={17} fill="currentColor"/>{unavailable?'Try again':'Watch channel'}</button>}
        </div>}
      </div>
      <div className="live-tv-toolbar">
        {(reconnecting||slow)&&<p role="status">{reconnecting?'Connection interrupted. '+retryMessage:retryMessage}</p>}
        <div className={'live-tv-actions'+(playing?' playing':'')}>
          {channel.servers.length>1&&<label className="live-tv-server"><span>Stream</span><select aria-label="Stream" value={serverIndex} onChange={event=>changeServer(Number(event.target.value))}>{channel.servers.map((source,index)=><option key={source.id} value={index}>{source.name}{source.supported===false?' · Unsupported format':''}</option>)}</select></label>}
          {cool&&<button type="button" className="button secondary live-tv-refresh" title={'Refresh Cool-ETV servers · '+directoryState} aria-label="Refresh Cool-ETV servers" disabled={updating} onClick={refreshServers}><RefreshCw size={15} className={updating?'spin':''}/><span>{updating?'Updating…':directoryState}</span></button>}
          {playing&&<><button className="button secondary" onClick={()=>open()} aria-label="Reload Live TV player" title="Reload"><RefreshCw size={16}/><span>Reload</span></button><button className="button secondary" aria-label="Stop Live TV" title="Stop" onClick={()=>{cancelRetry();failures.current=0;setPlaying(false);setLoading(false);setReconnecting(false);setSlow(false);}}><Square size={14}/><span>Stop</span></button></>}
        </div>
      </div>
    </section>;
}
