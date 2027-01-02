import {useState} from 'react';
import {playbackHistory} from './playback-progress';
import type {TraktState} from './use-trakt';
import type {AuditStream,TraktAudit} from './trakt-sync';
import {TraktCategoriesPanel} from './TraktCategoriesPanel';
const n=(value:number)=>value.toLocaleString();
function AuditRow({label,data}:{label:string;data:AuditStream}){
  return <div><h3>{label}</h3><p>{n(data.rows)} received · {n(data.matched)} distinct matches · {n(data.existing)} already present · {n(data.added)} newly present · {n(data.updated)} updated · {n(data.notPresent)} not confirmed{data.duplicates>0?' · '+n(data.duplicates)+' duplicate rows':''}</p></div>;
}
function AuditReport({audit}:{audit:TraktAudit}){
  const {source,destination,reasons}=audit;
  return <div className="settings-card" aria-label="Trakt sync report">
    <h2>Trakt sync report</h2>
    <p>Last successful check: {new Date(audit.checkedAt).toLocaleString()}. These are the latest source and local storage counts, not a count of the cards on the current Library page.</p>
    <div><h3>Received from Trakt</h3>
      <p>Watch Later: <strong>{n(source.watchMovies)} movies, {n(source.watchShows)} shows</strong>{source.watchUnknown?' · '+n(source.watchUnknown)+' other rows':''}.</p>
      <p>Watch history: <strong>{n(source.watchedMovies)} distinct movies, {n(source.watchedShows)} distinct shows, {n(source.watchedEpisodes)} distinct played episodes</strong> ({n(source.watchedMovieRows)} movie rows, {n(source.watchedShowRows)} show rows, {n(source.episodeRows)} episode entries; {n(source.unidentifiedMovies+source.unidentifiedShows)} movie/show rows and {n(source.unidentifiedEpisodes)} played episode entries without an identifiable parent ID).</p>
      <p>Trakt aggregate plays (including rewatches): movies {source.moviePlays===null?'unavailable':n(source.moviePlays)} · episodes {source.episodePlays===null?'unavailable':n(source.episodePlays)}. These are counts, not individual imported watch events.</p>
      <p>Resume positions: {n(source.playbackRows)} received.</p>
    </div>
    <div><h3>Confirmed in this profile</h3>
      <p><strong>{n(destination.saved)} Watch Later titles · {n(destination.trackedTitles)} tracked title keys · {n(destination.progressRecords)} stored progress records.</strong> Includes titles and progress already on this device. {n(destination.representedWatchedShows)} distinct watched Trakt shows have confirmed episode progress.</p>
      <p>{n(destination.confirmedSaved)} new saved titles and {n(destination.confirmedProgress)} new or updated progress records from this check were read back successfully.</p>
    </div>
    {!audit.watchlistVerified&&<p role="status" className="settings-saved">Watch Later contained unidentified entries. Imports of known titles are allowed, but additions to Trakt and deletions on either side were deferred to avoid losing data.</p>}
    <AuditRow label="Watch Later matches" data={audit.watchlist}/>
    <AuditRow label="Watched movie matches" data={audit.movies}/>
    <AuditRow label="Watched episode matches" data={audit.episodes}/>
    <AuditRow label="Resume position matches" data={audit.playback}/>
    {Object.keys(reasons).length>0&&<div><h3>Items needing attention</h3>{Object.entries(reasons).map(([reason,count])=><p key={reason}>{n(count)} · {reason}</p>)}</div>}
    <p>Match counts describe each source separately. The same movie or episode may appear in more than one group; totals should not be added together. A more recent local progress state is kept. The watch history records tracked titles/episodes and their latest state, not every separate rewatch event.</p>
    <p>Unmatched Trakt titles with known IDs/names stay visible in a separate read-only Library category, without invented watch/resume progress. Rows without a reliable identity or title are counted, but cannot be displayed as a genuine title. Collections and personal list memberships have their own verification report below. They do not change the movie/show Watch Later list. Ratings, favorites and dropped items are not imported as tracked watch progress.</p>
  </div>;
}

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
    {s.connected&&(s.audit?<AuditReport audit={s.audit}/>:<div className="settings-card"><h2>Trakt sync report</h2><p>Run Sync now to see source counts, matches and records confirmed in this profile.</p></div>)}
    {s.connected&&<><div className="settings-card" aria-label="Trakt category check"><h2>Trakt category sync status</h2>
      {s.categoryCheckFailed?<p role="status">The latest category check failed. Previous cached categories may be shown below; current completeness is not verified.</p>:s.categorySummary?<p role="status">Last automatic check: {n(s.categorySummary.verified)} verified categories · {n(s.categorySummary.stale)} stale retained · {n(s.categorySummary.unavailable)} unavailable · {n(s.categorySummary.unmatched)} unmatched rows. {s.categorySummary.directoryVerified?'Personal list directory verified.':'Personal list directory is not verified.'}</p>:<p>Category verification is separate from watch history synchronization. Run Sync now to refresh.</p>}
    </div><TraktCategoriesPanel connected={s.connected} busy={s.busy}/></>}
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
