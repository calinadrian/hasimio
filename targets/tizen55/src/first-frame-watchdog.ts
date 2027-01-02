// Direct HTTP can return 200 and keep the socket open without ever delivering
// a frame. 'waiting' is not an error. Give startup time, then hand the source
// back to the existing one-attempt-per-candidate recovery logic.
export const DIRECT_START_IDLE_MS=30_000;

export function watchDirectStartup(video:HTMLVideoElement,onIdle:()=>void,idleMs=DIRECT_START_IDLE_MS,isScrubbing:()=>boolean=()=>false){
  let timer:ReturnType<typeof setTimeout>|undefined,closed=false,suspended=false;
  let highReady=0,highEnd=0;
  const clear=()=>{clearTimeout(timer);timer=undefined;};
  const arm=()=>{
    clear();
    if(closed||suspended)return;
    timer=setTimeout(()=>{
      if(closed||suspended)return;
      // Autoplay may be blocked by browser policy even with playable bytes.
      if(isScrubbing()){arm();return;}
      if(video.readyState>=3&&video.paused){pause();return;}
      // Read the latest state too, not only events. A timer may have been
      // throttled while the browser received useful media in the background.
      if(advanced()){arm();return;}
      clear();closed=true;onIdle();
    },idleMs);
  };
  const advanced=()=>{
    const r=video.buffered;const end=r.length?r.end(r.length-1):0;
    const useful=video.readyState>highReady||end>=highEnd+0.25;
    highReady=Math.max(highReady,video.readyState);
    if(end>=highEnd+0.25)highEnd=end;
    return useful;
  };
  const progress=()=>{if(!closed&&!suspended&&advanced())arm();};
  const pause=()=>{suspended=true;clear();};
  const resume=()=>{if(closed)return;suspended=false;advanced();arm();};
  // A submitted seek gets its own grace period. Do not suspend indefinitely:
  // a resume seek on a broken stream may never dispatch seeked.
  const seekStart=()=>{if(!suspended)arm();};
  const seekEnd=()=>{if(!suspended){advanced();arm();}};
  const stop=()=>{closed=true;clear();};
  const listeners:Array<[string,()=>void]>=[
    ['progress',progress],['loadedmetadata',progress],['loadeddata',progress],
    ['canplay',progress],['pause',pause],['play',resume],
    ['seeking',seekStart],['seeked',seekEnd],['playing',stop],['ended',stop],['error',stop],
  ];
  for(const [name,fn] of listeners)video.addEventListener(name,fn);
  advanced();arm();
  return ()=>{stop();for(const [name,fn] of listeners)video.removeEventListener(name,fn);};
}
