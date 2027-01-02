/** Return true only if a UI layer handled Back. The native shell handles leaving true fullscreen or closing the app. */
export function handleAndroidBack(exitField:()=>boolean,nativeFullscreen=false):boolean{
  const fullscreen=document.fullscreenElement;
  // Native video controls are owned by Android. Don't close the underlying player or dialog.
  if(nativeFullscreen&&(!fullscreen||fullscreen instanceof HTMLVideoElement))return false;
  const dialog=Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).pop();
  const layer=fullscreen??dialog??document;
  // Card action menus are portaled within this layer, not native dialogs.
  // Close the same accessible trigger before Back changes pages or quits.
  const posterMenu=layer.querySelector<HTMLButtonElement>('.poster-slot.is-menu-open .poster-save[aria-expanded="true"]');
  if(posterMenu){posterMenu.click();posterMenu.focus({preventScroll:true});return true;}
  if(exitField())return true;
  const menu=layer.querySelector<HTMLButtonElement>('.cinema-menu .cinema-menu-header button');
  if(menu){menu.click();return true;}
  if(nativeFullscreen)return false;
  const collapse=layer.querySelector<HTMLButtonElement>('.live-tv-expanded .live-tv-fullscreen');
  if(collapse){collapse.click();return true;}
  if(fullscreen){
    void document.exitFullscreen().catch(()=>{});
    return true;
  }
  const player=layer.querySelector<HTMLButtonElement>('.cinema-back');
  if(player){player.click();return true;}
  if(dialog){dialog.dispatchEvent(new Event('cancel',{cancelable:true}));return true;}
  const back=layer.querySelector<HTMLButtonElement>('.shelf-back,.profile-back');
  if(back){back.click();return true;}
  const clear=layer.querySelector<HTMLButtonElement>('.search button[aria-label="Clear search"],.live-tv-search .live-tv-clear');
  const home=Array.from(layer.querySelectorAll<HTMLButtonElement>('nav button[aria-label="Discover"]')).find(el=>el.getClientRects().length&&getComputedStyle(el).visibility==='visible');
  if(clear){
    clear.click();
    const current=Array.from(layer.querySelectorAll<HTMLButtonElement>('nav button.active,nav button[aria-current=page],nav button.is-current')).find(el=>el.getClientRects().length);
    (current??home)?.focus({preventScroll:true});return true;
  }
  // At top-level destinations, Back goes home before Android asks to quit.
  if(home&&!home.matches('.active,[aria-current=page]')){home.click();home.focus({preventScroll:true});return true;}
  return false;
}
