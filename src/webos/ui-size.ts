import {isTizenStandalone} from './platform';

// A device preference, independent of the selected media profile. It is not
// included in cross-device profile synchronization or profile-deletion keys.
export const tvUiSizes=[100,115,130,150] as const;
export type TvUiSize=typeof tvUiSizes[number];
const key='hasimio-device:tv-ui-scale';
export const defaultTvUiSize:TvUiSize=150;
export function readTvUiSize():TvUiSize {
  try{const value=Number(localStorage.getItem(key));if(tvUiSizes.includes(value as TvUiSize))return value as TvUiSize;}catch{}
  return defaultTvUiSize;
}
function apply(size:TvUiSize){
  if(!isTizenStandalone)return;
  const html=document.documentElement;
  html.dataset.tizenUiSize=String(size);
  html.style.fontSize=String(16*size/100)+'px';
  html.toggleAttribute('data-tizen-ui-compact',window.innerWidth/(size/100)<1100||window.innerHeight/(size/100)<650);
}
export function initializeTvUiSize(){
  if(!isTizenStandalone)return;
  apply(readTvUiSize());
  window.addEventListener('resize',()=>apply(readTvUiSize()));
}
export function saveTvUiSize(size:TvUiSize):boolean {
  if(!isTizenStandalone||!tvUiSizes.includes(size))return false;
  try{localStorage.setItem(key,String(size));apply(size);return true;}catch{return false;}
}
