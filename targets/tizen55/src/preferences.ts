import {validPalette,type InterfacePalette} from './interface-palette';
import {validColors,type CustomColors} from './custom-colors';
import {isTizenStandalone} from './webos/platform';
import {profileStorage} from './profile-storage';
export const preferredQualities=['Auto','SD','720p','1080p','2K','4K'] as const;
export type PreferredQuality=typeof preferredQualities[number];
export const settingsKey='hasimio:settings';
export const captionFonts={sans:{label:'Modern sans',family:"'DM Sans Variable','DM Sans',system-ui,sans-serif"},display:{label:'Bold display',family:"'Manrope Variable',Manrope,'DM Sans Variable','DM Sans',sans-serif"},rounded:{label:'Rounded',family:"ui-rounded,'SF Pro Rounded','Nunito','Arial Rounded MT Bold',system-ui,sans-serif"},serif:{label:'Serif',family:"Georgia,'Times New Roman',serif"},mono:{label:'Typewriter',family:"ui-monospace,Consolas,'Courier New',monospace"}} as const;
export const captionEdges={none:'None',shadow:'Drop shadow',soft:'Soft glow',outline:'Outline',raised:'Raised',depressed:'Depressed'} as const;
export type CaptionFont=keyof typeof captionFonts;export type CaptionEdge=keyof typeof captionEdges;
export type CaptionStyle={captionFont:CaptionFont;captionColor:string;captionBackground:number;captionEdge:CaptionEdge;captionBold:boolean};
// Each preset is a full style; adjusting any field afterwards shows the style as Custom.
export const captionPresets:{id:string;label:string;style:CaptionStyle}[]=[
  {id:'cinema',label:'Cinema',style:{captionFont:'sans',captionColor:'#ffffff',captionBackground:0,captionEdge:'soft',captionBold:true}},
  {id:'classic',label:'Classic box',style:{captionFont:'sans',captionColor:'#ffffff',captionBackground:75,captionEdge:'none',captionBold:false}},
  {id:'outline',label:'Bold outline',style:{captionFont:'display',captionColor:'#ffffff',captionBackground:0,captionEdge:'outline',captionBold:true}},
  {id:'yellow',label:'Yellow',style:{captionFont:'sans',captionColor:'#ffe14d',captionBackground:0,captionEdge:'outline',captionBold:true}},
  {id:'soft',label:'Soft box',style:{captionFont:'rounded',captionColor:'#f5f5f5',captionBackground:45,captionEdge:'none',captionBold:false}},
  {id:'contrast',label:'High contrast',style:{captionFont:'display',captionColor:'#ffffff',captionBackground:100,captionEdge:'none',captionBold:true}},
  {id:'film',label:'Film serif',style:{captionFont:'serif',captionColor:'#fff8e7',captionBackground:0,captionEdge:'shadow',captionBold:false}},
];
export const captionColors=['#ffffff','#fff8e7','#ffe14d','#7fe3ff','#a8ff9e','#ffb3c7'];
export type SourcePalette='graphite'|'mineral';
export type PanelCorners='square'|'rounded';
export type PlayerSettings={interfaceTheme?:'crimson'|'classic';interfacePalette?:InterfacePalette;cinemaPalette?:InterfacePalette;oledPalette?:InterfacePalette;panelCorners:PanelCorners;customColors?:CustomColors;appearance:'cinema'|'oled';sourcePalette:SourcePalette;volume:number;muted:boolean;rate:number;captionSize:number;captionDelay:number;captionPosition:number;audioLanguage:string;subtitleLanguage:string;autoSubtitles:boolean;autoPlayNext:boolean;directPlay:boolean;showTitlesBelowPosters:boolean;showWatchedInDiscover:boolean;preferredQuality:PreferredQuality;movieQuality?:PreferredQuality;seriesQuality?:PreferredQuality;animeQuality?:PreferredQuality}&CaptionStyle;
export const defaultSettings:PlayerSettings={panelCorners:'rounded',appearance:'oled',sourcePalette:'graphite',volume:0.8,muted:false,rate:1,captionSize:100,captionDelay:0,captionPosition:8,audioLanguage:'',subtitleLanguage:'eng',autoSubtitles:true,autoPlayNext:true,directPlay:true,showTitlesBelowPosters:false,showWatchedInDiscover:false,preferredQuality:'Auto',...captionPresets[0].style};
export function validSetting(key:string,value:unknown){
  if(key==='interfaceTheme')return value==='crimson'||value==='classic';
  if(key==='interfacePalette'||key==='cinemaPalette'||key==='oledPalette')return validPalette(value);
  if(key==='appearance')return value==='cinema'||value==='oled';
  if(key==='panelCorners')return value==='square'||value==='rounded';
  if(key==='customColors')return validColors(value);
  if(key==='sourcePalette')return value==='graphite'||value==='mineral';
  if(key==='preferredQuality'||key==='movieQuality'||key==='seriesQuality'||key==='animeQuality')return typeof value==='string'&&preferredQualities.includes(value as PreferredQuality);
  if(key==='muted'||key==='captionBold'||key==='autoSubtitles'||key==='autoPlayNext'||key==='directPlay'||key==='showTitlesBelowPosters'||key==='showWatchedInDiscover')return typeof value==='boolean';
  if(key==='captionFont')return typeof value==='string'&&Object.hasOwn(captionFonts,value);
  if(key==='captionEdge')return typeof value==='string'&&Object.hasOwn(captionEdges,value);
  if(key==='captionColor')return typeof value==='string'&&/^#[\da-f]{6}$/i.test(value);
  if(key==='audioLanguage'&&value==='')return true;
  if(key==='audioLanguage'||key==='subtitleLanguage')return typeof value==='string'&&/^[a-z]{2,3}(?:-[a-z]{2})?$/.test(value);
  return typeof value==='number'&&Number.isFinite(value)&&(key==='volume'?value>=0&&value<=1:key==='rate'?value>=0.25&&value<=3:key==='captionSize'?value>=50&&value<=200:key==='captionDelay'?value>=-120&&value<=120:key==='captionPosition'?value>=0&&value<=40:key==='captionBackground'?value>=0&&value<=100:false);
}
export const tvWatchedKey='hasimio:tv-discover-watched-v1';
export function playerSettings():PlayerSettings{try{const data=JSON.parse(profileStorage.getItem(settingsKey)??'{}');return {...defaultSettings,...Object.fromEntries(Object.entries(data).filter(([key,value])=>validSetting(key,value))),...(isTizenStandalone?{showWatchedInDiscover:profileStorage.getItem(tvWatchedKey)!=='hide'}:{})};}catch{return {...defaultSettings};}}
export function savePlayerSettings(settings:PlayerSettings){
  try{
    const text=JSON.stringify(settings);
    if(profileStorage.getItem(settingsKey)===text)return true;
    profileStorage.setItem(settingsKey,text);
    window.dispatchEvent(new Event('hasimio:local-data'));
    window.dispatchEvent(new Event('hasimio:settings'));
    return true;
  }catch{return false;}
}
// Quality can differ per kind of title (a 4K movie, 1080p series, 720p anime). A kind without its own choice
// uses preferredQuality, which is also what older profiles saved.
export type QualityKind='movie'|'series'|'anime';
export const qualityKeys={movie:'movieQuality',series:'seriesQuality',anime:'animeQuality'} as const;
/** Same grouping as the cards' Movie / Series / Anime label. */
export function qualityKind(meta:{type?:string;category?:string}|undefined):QualityKind{return meta?.category==='anime'||meta?.type==='anime'?'anime':meta?.type==='series'?'series':'movie';}
export function preferredQualityFor(settings:Pick<PlayerSettings,'preferredQuality'|'movieQuality'|'seriesQuality'|'animeQuality'>,kind:QualityKind):PreferredQuality{return settings[qualityKeys[kind]]??settings.preferredQuality;}

