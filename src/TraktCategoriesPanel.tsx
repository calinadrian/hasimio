import {useState,useRef} from 'react';
import type {Meta} from './media';
import {currentProfile} from './profile-storage';
import {readLibrary} from './use-saved-list';
import {cachedProgressTitles} from './progress-titles';
import {useTraktCategories,refreshTraktCategories,type CategoryInvoke,type MembershipKind} from './trakt-categories';
const native=()=> (globalThis as {hasimioDesktop?:{trakt?:(profile:string,action:string,input?:unknown)=>Promise<unknown>}}).hasimioDesktop?.trakt;
const idKey=(t:Meta)=>t.type+'|'+t.id;
export function TraktCategoriesPanel({connected,busy}:{connected:boolean;busy:boolean}){
  const categories=useTraktCategories(),[category,setCategory]=useState(''),[query,setQuery]=useState(''),[title,setTitle]=useState(''),[kind,setKind]=useState<MembershipKind>('show'),[s,setS]=useState('1'),[ep,setEp]=useState('1'),[pending,setPending]=useState(false),[message,setMessage]=useState('');const lock=useRef(false);
  if(!connected)return null;
  const cat=categories.find(c=>c.key===category),usable=!!cat&&cat.status==='verified'&&cat.editable;
  const own=(items:()=>Meta[])=>{try{return items();}catch{return [];}};
  const candidates=new Map<string,Meta>();for(const m of [...own(()=>readLibrary().value),...own(cachedProgressTitles),...categories.flatMap(c=>c.titles)])if((m.type==='movie'||m.type==='series')&&(/^(tt\d+|trakt:(movie|series):\d+)$/.test(m.id)))candidates.set(idKey(m),m);
  const q=query.toLocaleLowerCase().trim(),options=[...candidates.values()].filter(m=>!q||m.name.toLocaleLowerCase().includes(q)||m.id===q).sort((a,b)=>a.name.localeCompare(b.name));const target=candidates.get(title);
  const type:MembershipKind=target?.type==='movie'?'movie':cat?.kind==='collection'?'episode':kind;
  const season=type==='episode'||type==='season'?Number(s):undefined,episode=type==='episode'?Number(ep):undefined;
  const valid=(season===undefined||/^\d{1,4}$/.test(s))&&(episode===undefined||/^\d{1,4}$/.test(ep)&&Number(ep)>0);
  const exists=cat?.members.some(m=>m.titleId===target?.id&&m.kind===type&&m.season===season&&m.episode===episode);
  const disabled=!usable||!target||!valid||busy||pending;
  const part=(season===undefined?'':' · season '+season)+(episode===undefined?'':' · episode '+episode);
  async function edit(){
    const bridge=native(),profile=currentProfile()?.id;if(disabled||!profile||!bridge||!cat||!target||lock.current)return;
    lock.current=true;setPending(true);setMessage('');
    const invoke:CategoryInvoke=async<T,>(action:string,input?:unknown)=>{if(currentProfile()?.id!==profile)throw Error('Profile changed.');return await bridge(profile,action,input) as T;};
    try{const result=await invoke<{changed:boolean}>('editCategory',{category:cat.key,operation:exists?'remove':'add',kind:type,titleId:target.id,season,episode});
      const summary=await refreshTraktCategories(profile,invoke);if(currentProfile()?.id===profile)setMessage((result.changed?'Change confirmed by Trakt.':'Trakt already had that membership state.')+(summary.stale||summary.unavailable||summary.error?' Some categories could not be refreshed.':''));
    }catch(error){if(currentProfile()?.id===profile)setMessage(error instanceof Error?error.message.replace(/^Error invoking remote method .*?Error: /,''):'Could not verify the membership change.');}
    finally{lock.current=false;setPending(false);}
  }
  return <section className="settings-card" aria-label="Trakt collection and lists"><h2>Collection & lists</h2>
    <p>These titles appear in Library, not in Watch Later. Importing memberships never marks an item watched. Liked and shared lists, and watchlisted seasons or episodes, are read-only here. Dynamic smart-list searches are not imported as saved titles.</p>
    {categories.length===0?<p>Choose Sync now to fetch these categories.</p>:<><ul>{categories.map(c=><li key={c.key}><strong>{c.name}</strong>: {c.status==='unavailable'?'unavailable, not a confirmed empty list':`${c.rows} memberships · ${c.titles.length} distinct titles · ${c.status==='stale'?'last verified copy':'verified'}`}{c.unmatched>0?` · ${c.unmatched} without a catalog match`:''}{c.error?' · '+c.error:''}{c.unresolved.length>0&&<details><summary>Unidentified records</summary><ul>{c.unresolved.slice(0,100).map((v,i)=><li key={i}>{v}</li>)}</ul>{c.unresolved.length>100&&<p>First 100 shown.</p>}</details>}</li>)}</ul>
    <details><summary>Edit a membership on Trakt</summary><p>Only the selected membership changes. For Collection, select one movie or one specific episode; entire shows or seasons are never changed at once.</p>
    <label className="settings-field">Destination<select aria-label="Destination" value={category} onChange={e=>{setCategory(e.target.value);setTitle('');setQuery('');setMessage('');}}><option value="">Choose Collection or an owned list</option>{categories.filter(c=>c.editable&&c.status==='verified').map(c=><option key={c.key} value={c.key}>{c.name}</option>)}</select></label>
    {usable&&<><label className="settings-field">Find a library title<input value={query} onChange={e=>{setQuery(e.target.value);setTitle('');setMessage('');}} placeholder="Title or IMDb ID"/></label><label className="settings-field">Title<select aria-label="Title" value={title} onChange={e=>{setTitle(e.target.value);setKind('show');setMessage('');}}><option value="">Select a title{options.length>150?' (type to narrow the results)':''}</option>{options.slice(0,150).map(m=><option key={idKey(m)} value={idKey(m)}>{m.name}{m.releaseInfo?' ('+m.releaseInfo+')':''} · {m.type}</option>)}</select></label>
    {target?.type==='series'&&cat?.kind!=='collection'&&<label className="settings-field">Membership type<select aria-label="Membership type" value={kind} onChange={e=>setKind(e.target.value as MembershipKind)}><option value="show">Show</option><option value="season">Season</option><option value="episode">Episode</option></select></label>}
    {target&&season!==undefined&&<label className="settings-field">Season (0 for specials)<input type="number" min="0" max="9999" value={s} onChange={e=>setS(e.target.value)}/></label>}{target&&episode!==undefined&&<label className="settings-field">Episode<input type="number" min="1" max="9999" value={ep} onChange={e=>setEp(e.target.value)}/></label>}
    {target&&valid&&<p>{target.name}{part} · {cat?.name} · {exists?'currently included':'not currently included'}</p>}
    <button type="button" className="button secondary" disabled={disabled} onClick={edit}>{pending?'Checking Trakt…':exists?'Remove this membership from Trakt':'Add this membership on Trakt'}</button></>}{message&&<p role="status">{message}</p>}</details></>}
  </section>;
}
