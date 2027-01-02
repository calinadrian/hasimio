/** The Android renderer targets Chromium 100, before AbortSignal.timeout/any.
 * LG's Chromium 79 also needs these helpers. Keep native methods where present. */
type SignalStatics=Partial<Pick<typeof AbortSignal,'timeout'|'any'>>;
export function installAbortSignalCompatibility(statics:SignalStatics=AbortSignal){
  if(typeof statics.timeout!=='function')statics.timeout=milliseconds=>{
    const controller=new AbortController();
    setTimeout(()=>{
      try{controller.abort(new DOMException('The operation timed out.','TimeoutError'));}
      catch{controller.abort();}
    },milliseconds);
    return controller.signal;
  };
  if(typeof statics.any!=='function')statics.any=signals=>{
    const controller=new AbortController();
    const abort=(source:AbortSignal)=>{
      signals.forEach(signal=>signal.removeEventListener('abort',onAbort));
      // Older engines ignore the reason argument; newer engines retain it.
      try{controller.abort(source.reason);}catch{controller.abort();}
    };
    const onAbort=(event:Event)=>abort(event.target as AbortSignal);
    const alreadyAborted=signals.find(signal=>signal.aborted);
    if(alreadyAborted)abort(alreadyAborted);
    else signals.forEach(signal=>signal.addEventListener('abort',onAbort,{once:true}));
    return controller.signal;
  };
}
