import {contrast,ink,isHex,mix} from './custom-colors';

export const paletteDefaults={
  accent:'#b5122a',background:'#111111',text:'#f5f0e6',surface:'#343434',hover:'#800020',
};
export type InterfacePalette=typeof paletteDefaults;
export const paletteKeys=Object.keys(paletteDefaults) as (keyof InterfacePalette)[];
export function validPalette(value:unknown):value is InterfacePalette{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===paletteKeys.length&&
    paletteKeys.every(k=>isHex((value as InterfacePalette)[k]));
}
export function paletteTokens({accent,background,text,surface,hover}:InterfacePalette){
  const on=(color:string)=>contrast(text,color)>=4.5?text:ink(color);
  const fg=on(background),panel=mix(background,surface,.38);
  // A custom surface may be much lighter than its canvas. Keep one readable foreground across both.
  const readable=(color:string)=>contrast(fg,color)>=4.5?color:background;
  const raised=readable(surface),base=readable(panel);
  const muted=mix(background,fg,.72);
  return {
    '--brand-accent':accent,'--brand-on-accent':on(accent),'--brand-hover':hover,'--brand-on-hover':on(hover),
    '--brand-bg':background,'--brand-text':fg,'--brand-panel':base,'--brand-raised':raised,
    '--brand-surface':surface,'--brand-on-surface':on(surface),
    '--brand-muted':[background,base,raised].every(bg=>contrast(muted,bg)>=4.5)?muted:fg,
    '--brand-line':mix(background,fg,.15),'--brand-soft':readable(mix(background,surface,.68)),
    '--brand-focus':contrast(fg,accent)>=3?fg:ink(background),
    '--brand-art-text':contrast(text,'#151515')>=4.5?text:'#f5f0e6',
  };
}
