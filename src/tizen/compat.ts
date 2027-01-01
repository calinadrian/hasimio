import 'core-js/stable';
import 'core-js/web/url';
import 'core-js/web/url-search-params';
/* Chromium 56 lacks AbortController and ResizeObserver. */
if(typeof window.AbortController==='undefined'){
 class CompatAbortController{
  signal:AbortSignal;
  constructor(){const signal=document.createDocumentFragment() as unknown as AbortSignal;Object.assign(signal,{aborted:false,reason:undefined});this.signal=signal;}
  abort(reason?:unknown){if(this.signal.aborted)return;Object.assign(this.signal,{aborted:true,reason:reason||new DOMException('Aborted','AbortError')});this.signal.dispatchEvent(new Event('abort'));}
 }
 (window as any).AbortController=CompatAbortController;
 (window as any).AbortSignal=function(){};
 const nativeFetch=window.fetch.bind(window);
 window.fetch=(input,init)=>{
  const signal=init?.signal;
  if(!signal)return nativeFetch(input,init);
  if(signal.aborted)return Promise.reject(signal.reason||new DOMException('Aborted','AbortError'));
  const opts={...init};delete opts.signal;delete opts.keepalive;
  // Old native fetch cannot cancel its transport; suppress late responses.
  return new Promise((resolve,reject)=>{
   const aborted=()=>reject(signal.reason||new DOMException('Aborted','AbortError'));
   signal.addEventListener('abort',aborted,{once:true});
   nativeFetch(input,opts).then(resolve,reject).finally(()=>signal.removeEventListener('abort',aborted));
  });
 };
}
if(typeof window.ResizeObserver==='undefined'){
 const observers=new Set<any>();let timer:number|undefined;
 class LegacyResizeObserver{
  elements=new Map<Element,string>();
  constructor(public callback:ResizeObserverCallback){}
  check(){const entries:ResizeObserverEntry[]=[];this.elements.forEach((previous,target)=>{
    const rect=target.getBoundingClientRect(),size=rect.width+':'+rect.height;
    if(previous!==size){this.elements.set(target,size);entries.push({target,contentRect:rect} as ResizeObserverEntry);}
  });if(entries.length)this.callback(entries,this as unknown as ResizeObserver);}
  observe(target:Element){this.elements.set(target,'');observers.add(this);if(timer===undefined)timer=window.setInterval(()=>observers.forEach(o=>o.check()),250);}
  unobserve(target:Element){this.elements.delete(target);if(!this.elements.size)this.disconnect();}
  disconnect(){this.elements.clear();observers.delete(this);if(!observers.size&&timer!==undefined){clearInterval(timer);timer=undefined;}}
 }
 (window as any).ResizeObserver=LegacyResizeObserver;
}
if(!('isConnected' in Node.prototype))Object.defineProperty(Node.prototype,'isConnected',{get(){return document.documentElement.contains(this);}});
if(!Element.prototype.toggleAttribute)Element.prototype.toggleAttribute=function(name:string,force?:boolean){const next=force===undefined?!this.hasAttribute(name):!!force;if(next)this.setAttribute(name,'');else this.removeAttribute(name);return next;};
if(!Blob.prototype.text)Blob.prototype.text=function(){return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsText(this);})};
if(!Blob.prototype.arrayBuffer)Blob.prototype.arrayBuffer=function(){return new Promise<ArrayBuffer>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result as ArrayBuffer);reader.onerror=()=>reject(reader.error);reader.readAsArrayBuffer(this);})};
// Chromium 56 does not implement :focus-within. Keep its remote rail and focused controls usable.
let focused:Element[]=[];
document.addEventListener('focusin',event=>{
 focused.forEach(e=>e.classList.remove('tizen-focus-within'));focused=[];
 for(let el=event.target as Element|null;el&&el.classList;el=el.parentElement){focused.push(el);el.classList.add('tizen-focus-within');}
});
document.addEventListener('focusout',()=>{setTimeout(()=>{if(!document.activeElement||document.activeElement===document.body){focused.forEach(e=>e.classList.remove('tizen-focus-within'));focused=[];}},0)});
document.documentElement.classList.add('hasimio-tizen');
// Samsung's Chromium 56 lacks newer overloads for these otherwise standard APIs.
if(typeof window.matchMedia==='function'){
 const mediaPrototype=Object.getPrototypeOf(window.matchMedia('(min-width:0px)'));
 if(mediaPrototype&&!mediaPrototype.addEventListener){
  mediaPrototype.addEventListener=function(type:string,listener:()=>void){if(type==='change')this.addListener(listener)};
  mediaPrototype.removeEventListener=function(type:string,listener:()=>void){if(type==='change')this.removeListener(listener)};
 }
}
if(!Element.prototype.scrollTo)Element.prototype.scrollTo=function(this:Element,x:ScrollToOptions|number,y?:number){if(typeof x==='number'){this.scrollLeft=x;this.scrollTop=y||0;}else{if(x.left!==undefined)this.scrollLeft=x.left;if(x.top!==undefined)this.scrollTop=x.top;}} as typeof Element.prototype.scrollTo;
if(!Element.prototype.scrollBy)Element.prototype.scrollBy=function(this:Element,x:ScrollToOptions|number,y?:number){if(typeof x==='number'){this.scrollLeft+=x;this.scrollTop+=y||0;}else{this.scrollLeft+=x.left||0;this.scrollTop+=x.top||0;}} as typeof Element.prototype.scrollBy;
