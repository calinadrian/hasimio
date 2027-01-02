import {pickTarget,type Direction} from '../webos/spatial';

const controls='button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary,[tabindex="0"]';
const singleLine='input:not([type]),input[type=text],input[type=search],input[type=url],input[type=email],input[type=tel],input[type=password],input[type=number]';
const arrows=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
function eligible(el:HTMLElement){return el.tabIndex>=0 && el.getClientRects().length>0 &&
  getComputedStyle(el).visibility==='visible' && !el.closest('[hidden],[inert],[aria-hidden=true]');}
function focus(el:HTMLElement){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest',inline:'nearest'});}
function scope():Document|Element{
  const open=Array.from(document.querySelectorAll('dialog[open]')).pop();
  const layer=document.fullscreenElement??open??document;
  // Do not leak focus through a dialog to controls in the obscured player.
  return layer.querySelector('.cinema-menu')??layer.querySelector('.live-tv-expanded')??layer.querySelector('.cinema-player')??layer;
}

/** Installed only by Android's entry point. Desktop, webOS and touch typing keep their own key handling. */
export function installAndroidRemote(enabled:()=>boolean){
  let previous:HTMLElement|undefined;
  const isField=(el:HTMLElement)=>el.matches('input,textarea,select,[contenteditable=true]');
  const choices=(layer:Element|Document)=>Array.from(layer.querySelectorAll<HTMLElement>(controls)).filter(eligible);
  const remember=(e:FocusEvent)=>{
    // The element focused before a field is still a usable escape route when
    // there's no row on that side (e.g. at the bottom of the player).
    if(e.target instanceof HTMLElement&&isField(e.target)&&e.relatedTarget instanceof HTMLElement&&!isField(e.relatedTarget))previous=e.relatedTarget;
  };
  document.addEventListener('focusin',remember);
  function exitField(){
    const active=document.activeElement;
    if(!enabled()||!(active instanceof HTMLElement)||!active.matches(singleLine+',input[type=range],select,textarea,[contenteditable=true]'))return false;
    const list=choices(scope()).filter(el=>!isField(el)&&!el.closest('.search,.live-tv-search'));
    const sibling=active.closest('.cinema-volume')?.querySelector<HTMLButtonElement>('button');
    const target=[sibling,previous,list.find(el=>el.matches('nav button.active,[aria-current=page]')),list[0]].find(el=>el&&list.includes(el));
    if(!target)return false;
    focus(target);return true;
  }
  function keydown(event:KeyboardEvent){
    const key=event.key;
    if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    if(key!=='Enter'&&!arrows.has(key)&&key!=='Escape'&&key!=='GoBack')return;
    if(!enabled()||document.fullscreenElement instanceof HTMLVideoElement)return; // Chromium owns native video controls.
    if(key==='Enter'){
      const input=document.activeElement;
      // Remotes have OK, not a Space key. Blink does not activate a native
      // checkbox or radio on Enter. Ignore key repeats to avoid toggling twice.
      if(input instanceof HTMLInputElement&&input.matches('input[type=checkbox],input[type=radio]')&&eligible(input)){
        event.preventDefault();event.stopPropagation();if(!event.repeat)input.click();
      }
      return;
    }
    if(key==='Escape'||key==='GoBack'){
      if(exitField()){event.preventDefault();event.stopPropagation();}
      return;
    }
    const active=document.activeElement,vertical=key==='ArrowDown'||key==='ArrowUp';
    if(active instanceof HTMLElement){
      if(active.isContentEditable||active.matches('textarea'))return;
      // Preserve text caret and horizontal slider adjustment. Native select
      // choices keep Up/Down; a closed select can be left with Left/Right.
      if((!vertical&&active.matches(singleLine+',input[type=range]'))||(vertical&&active.matches('select')))return;
    }
    const layer=scope(),sidebar=active?.closest('.sidebar');
    const list=choices(sidebar&&vertical&&layer.contains(sidebar)?sidebar:layer);
    if(!list.length)return;
    event.preventDefault();event.stopPropagation();
    if(!(active instanceof HTMLElement)||active===document.body||active===layer||!layer.contains(active)){
      focus(list.find(el=>el.matches('nav button.active,.cinema-play'))??list[0]);return;
    }
    const results=active.matches('.search input')?'.page-content .poster-card,.live-tv-channel-select,.progress-row,.progress-movie,.ach-next-title':undefined;
    const found=results&&key==='ArrowDown'&&(active as HTMLInputElement).value.trim()?list.find(el=>el.matches(results)):undefined;
    const target=found??pickTarget(active.getBoundingClientRect(),key as Direction,list.filter(el=>el!==active).map(el=>({
      item:el,box:el.getBoundingClientRect(),slider:el.matches('.cinema-seek input')
    })),Boolean(sidebar));
    if(target)focus(target);
    else if(vertical||active.matches('select'))exitField();
  }
  document.addEventListener('keydown',keydown,true);
  return {exitField,dispose(){document.removeEventListener('focusin',remember);document.removeEventListener('keydown',keydown,true);}};
}
