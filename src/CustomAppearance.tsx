import {useState} from 'react';
import {Check,ChevronDown,RotateCcw} from 'lucide-react';
import type {CustomColors,ColorRole} from './custom-colors';
import {colorRoles,ink,normalizeHex,paletteColors,readableFill,contrast} from './custom-colors';
import type {SourcePalette} from './preferences';
import {isAndroidTV} from './android/platform';
import {isTelevision} from './webos/platform';
const title={selection:'Selection',hover:'Hover',surface:'Playback surface'};
const hints={selection:'Active tabs and filters',hover:'Pointed or focused rows',surface:'Sources and episode menus'};
const isTV=isTelevision||isAndroidTV;
const quick=['#287565','#7969a8','#a85a37','#b8cbd8','#212631'];
export default function CustomAppearance({value={},palette,onSave}:{value?:CustomColors;palette:SourcePalette;onSave:(o:CustomColors)=>boolean}){
 const [expanded,expand]=useState(false),[draft,setDraft]=useState<CustomColors>({...value}),[notice,setNotice]=useState('');
 const [last,setLast]=useState(value);
 if(JSON.stringify(last)!==JSON.stringify(value)){setLast(value);setDraft({...value});}
 const fallback=paletteColors[palette],normalized:CustomColors={};
 const invalid=colorRoles.some(k=>draft[k]!==undefined&&!normalizeHex(draft[k]??''));
 for(const k of colorRoles){const v=normalizeHex(draft[k]??'');if(v)normalized[k]=v;}
 const dirty=invalid||colorRoles.some(k=>(value[k]??'').toLowerCase()!==(normalized[k]??''));
 function change(k:ColorRole,v?:string){setDraft(old=>{const next={...old};if(v===undefined)delete next[k];else next[k]=v;return next;});setNotice('');}
 const sample={...fallback,...normalized},overrides=colorRoles.filter(k=>value[k]).length;
 return <section className="settings-card custom-appearance" aria-labelledby="custom-color-title">
 <button className="personal-summary" type="button" aria-expanded={expanded} aria-controls="personal-panel" onClick={()=>expand(!expanded)}>
  <span><strong id="custom-color-title">Custom colors</strong><small>{overrides?overrides+' custom '+(overrides===1?'color':'colors'):'Using palette colors'}</small></span>
  <span className="personal-peek" aria-hidden="true">{colorRoles.map(k=><i key={k} style={{background:value[k]??fallback[k]}}/>)}</span><ChevronDown size={18}/></button>
 {expanded&&<div id="personal-panel">
  <p>Personalize your profile. Leave a color on Default to follow your palette.</p>
  <div className="personal-fields">{colorRoles.map(k=>{
   const v=draft[k],effective=normalized[k]??fallback[k],bad=v!==undefined&&!normalizeHex(v);
   return <div className="personal-field" key={k}><div className="personal-label"><label htmlFor={'hex-'+k}>{title[k]}</label><small>{hints[k]}</small></div>
    <div className="personal-inputs">{!isTV&&<label className="personal-well" title={'Pick '+title[k].toLowerCase()} style={{backgroundColor:effective}}><input type="color" aria-label={'Pick '+title[k].toLowerCase()+' color'} value={effective} onChange={e=>change(k,e.target.value)}/></label>}
    <input id={'hex-'+k} type="text" aria-label={title[k]+' hex color'} aria-invalid={bad} spellCheck={false} autoComplete="off" maxLength={7} placeholder="Default" value={v??''} onChange={e=>change(k,e.target.value||undefined)}/>
    <button type="button" aria-label={'Reset '+title[k].toLowerCase()+' to default'} title="Use palette default" disabled={v===undefined} onClick={()=>change(k)}><RotateCcw size={15}/></button></div>
    {bad&&<small className="personal-error">Use six hex digits, e.g. #287565.</small>}
    {isTV&&<div className="personal-swatches" aria-label={title[k]+' presets'}>{quick.map(col=><button type="button" key={col} aria-label={title[k]+' '+col} style={readableFill(col)} onClick={()=>change(k,col)}>{effective===col&&<Check size={14}/>}</button>)}</div>}
   </div>;
  })}</div>
  <div className="personal-preview" role="group" aria-label="Color preview" style={readableFill(sample.surface)}><small>PREVIEW</small>
   <div><span className="personal-selected" style={{...readableFill(sample.selection),borderColor:contrast(sample.selection,sample.surface)<3?ink(sample.surface):'transparent'}}><Check size={13}/> Selected</span>
   <span style={{...readableFill(sample.hover),borderColor:contrast(sample.hover,sample.surface)<3?ink(sample.surface):'transparent'}}>Hover</span><span className="personal-ordinary">Default</span></div>
  </div>
  <div className="personal-actions"><button type="button" className="button primary" disabled={!dirty||invalid} onClick={()=>{setNotice(onSave(normalized)?'Colors saved.':'');}}>Apply colors</button>
   <button type="button" className="button secondary" disabled={!Object.keys(draft).length} onClick={()=>{setDraft({});setNotice('Palette defaults previewed. Apply to save.');}}>Reset all</button>
   <small role="status" data-status-tone={notice==='Colors saved.'?'success':notice?'info':undefined}>{notice||(dirty?'Unsaved changes':'')}</small></div>
 </div>}</section>;
}

