import {useState,type CSSProperties} from 'react';
import {Check,Play,RotateCcw} from 'lucide-react';
import {normalizeHex} from './custom-colors';
import {themeDefaults,paletteKeys,paletteTokens,type InterfaceTheme,type InterfacePalette} from './interface-palette';

const fields={accent:'Selection',background:'Background',text:'Text',surface:'Controls',hover:'Hover'};
const names={
  crimson:['Crimson red','Jet black','Warm ivory','Charcoal','Burgundy'],
  cinema:['Amber','Obsidian','Porcelain','Graphite','Bronze'],
  oled:['Ice blue','Pure black','Frost','Slate','Midnight blue'],
};
export default function PaletteEditor({theme,value,onSave}:{theme:InterfaceTheme;value:InterfacePalette;onSave:(colors:InterfacePalette)=>boolean}){
  const paletteDefaults=themeDefaults[theme];
  const [draft,setDraft]=useState(value);
  const [saved,setSaved]=useState(false);
  const preview={...value};
  for(const key of paletteKeys)preview[key]=normalizeHex(draft[key])??value[key];
  const invalid=paletteKeys.some(key=>!normalizeHex(draft[key]));
  const dirty=paletteKeys.some(key=>preview[key]!==value[key]);
  const tokens=paletteTokens(preview,theme);
  return <section className="settings-card palette-editor" aria-label="Interface palette">
    <h2>Interface colors</h2>
    <div className="palette-fields">
      {paletteKeys.map((key,i)=>{
        const name=names[theme][i],role=fields[key],bad=!normalizeHex(draft[key]);
        return <div key={key} className="palette-field">
          <label className="palette-chip" style={{background:preview[key]}} title={'Choose '+role.toLowerCase()+' color'}>
            <input type="color" aria-label={role+' color'} value={preview[key]}
              onChange={event=>{setDraft({...draft,[key]:event.target.value});setSaved(false);}}/>
          </label>
          <label htmlFor={'color-'+key}>{role}</label>
          <small>{preview[key]===paletteDefaults[key]?name:'Custom'}</small>
          <input type="text" id={'color-'+key} aria-label={role+' hex color'} aria-invalid={bad}
            value={draft[key]} maxLength={7} autoComplete="off" spellCheck={false}
            onChange={event=>{setDraft({...draft,[key]:event.target.value});setSaved(false);}}/>
        </div>;
      })}
    </div>
    <div className="palette-preview" style={tokens as CSSProperties} aria-label="Color preview">
      <strong>Preview</strong><span><Play size={14} fill="currentColor"/>Play</span><span>Sources</span><span>Hover</span>
    </div>
    <div className="palette-editor-actions">
      <button className="button primary" disabled={!dirty||invalid} onClick={()=>{if(onSave(preview)){setDraft(preview);setSaved(true);}}}>
        <Check size={16}/>Apply colors
      </button>
      <button className="button secondary" onClick={()=>{setDraft(paletteDefaults);setSaved(false);}}>
        <RotateCcw size={15}/>Restore defaults
      </button>
      <small role="status">{invalid?'Enter six hex digits for each color.':dirty?'Preview only. Apply to save.':saved?'Colors saved.':''}</small>
    </div>
    {tokens['--brand-text']!==preview.text&&<small>Text contrast has been adjusted for readability.</small>}
  </section>;
}
