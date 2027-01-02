import PaletteEditor from './PaletteEditor';
import {themeColors,themeKeys,selectedTheme} from './interface-palette';
import {playerSettings,savePlayerSettings,preferredQualities,preferredQualityFor,qualityKeys,type PreferredQuality,type PlayerSettings} from './preferences';
import {languageName,subtitleLanguages} from './playback-tracks';
import {tvWatchedKey} from './preferences';
import {profileStorage as tvProfile} from './profile-storage';
import {usePlayerSettings} from './use-player-settings';
import {currentProfile,requestProfilePicker} from './profile-storage';
import {deviceSync} from './device-sync';
import {EnginePanel,useEngine} from './EngineStatus';
import {version as appVersion} from '../package.json';
import {editionLabel} from './webos/samsung-edition';
import {useState} from 'react';
import {desktop,UpdatePanel,type UpdateState} from './DesktopUpdates';
import {Captions,Check,Download,Keyboard,Palette,PlayCircle,Server,Users} from 'lucide-react';
import {debridProviders,saveDebrid,savedDebrid,validDebridKey} from './debrid';
import {isWebOS,isTizenStandalone} from './webos/platform';
import {isAndroidTV} from './android/platform';
import './settings.css';
import {readTvUiSize,saveTvUiSize,tvUiSizes,type TvUiSize} from './webos/ui-size';
import {readTvBufferMb,saveTvBufferMb,tvBufferOptions,readTvSystemMemory,formatTvMemory,type TvBufferMb} from './webos/tv-buffer';

const groups=[
  {id:'appearance',name:'Appearance',icon:Palette},
  {id:'playback',name:'Playback',icon:PlayCircle},
  {id:'subtitles',name:'Subtitles',icon:Captions},
  {id:'profile',name:'Profile & Discover',icon:Users},
  {id:'services',name:'Streaming services',icon:Server},
  {id:'shortcuts',name:'Keyboard shortcuts',icon:Keyboard},
  {id:'updates',name:'Updates',icon:Download},
] as const;
type Group=typeof groups[number]['id'];
const television=isWebOS||isAndroidTV;

// Debrid, as in Stremio: Torrentio sources come through the service, and files
// it already holds play at once. The key is kept on this device only.
function DebridSettings(){
  const [saved,setSaved]=useState(savedDebrid);
  const [provider,setProvider]=useState(saved?.provider??debridProviders[0].id);
  const [key,setKey]=useState('');
  const [message,setMessage]=useState<{text:string;tone:'warning'|'success'}>();
  const chosen=debridProviders.find(item=>item.id===provider)??debridProviders[0];
  const current=debridProviders.find(item=>item.id===saved?.provider);
  function save(){
    if(!validDebridKey(key)){setMessage({text:'Paste the API key from '+chosen.keyPage+'.',tone:'warning'});return;}
    const next={provider,key:key.trim()};
    if(!saveDebrid(next)){setMessage({text:'Could not save your key. Check storage on this device.',tone:'warning'});return;}
    setSaved(next);setKey('');
    setMessage({text:'Saved. Torrentio sources now come through '+chosen.name+'.',tone:'success'});
  }
  function remove(){
    if(!saveDebrid(undefined)){setMessage({text:'Could not remove your key. Check storage on this device.',tone:'warning'});return;}
    setSaved(undefined);setKey('');setMessage({text:isTizenStandalone?'Account removed. Your separate peer-search preference is unchanged.':'Removed. Torrentio sources play as torrents again.',tone:'success'});
  }
  return <div className="settings-card">
    <h2>Debrid</h2>{isTizenStandalone&&<p>Optional. This TV stores one account for all its Hasimio profiles. When you request direct links, it sends the key to Torrentio over HTTPS so Torrentio can use the selected service. Peer search is a separate option under Extensions.</p>}
    <p>{current?<>Key saved for <strong>{current.name}</strong>{!isTizenStandalone&&<> (ending {saved!.key.slice(-4)})</>}. Sources marked with a plus, such as [RD+], can play without peers.</>:'Optional. Use a debrid account to play cached Torrentio sources without waiting for peers. Your key is saved on this device only.'}</p>
    <label className="settings-field">Service<select value={provider} onChange={event=>{setProvider(event.target.value);setKey('');setMessage(undefined);}}>{debridProviders.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label className="settings-field">API key<input type="password" autoComplete="off" spellCheck={false} placeholder={'From '+chosen.keyPage} value={key} onChange={event=>{setKey(event.target.value);setMessage(undefined);}}/></label>
    <div className="settings-actions"><button className="button primary" onClick={save}>Save</button>{saved&&<button className="button secondary" onClick={remove}>Remove</button>}</div>
    {message&&<p className="settings-saved" role="status" data-status-tone={message.tone}>{message.text}</p>}
  </div>;
}

export default function Settings({updateState}:{updateState?:UpdateState}){
  const sections=groups.filter(item=>item.id!=='updates'||desktop);
  const sectionName=(item:typeof groups[number])=>item.id==='updates'&&updateState?.status==='ready'?'Updates · Ready':item.name;
  const [group,setGroup]=useState<Group>('appearance');
  const [saveFailed,setSaveFailed]=useState(false);
  const [tvUiSize,setTvUiSize]=useState(readTvUiSize);
  const [tvBuffer,setTvBuffer]=useState(readTvBufferMb);
  const [tvMemory,setTvMemory]=useState(readTvSystemMemory);
  const chooseTvBuffer=(size:TvBufferMb)=>{const saved=saveTvBufferMb(size);setSaveFailed(!saved);if(saved)setTvBuffer(size);};
  const chooseTvUiSize=(size:TvUiSize)=>{const saved=saveTvUiSize(size);setSaveFailed(!saved);if(saved){setTvUiSize(size);requestAnimationFrame(()=>{const active=document.activeElement;if(active instanceof HTMLElement)active.scrollIntoView({block:'nearest',inline:'nearest'});});}};
  const settings=usePlayerSettings();
  const engine=useEngine();
  const theme=selectedTheme(settings);
  const crimson=theme==='crimson';
  const profile=currentProfile();
  const languages=[...new Set([settings.subtitleLanguage,...(settings.audioLanguage?[settings.audioLanguage]:[]),...subtitleLanguages])].sort((a,b)=>languageName(a).localeCompare(languageName(b)));
  const update=(next:Partial<PlayerSettings>)=>{
    if(isTizenStandalone && next.showWatchedInDiscover!==undefined){
      try{tvProfile.setItem(tvWatchedKey,next.showWatchedInDiscover?'show':'hide');window.dispatchEvent(new Event('hasimio:settings'));setSaveFailed(false);return true;}
      catch{setSaveFailed(true);return false;}
    }
    const saved=savePlayerSettings({...playerSettings(),...next});
    setSaveFailed(!saved);
    return saved;
  };
  const hide=(id:Group)=>!television&&group!==id;
  return <section className={'app-settings'+(television?'':' grouped-settings')}>
    <div className="section-intro"><h1>Settings</h1>
      {!television&&<select className="settings-jump" aria-label="Settings section" value={group} onChange={event=>setGroup(event.target.value as Group)}>
        {sections.map(item=><option key={item.id} value={item.id}>{sectionName(item)}</option>)}
      </select>}
    </div>
    {!television&&<div className="settings-nav" role="group" aria-label="Settings sections">
      {sections.map(item=><button key={item.id} type="button" aria-pressed={group===item.id} aria-controls={'settings-'+item.id} onClick={()=>setGroup(item.id)}>
        <item.icon size={18} aria-hidden="true"/>{sectionName(item)}
      </button>)}
      <small>Hasimio v{appVersion}</small>
    </div>}
    <div className="settings-content">
    {saveFailed&&<p role="alert" className="error">Could not save your changes. Check storage on this device and try again.</p>}
    {/* Keep drafts mounted when switching between groups. TV remotes retain one continuous page. */}
    <div id="settings-appearance" hidden={hide('appearance')}>
    {isTizenStandalone&&<section className="settings-card" aria-label="TV interface size"><h2>TV interface size</h2><p>Choose the size of text, posters and remote controls. Changes take effect immediately on this TV and do not change video resolution.</p><div className="samsung-size-options" role="group" aria-label="Interface zoom">{tvUiSizes.map(size=><button key={size} type="button" className="button secondary samsung-size-option" aria-pressed={tvUiSize===size} aria-label={`${size}% interface size`} onClick={()=>chooseTvUiSize(size)}><span>{size}%<small>{size===150?'Large (default)':size===100?'Original':size===115?'Medium':'Comfortable'}</small></span></button>)}</div><small role="status">Current size: {tvUiSize}%. Saved on this TV.</small></section>}
    {isTizenStandalone&&<section className="settings-card samsung-buffer-settings" aria-label="TV buffer and memory"><h2>TV buffer &amp; memory</h2><p>Choose the buffer target for the next HLS or peer playback. Smaller values use less memory.</p><label className="settings-field">Playback buffer target<select aria-label="Playback buffer target" value={tvBuffer} onChange={event=>chooseTvBuffer(Number(event.target.value) as TvBufferMb)}>{tvBufferOptions.map(size=><option key={size} value={size}>{size} MB{size===16?' (lower memory)':size===30?' (recommended)':' (more buffering)'}</option>)}</select></label><div className="samsung-memory-values" aria-live="polite"><div><small>TV system RAM</small><strong>{formatTvMemory(tvMemory.total)}</strong></div><div><small>Available now</small><strong>{formatTvMemory(tvMemory.available)}</strong></div></div><div className="settings-actions"><button className="button secondary" onClick={()=>setTvMemory(readTvSystemMemory())}>Refresh memory</button></div><small>{tvBuffer} MB applies to the HLS media buffer target and Hasimio Player’s peer-data cache. The TV controls its decoder buffers separately; this is not a total memory limit.</small></section>}
    <section className="settings-card appearance-settings" aria-label="Appearance">
      <h2>Appearance</h2>
      <div className="theme-choices" role="group" aria-label="Choose a theme">
        <button type="button" className="theme-choice crimson" aria-pressed={crimson} onClick={()=>update({interfaceTheme:'crimson'})}>
          <span className="theme-sample" aria-hidden="true"><i/><i/><i/></span>
          <span><strong>Crimson</strong><small>Red, ivory and charcoal</small></span>
          {crimson&&<Check size={18}/>}
        </button>
        {(['cinema','oled'] as const).map(appearance=><button type="button" className={'theme-choice '+appearance} key={appearance}
          aria-pressed={!crimson&&settings.appearance===appearance} onClick={()=>update({appearance,interfaceTheme:'classic'})}>
          <span className="theme-sample" aria-hidden="true"><i/><i/><i/></span>
          <span><strong>{appearance==='cinema'?'Cinema':'OLED black'}</strong>
            <small>{appearance==='cinema'?'Amber and warm charcoal':'Ice blue on pure black'}</small>
          </span>
          {!crimson&&settings.appearance===appearance&&<Check size={18}/>}
        </button>)}
      </div>
      <label className="settings-toggle"><input type="checkbox" checked={settings.showTitlesBelowPosters} onChange={event=>update({showTitlesBelowPosters:event.target.checked})}/>Show titles below posters</label>
      <label className="settings-field playback-palette-field">Playback palette
        <select value={settings.sourcePalette} onChange={event=>update({sourcePalette:event.target.value==='mineral'?'mineral':'graphite'})}>
          <option value="graphite">Graphite</option><option value="mineral">Mineral</option>
        </select>
      </label>
      <label className="settings-field panel-corner-field">Panel corners<select value={settings.panelCorners} onChange={event=>update({panelCorners:event.target.value==='rounded'?'rounded':'square'})}>
        <option value="square">Square</option><option value="rounded">Rounded</option>
      </select></label>
    </section>
    <PaletteEditor key={theme} theme={theme} value={themeColors(settings)} onSave={palette=>update({[themeKeys[theme]]:palette})}/>
    </div>
    <div id="settings-profile" hidden={hide('profile')}>
    <div className="settings-card">
      <h2>Profile</h2>
      <div className="settings-profile-row">
        <span className={'profile-avatar profile-color-'+(profile?.color??0)} aria-hidden="true">{profile?.name.slice(0,1).toUpperCase()||'?'}</span>
        <div>
          <strong>{profile?.name||'My profile'}</strong>
          <p>Each profile keeps its own library, watch progress, and preferences.</p>
        </div>
        <button className="button secondary" onClick={()=>{deviceSync.capture();requestProfilePicker();location.reload();}}><Users size={16}/> Switch profile</button>
      </div>
    </div>
    <div className="settings-card">
      <h2>Discover</h2>
      <label className="settings-field">Watched titles in Discover<select value={settings.showWatchedInDiscover?'show':'hide'} onChange={event=>update({showWatchedInDiscover:event.target.value==='show'})}><option value="hide">Hide watched titles</option><option value="show">Show watched titles</option></select></label>
      <p>This applies to finished movies and series you’ve caught up on. They’ll still appear in search and your library.</p>
    </div>
    </div>
    <div id="settings-playback" hidden={hide('playback')}>
    <div className="settings-card">
      <h2>Playback</h2>
      <label className="settings-field">Preferred audio language<select value={settings.audioLanguage} onChange={event=>update({audioLanguage:event.target.value})}><option value="">Source default</option>{languages.map(code=><option key={code} value={code}>{languageName(code)}</option>)}</select></label>
      {(['movie','series','anime'] as const).map(kind=><label key={kind} className="settings-field">{kind==='movie'?'Movie quality':kind==='series'?'Series quality':'Anime quality'}<select value={preferredQualityFor(settings,kind)} onChange={event=>update({[qualityKeys[kind]]:event.target.value as PreferredQuality})}>{preferredQualities.map(quality=><option key={quality} value={quality}>{quality==='Auto'?'Auto (1080p preferred)':quality==='2K'?'2K · 1440p':quality==='4K'?'4K · 2160p':quality}</option>)}</select></label>)}
      <label className="settings-field">{isTizenStandalone?'Featured Play button':'Play and Continue watching'}<select value={settings.directPlay?'direct':'details'} onChange={event=>update({directPlay:event.target.value==='direct'})}><option value="direct">Play directly</option><option value="details">Open details first</option></select></label>
      {isTizenStandalone&&<p>Continue Watching cards always open More Info. Choose Resume there, or remove a title from the row without clearing its progress.</p>}
      <label className="settings-toggle"><input type="checkbox" checked={settings.autoPlayNext} onChange={event=>update({autoPlayNext:event.target.checked})}/>Play the next episode automatically</label>
      <details className="settings-help"><summary>How Hasimio chooses a source</summary>
        <p>Automatic playback tries your preferred audio language first, then other playable sources if the matching ones fail. It also favors cached debrid files, matching subtitles and your preferred quality. If that quality is unavailable, it tries the closest lower one. You can always pick a source in title details.</p>
      </details>
    </div>
    </div>
    <div id="settings-subtitles" hidden={hide('subtitles')}>
    <div className="settings-card">
      <h2>Subtitles</h2>
      <label className="settings-field">Preferred subtitle language<select value={settings.subtitleLanguage} onChange={event=>update({subtitleLanguage:event.target.value,autoSubtitles:true})}>{languages.map(code=><option key={code} value={code}>{languageName(code)}</option>)}</select></label>
      <label className="settings-toggle"><input type="checkbox" checked={settings.autoSubtitles} onChange={event=>update({autoSubtitles:event.target.checked})}/>{isTizenStandalone?"Automatically select matching embedded tracks (direct playback)":"Automatically load my preferred subtitles"}</label>
      <p>{isTizenStandalone?'In Hasimio Player, press Down twice for Subtitles. Search OpenSubtitles to look for an IMDb movie or episode in your preferred language. The title or episode ID is only sent when you choose Search. Direct playback uses compatible embedded tracks.':'If a matching track is missing, Hasimio looks online. You can change the language, size and timing in the player.'}</p>
    </div>
    </div>
    <div id="settings-services" hidden={hide('services')}>
    <div className="settings-card">
      <h2>Streaming service</h2>
      <EnginePanel engine={engine}/>
    </div>
    <DebridSettings/>
    </div>
    <div id="settings-shortcuts" hidden={hide('shortcuts')}>
    {isWebOS?<p className="settings-saved">Hasimio {editionLabel(isTizenStandalone,appVersion)}</p>:<div className="settings-card">
      <h2>Keyboard shortcuts</h2>
      <dl className="settings-shortcuts">
        <div><dt><kbd>/</kbd></dt><dd>Focus search</dd></div>
        <div><dt><kbd>Space</kbd> / <kbd>K</kbd></dt><dd>Play or pause video</dd></div>
        <div><dt><kbd>←</kbd> / <kbd>→</kbd></dt><dd>Seek 10 seconds or move along shelves and calendar days</dd></div>
        <div><dt><kbd>M</kbd></dt><dd>Mute or unmute player</dd></div>
        <div><dt><kbd>F</kbd></dt><dd>Toggle fullscreen</dd></div>
        <div><dt><kbd>C</kbd></dt><dd>Open subtitle options in player</dd></div>
        <div><dt><kbd>P</kbd> / <kbd>N</kbd></dt><dd>Previous or next episode in player</dd></div>
        <div><dt><kbd>Esc</kbd></dt><dd>Close dialogs or menus</dd></div>
      </dl>
      {television&&<p className="settings-saved">Hasimio v{appVersion}</p>}
    </div>}
    </div>
    {desktop&&<div id="settings-updates" hidden={hide('updates')}>
      <UpdatePanel state={updateState}/>
    </div>}
    </div>
  </section>;
}


