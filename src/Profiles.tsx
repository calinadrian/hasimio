import {useLayoutEffect,useEffect,useRef,useState} from 'react';
import App from './App';
import {ArrowLeft,Check,Plus,UserRound} from 'lucide-react';
import {BrandMark} from './TopNavigation';
import {createProfile,currentProfile,profileLimit,profilePickerRequested,profiles,removeProfile,renameProfile,selectProfile,type Profile} from './profile-storage';
import {applyInterfaceTheme} from './interface-palette';
import {playerSettings} from './preferences';
import './profiles.css';

const colors=['Blue','Orange','Purple','Green','Pink','Teal'];
// With a single profile there is nothing to choose, so the app opens straight away. The picker still
// appears for several profiles, for a sync link, and when Switch profile asked for it.
function onlyProfile(){
  try{
    const list=profiles();
    if(list.length!==1||profilePickerRequested()||location.hash.startsWith('#sync-link='))return undefined;
    selectProfile(list[0].id);return list[0];
  }catch{return undefined;}
}
export default function Profiles(){
  const [selected,setSelected]=useState<Profile|undefined>(onlyProfile),[list,setList]=useState<Profile[]>([]),[error,setError]=useState('');
  const [managing,setManaging]=useState(false),[editing,setEditing]=useState<Profile|'new'>(),[name,setName]=useState(''),[color,setColor]=useState(0),[deleting,setDeleting]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{try{setList(profiles());}catch(problem){setError(problem instanceof Error?problem.message:'Profiles are unavailable. Check device storage.');}},[]);
  useEffect(()=>{if(selected)return;const frame=requestAnimationFrame(()=>root.current?.querySelector<HTMLElement>(editing?'input':'.profile-card')?.focus());return()=>cancelAnimationFrame(frame);},[selected,editing,list.length,managing]);
  function act(work:()=>void){try{setError('');work();}catch(problem){setError(problem instanceof DOMException?'The change could not be saved. Device storage may be full or unavailable.':problem instanceof Error?problem.message:'The change could not be saved. Check device storage.');}}
  function edit(profile:Profile|'new'){setError('');setDeleting(false);setEditing(profile);setName(profile==='new'?'':profile.name);setColor(profile==='new'?list.length%colors.length:profile.color);}
  useLayoutEffect(()=>{if(!selected)return applyInterfaceTheme(playerSettings());},[selected]);
  if(selected&&currentProfile())return <App/>;
  return <div className="profiles-screen" ref={root}><header className="profiles-brand"><BrandMark/>hasimio</header><main className="profiles-content">
    {editing?<><button className="profile-back button secondary" onClick={()=>{setEditing(undefined);setDeleting(false);setError('');}}><ArrowLeft size={16}/>Back to profiles</button><h1>{editing==='new'?'Add profile':'Edit profile'}</h1><form className="profile-form" onSubmit={event=>{event.preventDefault();act(()=>{if(editing==='new')createProfile(name,color);else renameProfile(editing.id,name,color);setList(profiles());setEditing(undefined);setDeleting(false);});}}>
      <div className={'profile-avatar profile-color-'+color} aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase()||<UserRound size={38}/>}</div>
      <label>Profile name<input aria-label="Profile name" value={name} maxLength={32} required onChange={event=>setName(event.target.value)} autoComplete="off"/></label>
      <fieldset className="profile-colors">
        <legend>Avatar color <span>{colors[color]}</span></legend>
        <div>{colors.map((label,index)=><button type="button" className={'profile-color-'+index} key={label}
          title={label} aria-label={label} aria-pressed={color===index} onClick={()=>setColor(index)}>
          {color===index&&<Check size={18} aria-hidden="true"/>}
        </button>)}</div>
      </fieldset>
      <button className="button primary" disabled={!name.trim()}>Save profile</button>
    </form>{editing!=='new'&&list.length>1&&(deleting?<div className="profile-delete"><p>Remove “{editing.name}” and its saved data from this device? Its other connected devices keep their data.</p><button className="button secondary" onClick={()=>act(()=>{removeProfile(editing.id);void (globalThis as {hasimioDesktop?:{trakt?:(id:string,action:string)=>Promise<unknown>}}).hasimioDesktop?.trakt?.(editing.id,'disconnect').catch(()=>setError('Profile removed. Revoke Trakt access in your Trakt account.'));setList(profiles());setEditing(undefined);setDeleting(false);})}>Remove profile</button><button className="button secondary" onClick={()=>setDeleting(false)}>Keep profile</button></div>:<button className="profile-remove button secondary" onClick={()=>setDeleting(true)}>Remove profile from this device</button>)}</>:<>
      <h1>{location.hash.startsWith('#sync-link=')?'Choose a profile to connect':managing?'Manage profiles':'Who’s watching?'}</h1><p>Choose a profile to open its library and watch history.</p><div className="profile-grid">{list.map(profile=><button className="profile-card" key={profile.id} aria-label={(managing?'Edit ':'Watch as ')+profile.name} onClick={()=>managing?edit(profile):act(()=>{selectProfile(profile.id);setSelected(profile);})}><span className={'profile-avatar profile-color-'+profile.color} aria-hidden="true">{profile.name.slice(0,1).toUpperCase()}</span><strong>{profile.name}</strong>{managing&&<small>Edit profile</small>}</button>)}{list.length>0&&list.length<profileLimit&&<button className="profile-card profile-add" onClick={()=>edit('new')}><span className="profile-avatar" aria-hidden="true"><Plus size={32}/></span><strong>Add profile</strong></button>}</div>
      {list.length>0&&<button className="button secondary profile-manage" onClick={()=>setManaging(value=>!value)}>{managing?'Done':'Manage profiles'}</button>}<p className="profile-help">Use Sync devices to share a profile across your phone, TV and computer.</p>
    </>}{error&&<p className="profile-error" role="alert">{error}</p>}{!list.length&&error&&<button className="button secondary" onClick={()=>location.reload()}>Retry</button>}</main></div>;
}
