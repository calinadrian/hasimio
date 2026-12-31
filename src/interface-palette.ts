import type {PlayerSettings} from './preferences';
import {contrast,ink,isHex,mix} from './custom-colors';

export const paletteDefaults={
  accent:'#b5122a',background:'#111111',text:'#f5f0e6',surface:'#343434',hover:'#800020',
};
export type InterfacePalette=typeof paletteDefaults;
export const themeDefaults={
  crimson:paletteDefaults,
  cinema:{accent:'#e2b464',background:'#141316',text:'#fff6e8',surface:'#343137',hover:'#705332'},
  oled:{accent:'#97c5ff',background:'#000000',text:'#f2f6ff',surface:'#20242b',hover:'#234671'},
};
export type InterfaceTheme=keyof typeof themeDefaults;
export const themeKeys={crimson:'interfacePalette',cinema:'cinemaPalette',oled:'oledPalette'} as const;
export function selectedTheme(settings:PlayerSettings):InterfaceTheme{
  return settings.interfaceTheme==='classic'?settings.appearance:'crimson';
}
export function themeColors(settings:PlayerSettings,theme=selectedTheme(settings)):InterfacePalette{
  const saved=settings[themeKeys[theme]];
  if(saved)return saved;
  const legacy=theme==='crimson'?undefined:settings.customColors;
  if(!legacy)return themeDefaults[theme];
  const base=themeDefaults[theme];
  return {...base,accent:legacy.selection??base.accent,surface:legacy.surface??base.surface,hover:legacy.hover??base.hover};
}
export function applyInterfaceTheme(settings:PlayerSettings){
  const root=document.documentElement;
  const theme=selectedTheme(settings);
  const tokens=paletteTokens(themeColors(settings,theme),theme);
  root.dataset.appearance=theme==='crimson'?'oled':theme;
  root.dataset.palette=theme;
  for(const [key,value] of Object.entries(tokens))root.style.setProperty(key,value);
  return ()=>{
    delete root.dataset.palette;
    delete root.dataset.appearance;
    for(const key of Object.keys(tokens))root.style.removeProperty(key);
  };
}
export const paletteKeys=Object.keys(paletteDefaults) as (keyof InterfacePalette)[];
export function validPalette(value:unknown):value is InterfacePalette{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===paletteKeys.length&&
    paletteKeys.every(k=>isHex((value as InterfacePalette)[k]));
}
/** A brighter action fill in the active color family, independent of selected
 *  rows and media panels. Lift the channels proportionally, then add a small
 *  tint; very pale colors are shaded instead so hover is still visible.
 *  An explicitly edited Hover color retains its own hue. */
export function buttonHoverFill(accent:string,hover:string,theme:InterfaceTheme='crimson'){
  const base=hover.toLowerCase()===themeDefaults[theme].hover?accent:hover;
  let fill='#'+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(base.slice(i,i+2),16)*1.15+17.25)).toString(16).padStart(2,'0')).join('');
  if(contrast(base,fill)<1.17)fill=mix(base,'#000000',.16);
  // A nearly black custom theme still needs a visible change on dark artwork.
  for(let i=1;i<=20&&contrast(fill,'#141414')<2.5;i++)fill=mix(fill,'#ffffff',.035);
  return fill;
}
export function paletteTokens({accent,background,text,surface,hover}:InterfacePalette,theme:InterfaceTheme='crimson'){
  const on=(color:string)=>contrast(text,color)>=4.5?text:ink(color);
  const buttonHover=buttonHoverFill(accent,hover,theme);
  const fg=on(background),panel=mix(background,surface,.38);
  // A custom surface may be much lighter than its canvas. Keep one readable foreground across both.
  const readable=(color:string)=>contrast(fg,color)>=4.5?color:background;
  const raised=readable(surface),base=readable(panel);
  const soft=readable(mix(background,surface,.68)),tint=readable(mix(base,hover,.22));
  const surfaces=[background,base,raised,soft,tint];
  const muted=mix(background,fg,.74);
  return {
    '--brand-accent':accent,'--brand-on-accent':on(accent),'--brand-hover':hover,'--brand-on-hover':on(hover),
    '--brand-button-hover':buttonHover,'--brand-on-button-hover':ink(buttonHover),
    '--brand-bg':background,'--brand-text':fg,'--brand-panel':base,'--brand-raised':raised,
    '--brand-surface':surface,'--brand-on-surface':on(surface),
    '--brand-muted':surfaces.every(bg=>contrast(muted,bg)>=4.5)?muted:fg,
    '--brand-line':mix(background,fg,.15),'--brand-soft':soft,
    '--brand-focus':fg,
    '--brand-tint':tint,
    '--brand-link':[.48,.65,.82,1].map(amount=>mix(accent,fg,amount)).find(c=>surfaces.every(bg=>contrast(c,bg)>=4.5))??fg,
    '--brand-art-text':contrast(text,'#151515')>=4.5?text:'#f5f0e6',
  };
}
