import {useState} from 'react';
import {playbackHistory} from './playback-progress';
import type {TraktState} from './use-trakt';

export default function TraktSettings({state:s}:{state:TraktState}){
  const configured=Boolean(import.meta.env.VITE_TRAKT_CLIENT_ID);
  const [id,setId]=useState<string>(import.meta.env.VITE_TRAKT_CLIENT_ID||''),[redirect,setRedirect]=useState<string>(import.meta.env.VITE_TRAKT_REDIRECT||'https://github.com/calinadrian/hasimio');
  const [kitsu,setKitsu]=useState(''),[imdb,setImdb]=useState(''),[season,setSeason]=useState('1'),[offset,setOffset]=useState('0'),[movie,setMovie]=useState(false);
  const known=[...new Set(Object.keys(playbackHistory()).map(k=>k.match(/:(kitsu:\d+)/)?.[1]).filter(Boolean))];
  const key=kitsu.trim().replace(/^(\d+)$/,'kitsu:$1');
  const valid=/^kitsu:\d+$/.test(key)&&/^tt\d+$/.test(imdb)&&
    (movie||(/^\d{1,3}$/.test(season)&&/^-?\d{1,4}$/.test(offset)));
  return <>
    <div className="settings-card">
      <h2>Trakt</h2>
      <p>Sync this profile’s watch history, playback positions and Watch later list with Trakt. The first sync merges both lists. Later removals from either list apply on both sides. Watch history is never deleted from Trakt.</p>
      {s.connected?<><p>Connected · Syncs every five minutes and after playback. To revoke access, visit <a href="https://app.trakt.tv/settings/apps" target="_blank" rel="noreferrer">Trakt settings</a>.</p>
        <div className="settings-actions"><button className="button primary" disabled={s.busy} onClick={s.sync}>Sync now</button>
        <button className="button secondary" disabled={s.busy} onClick={s.disconnect}>Disconnect on this Mac</button></div></>
        :s.code?<><p>Enter <strong style={{letterSpacing:'0.15em',userSelect:'text'}}>{s.code.code}</strong> on Trakt and approve access. Sync starts after approval.</p>
        <div className="settings-actions"><a className="button primary" href={s.code.url} target="_blank" rel="noreferrer">Open Trakt</a><button className="button secondary" onClick={s.disconnect}>Cancel</button></div></>
        :<>{!configured&&<><p>Use your public Client ID from <a href="https://app.trakt.tv/settings/apps" target="_blank" rel="noreferrer">Trakt API Apps</a>. Enter the same HTTPS redirect URI registered there. Keep your client secret private.</p>
          <label className="settings-field">Client ID<input autoComplete="off" value={id} onChange={e=>setId(e.target.value)}/></label>
          <label className="settings-field">Redirect URI<input type="url" value={redirect} onChange={e=>setRedirect(e.target.value)}/></label></>}
          <div className="settings-actions"><button className="button primary" disabled={s.busy||!id.trim()||!redirect} onClick={()=>s.connect(id,redirect)}>Connect Trakt</button></div></>}
      {s.message&&<p role="status" className="settings-saved">{s.message}</p>}
    </div>
    <div className="settings-card">
      <h2>Anime matching</h2>
      <p>IMDb titles sync automatically. For Kitsu, match each season to the correct IMDb show before connecting. Unmatched Kitsu titles are skipped by Trakt.</p>
      {!s.maps.some(m=>m.kitsu==='kitsu:48233'||m.imdb==='tt28618556'&&m.season===1)&&<div className="settings-actions">
        <button className="button secondary" disabled={s.busy} onClick={()=>s.saveMaps([...s.maps,{kitsu:'kitsu:48233',imdb:'tt28618556',season:1,offset:0,movie:false}])}>Match Lord of Mysteries · Season 1</button>
      </div>}
      {s.maps.map(m=><div className="settings-actions" key={m.kitsu}>{m.kitsu} → {m.imdb} {m.movie?'Movie':'S'+m.season+' · offset '+m.offset}
      <button className="button secondary" disabled={s.busy} onClick={()=>s.saveMaps(s.maps.filter(x=>x!==m))}>Remove</button></div>)}
      <label className="settings-field">Kitsu ID<input list="trakt-kitsu" placeholder="kitsu:48233" value={kitsu} onChange={e=>setKitsu(e.target.value)}/></label>
      <datalist id="trakt-kitsu">{known.map(k=><option key={k} value={k}/>)}</datalist>
      <label className="settings-field">IMDb ID<input placeholder="tt…" value={imdb} onChange={e=>setImdb(e.target.value.trim())}/></label>
      <label className="settings-field">Type<select value={movie?'movie':'series'} onChange={e=>setMovie(e.target.value==='movie')}><option value="series">Series</option><option value="movie">Movie</option></select></label>
      {!movie&&<><label className="settings-field">Trakt season<input type="number" min="0" value={season} onChange={e=>setSeason(e.target.value)}/></label>
      <label className="settings-field">Episode offset<input type="number" value={offset} onChange={e=>setOffset(e.target.value)}/></label>
      <p>Use 0 for identical numbering. Use 12 if Kitsu episode 1 is episode 13 on Trakt.</p></>}
      <div className="settings-actions"><button className="button secondary" disabled={s.busy||!valid||s.maps.some(m=>m.kitsu!==key&&m.imdb===imdb&&m.movie===movie&&(movie||m.season===+season))} onClick={()=>s.saveMaps([...s.maps.filter(m=>m.kitsu!==key),{kitsu:key,imdb,season:+season,offset:+offset,movie}])}>Save match</button></div>
    </div>
  </>;
}
