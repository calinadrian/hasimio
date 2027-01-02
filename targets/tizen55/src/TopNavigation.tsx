import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {BarChart3,Bookmark,CalendarDays,ChevronsUpDown,Compass,MonitorSmartphone,PanelLeft,Puzzle,Settings,Trophy,Tv,Users} from 'lucide-react';
import {currentProfile,requestProfilePicker,profileStorage} from './profile-storage';
import {deviceSync} from './device-sync';

const sections=[
  {label:'Browse',pages:[{name:'Discover',icon:Compass},{name:'Live TV',icon:Tv}]},
  {label:'My space',pages:[{name:'Library',icon:Bookmark},{name:'Calendar',icon:CalendarDays},{name:'Progress',icon:BarChart3},{name:'Achievements',icon:Trophy}]},
  {label:'Manage',pages:[{name:'Extensions',icon:Puzzle},{name:'Settings',icon:Settings}]},
];
const menuPages=[{name:'Extensions',icon:Puzzle},{name:'Sync devices',icon:MonitorSmartphone},{name:'Settings',icon:Settings}];

type NavProps={page:string;onNavigate:(page:string)=>void;syncLabel:string;syncState:string;version:string};
export function BrandMark(){
  return <svg className="brand-mark" width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
    <path d="M3 5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v22a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
    <path d="M14 5.4c0-1.6 1.8-2.5 3.1-1.6l12.2 10.6a2.1 2.1 0 0 1 0 3.2L17.1 28.2c-1.3.9-3.1 0-3.1-1.6z"/>
  </svg>;
}

export function DesktopRail({count,...props}:NavProps&{count:number}){
  const {page,onNavigate}=props;
  // The navigation state belongs to this small component. Toggling it must
  // not re-render hundreds of Discover posters or recalculate their metadata.
  const [collapsed,setCollapsed]=useState(()=>{
    try{const saved=profileStorage.getItem('hasimio:collapse-navigation');if(saved!==null)return saved==='true';}catch{/* Unavailable storage must not block startup. */}
    return window.innerWidth<1040;
  });
  const railRef=useRef<HTMLElement>(null);
  const motion=useRef<{rail:Animation;main:Animation}|null>(null);
  const stopMotion=()=>{
    const pair=motion.current;motion.current=null;pair?.rail.cancel();pair?.main.cancel();
    const shell=railRef.current?.parentElement;if(shell)delete shell.dataset.railMoving;
  };
  useLayoutEffect(()=>{const shell=railRef.current?.parentElement;if(shell)shell.dataset.railCollapsed=String(collapsed);},[collapsed]);
  useLayoutEffect(()=>{if(page!=='Discover')stopMotion();},[page]);
  useLayoutEffect(()=>{
    const shell=railRef.current?.parentElement;
    const resize=()=>stopMotion();window.addEventListener('resize',resize);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');reduced.addEventListener('change',resize);
    return()=>{window.removeEventListener('resize',resize);reduced.removeEventListener('change',resize);stopMotion();if(shell){delete shell.dataset.railCollapsed;delete shell.dataset.railMoving;}};
  },[]);
  function onToggle(){
    const next=!collapsed;
    try{profileStorage.setItem('hasimio:collapse-navigation',String(next));}catch{/* Keep the choice for this session. */}
    const rail=railRef.current,shell=rail?.parentElement,main=shell?.querySelector<HTMLElement>(':scope > main');
    if(page!=='Discover'||!rail||!shell||!main||!main.animate||matchMedia('(prefers-reduced-motion: reduce)').matches){stopMotion();setCollapsed(next);return;}
    // Keep the wider layout throughout the motion, with the viewport clipping
    // its right edge. Translation is compositor-only and does not scale cards.
    // Collapse reveals extra content; expansion commits the narrow width once
    // at the end, while the icon lane keeps its precise fixed coordinates.
    const oldRail=rail.getBoundingClientRect().width;
    stopMotion();shell.dataset.railMoving='true';
    flushSync(()=>setCollapsed(next));
    const base=main.getBoundingClientRect(),newRail=rail.getBoundingClientRect().width;
    if(!base.width||Math.abs(oldRail-newRail)<.5){delete shell.dataset.railMoving;return;}
    const timing:KeyframeAnimationOptions={duration:200,easing:'cubic-bezier(.2,.8,.2,1)',fill:'both'};
    const pair={rail:rail.animate([{width:oldRail+'px'},{width:newRail+'px'}],timing),main:main.animate([
      {transform:`translateX(${oldRail-base.x}px)`},
      {transform:`translateX(${newRail-base.x}px)`}
    ],timing)};
    // Use one animation clock so the content's left edge and the rail agree.
    const clock=document.timeline.currentTime;if(typeof clock==='number'){pair.rail.startTime=clock;pair.main.startTime=clock;}
    motion.current=pair;
    void Promise.allSettled([pair.rail.finished,pair.main.finished]).then(()=>{
      if(motion.current!==pair)return;motion.current=null;
      // Remove the animated transform and commit the final content width in
      // the same task so the last expanded frame never jumps back left.
      delete shell.dataset.railMoving;pair.rail.cancel();pair.main.cancel();
    });
  }
  return <aside ref={railRef} className="desktop-rail">
    <div className="rail-brand">
      <a href="#" aria-label="Hasimio home" onClick={event=>{event.preventDefault();onNavigate('Discover');}}>
        <BrandMark/><span>hasimio</span>
      </a>
    </div>
    <nav className="top-nav" aria-label="Main">
      {sections.map(({label,pages})=><div className="rail-section" role="group" aria-label={label} key={label}>
        <span className="rail-caption">{label}</span>
        {label==='Manage'&&<button className="nav-item rail-toggle" aria-label={collapsed?'Expand navigation':'Collapse navigation'} aria-expanded={!collapsed} title={collapsed?'Expand':'Collapse'} onClick={onToggle}>
          <PanelLeft size={20} strokeWidth={1.75} aria-hidden="true"/><span>{collapsed?'Expand':'Collapse'}</span>
        </button>}
        {pages.map(({name,icon:Icon})=>{
          const current=page===name||page==='Actor'&&name==='Discover';
          return <button key={name} title={name} aria-label={name} aria-current={current?'page':undefined}
            className={`nav-item${current?' active':''}`} onClick={()=>onNavigate(name)}>
            <Icon size={20} strokeWidth={current?2.2:1.75} aria-hidden="true"/>
            <span>{name}</span>{name==='Library'&&count>0&&<small>{count.toLocaleString()}</small>}
          </button>;
        })}
      </div>)}
    </nav>
    <ProfileMenu {...props}/>
  </aside>;
}

function ProfileMenu({page,onNavigate,syncLabel,syncState,version}:NavProps){
  const [open,setOpen]=useState(false);
  const initialItem=useRef(0);
  const root=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const items=Array.from(root.current!.querySelectorAll<HTMLButtonElement>('[role=menuitem]'));
    items[initialItem.current===-1?items.length-1:0]?.focus({preventScroll:true});
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    const key=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
      if(event.key==='Escape'){event.preventDefault();setOpen(false);toggle.current?.focus();return;}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key)||!items.length)return;
      const index=items.indexOf(document.activeElement as HTMLButtonElement);
      if(index<0)return;
      event.preventDefault();
      const next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
      items[next].focus();
    };
    // Pointer focus returns to the toggle before its click. Closing here as
    // well as in onClick would immediately reopen the menu.
    const leave=(event:FocusEvent)=>{if(event.relatedTarget instanceof Node&&!root.current?.contains(event.relatedTarget))setOpen(false);};
    const element=root.current;
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);element?.addEventListener('focusout',leave);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);element?.removeEventListener('focusout',leave);};
  },[open]);
  const profile=currentProfile();
  const go=(name:string)=>{setOpen(false);toggle.current?.focus({preventScroll:true});onNavigate(name);};
  const current=menuPages.some(item=>item.name===page);
  return <div className={`profile-menu${open?' open':''}${current?' current':''}`} ref={root}>
    <button ref={toggle} className="profile-menu-button" aria-haspopup="menu" aria-expanded={open} aria-label={`${profile?.name??'My profile'}: settings and profiles`} onKeyDown={event=>{
      if(!open&&(event.key==='ArrowDown'||event.key==='ArrowUp')){event.preventDefault();initialItem.current=event.key==='ArrowUp'?-1:0;setOpen(true);}
    }} onClick={()=>{initialItem.current=0;setOpen(value=>!value);}}>
      <span className={'profile-avatar profile-color-'+(profile?.color??0)} aria-hidden="true">{profile?.name.slice(0,1).toUpperCase()||'?'}</span>
      <span className="rail-profile-name">{profile?.name??'My profile'}<small>{syncLabel}</small></span>
      <ChevronsUpDown size={16} aria-hidden="true"/>
    </button>
    {open&&<div className="profile-menu-list" role="menu" aria-label="Settings and profiles">
      {menuPages.map(({name,icon:Icon})=><button key={name} role="menuitem" tabIndex={-1} aria-current={page===name?'page':undefined} onClick={()=>go(name)}>
        <Icon size={18} aria-hidden="true"/>
        <span>{name}{name==='Sync devices'&&<small className={'profile-sync '+syncState}>{syncLabel}</small>}</span>
      </button>)}
      <hr/>
      <button role="menuitem" tabIndex={-1} onClick={()=>{deviceSync.capture();requestProfilePicker();location.reload();}}><Users size={18} aria-hidden="true"/>Switch profile<small>{profile?.name}</small></button>
      <small className="profile-menu-version">Hasimio v{version}</small>
    </div>}
  </div>;
}
