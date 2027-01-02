import type {CSSProperties} from 'react';
export type ColorRole='selection'|'hover'|'surface';
export type CustomColors=Partial<Record<ColorRole,string>>;
export const colorRoles:readonly ColorRole[]=['selection','hover','surface'];
// Mirrors the four stable status inks in semantic-palette.css (tested).
export const statusColors={info:'#8ebeff',error:'#ff9a9f',warning:'#f0cf82',success:'#a2cdb7'} as const;
export type StatusTone=keyof typeof statusColors;
export const isHex=(s:unknown):s is string=>typeof s==='string'&&/^#[a-f\d]{6}$/i.test(s);
export function validColors(o:unknown):o is CustomColors{
  return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.entries(o).every(([k,v])=>colorRoles.includes(k as ColorRole)&&isHex(v));
}
export function normalizeHex(s:string){const v=s.trim().replace(/^#/,'');return /^[0-9a-f]{6}$/i.test(v)?'#'+v.toLowerCase():undefined;}
export const paletteColors={
 graphite:{selection:'#44484e',hover:'#32353a',surface:'#202225'},
 mineral:{selection:'#4b5056',hover:'#393d42',surface:'#242629'}
} as const;
const rgb=(s:string)=>[1,3,5].map(i=>parseInt(s.substring(i,i+2),16));
function luminance(s:string){const [r,g,b]=rgb(s).map(c=>{const x=c/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;}
export function contrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function ink(bg:string){return contrast(bg,'#000000')>contrast(bg,'#ffffff')?'#000000':'#ffffff';}
export function mix(a:string,b:string,t:number){const c=rgb(b);return '#'+rgb(a).map((v,i)=>Math.round(v+(c[i]-v)*t).toString(16).padStart(2,'0')).join('');}
function legible(tint:string,bg:string,min=4.5){
 const to=ink(bg);for(let i=0;i<=20;i++){const c=mix(tint,to,i/20);if(contrast(c,bg)>=min)return c;}return to;
}
export function mediaTokens(c:CustomColors|undefined,palette:keyof typeof paletteColors):Record<string,string>{
 if(!c||!validColors(c)||!Object.keys(c).length)return {};
 const base=paletteColors[palette],surface=c.surface??base.surface,selection=c.selection??base.selection,hover=c.hover??base.hover;
 const result:Record<string,string>={};
 const put=(group:string,names:Record<string,string>)=>{for(const [k,v] of Object.entries(names))result['--'+group+k]=v;};
 if(c.surface){
  const fg=ink(surface), canvas=mix(surface,fg=== '#ffffff'?'#000000':'#ffffff',.26);
  // Keep the entire sheet, its chrome and metadata readable on any color, including white.
  put('media-',{canvas,bar:canvas,sheet:surface,text:fg,secondary:legible(mix(surface,fg,.72),surface),
   muted:legible(mix(surface,fg,.58),surface),stroke:mix(surface,fg,.26),boundary:legible(fg,surface,3),
   control:surface,active:surface,popup:surface,subpanel:surface,outline:mix(surface,fg,.4),
   action:surface,'action-hover':surface,'action-border':legible(mix(surface,fg,.48),surface,3),positive:legible(mix(surface,fg,.72),surface),
   accent:legible(selection,surface),focus:legible(selection,surface,3),thumb:legible(fg,surface,3),
   hover:surface,'popup-hover':surface});
  put('h-status-',Object.fromEntries(Object.entries(statusColors).map(([role,c])=>[role,legible(c,surface)])));
 }
 // Primary actions use the same selected color family with automatic foreground contrast.
 // Do not change the stored custom colors or turn surface-only customizations into a new accent.
 if(c.selection)put('media-',{main:selection,'main-ink':ink(selection)});
 if(c.hover)put('media-',{'main-hover':hover,'main-hover-ink':ink(hover)});
 if(c.selection||c.surface){
  put('media-',{'quality-current':selection,'quality-hover-selected':selection,'quality-marker':ink(selection),'quality-ink':ink(selection),
   'quality-border':legible(selection,surface,3),'source-ring':legible(selection,surface,3),accent:legible(selection,surface)});
 }
 if(c.hover||c.surface){
  const fg=ink(hover),edge=legible(hover,surface,3);
  put('media-',{'row-hover':hover,'row-focus':hover,'row-stroke':edge,'row-ink':fg,'row-muted':legible(mix(hover,fg,.8),hover),
   'row-action':hover,'row-action-hover':hover,'row-action-border':legible(mix(hover,fg,.65),hover,3)});
  put('custom-',{'row-text':fg,'hover':hover,'hover-text':fg,'hover-edge':edge});
 }
 put('custom-',{'sheet-text':c.surface?ink(surface):palette==='graphite'?'#f2f2f3':'#f1f2f3','sheet-secondary':c.surface?ink(surface):palette==='graphite'?'#c6c7ca':'#c6c9cc','sheet-ink':legible(c.hover??selection,surface,4.5),'tab-edge':legible(c.hover??selection,surface,3)});
 return result;
}
export function mediaAppearance(c:CustomColors|undefined,palette:keyof typeof paletteColors):CSSProperties|undefined{
 const tokens=mediaTokens(c,palette);return Object.keys(tokens).length?tokens as CSSProperties:undefined;
}
export function hasColors(c:CustomColors|undefined){return c&&validColors(c)&&Object.keys(c).length?'true':undefined;}
export function readableFill(bg:string){return {backgroundColor:bg,color:ink(bg)};}

