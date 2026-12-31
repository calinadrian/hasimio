import { useEffect, useState } from 'react';
import { CircleCheck, Download, ExternalLink, LoaderCircle, RefreshCw, RotateCw, Sparkles } from 'lucide-react';

// Present only inside the Hasimio desktop app (electron/preload.cjs).
export type UpdateState = { current: string; status: 'dev' | 'manual' | 'preview' | 'idle' | 'checking' | 'latest' | 'downloading' | 'ready' | 'installing' | 'error'; version?: string; percent?: number; notes?: { title: string; items: string[] }[]; checkedAt?: number; message?: string };
type DesktopApi = { getUpdate(): Promise<UpdateState>; checkForUpdates(): Promise<UpdateState>; installUpdate(): Promise<void>; onUpdate(listener: (state: UpdateState) => void): () => void };
export const desktop = (globalThis as { hasimioDesktop?: DesktopApi }).hasimioDesktop;
const android=Boolean((globalThis as {hasimioAndroid?:boolean}).hasimioAndroid);

export function useUpdates() {
  const [state, setState] = useState<UpdateState>();
  useEffect(() => { if (!desktop) return; void desktop.getUpdate().then(setState); return desktop.onUpdate(setState); }, []);
  return state;
}

function Notes({ state }: { state: UpdateState }) {
  if (!state.notes?.length) return null;
  return <details className="update-notes"><summary>What’s new in {state.version}</summary>{state.notes.map(section => <div key={section.title}>{section.title && <strong>{section.title}</strong>}<ul>{section.items.map(item => <li key={item}>{item}</li>)}</ul></div>)}</details>;
}

/** Shown on every page once a new version is downloaded. */
export function UpdateBanner({ state }: { state?: UpdateState }) {
  if (state?.status !== 'ready' && state?.status !== 'installing') return null;
  return <div className="source-banner update-banner" role="status"><span className="small-puzzle"><Sparkles size={18}/></span><p><strong>Hasimio {state.version} is ready.</strong> {android?'Install the update using Android’s confirmation prompt.':'Restart to update, or it installs when you close Hasimio.'}</p><button className="button primary" disabled={state.status === 'installing'} onClick={() => void desktop?.installUpdate()}>{state.status === 'installing' ? <LoaderCircle size={16} className="spin"/> : <RotateCw size={16}/>} {android?'Install update':'Restart to update'}</button></div>;
}

/** The app's version and update controls, in Settings. */
export function UpdatePanel({ state }: { state?: UpdateState }) {
  if (!desktop) return null;
  if (!state) return <p role="status">Loading update status…</p>;
  const busy = state.status === 'checking' || state.status === 'downloading' || state.status === 'installing';
  const status = { dev: 'Development copy. Installed copies update from GitHub.', preview: 'Local preview. Automatic updates are unavailable in this build.', manual: 'This Mac version updates manually. Download the latest Apple Silicon DMG, quit Hasimio and replace it in Applications.', idle: 'Updates are checked automatically.', checking: 'Checking for updates…', latest: "You're up to date.", downloading: `Downloading ${state.version} · ${state.percent ?? 0}%`, ready: state.message || `Version ${state.version} is ready to install.`, installing: android?'Opening Android installer…':'Restarting to update…', error: state.message || 'The update failed.' }[state.status];
  return <section className="settings-card update-panel" aria-label="App updates">
    <h2>Updates</h2>
    <div className="update-summary">
      <span className="update-symbol" aria-hidden="true">
        {busy?<LoaderCircle size={23} className="spin"/>:state.status==='latest'?<CircleCheck size={23}/>:<Download size={23}/>}
      </span>
      <div>
        <h3>Hasimio {state.current}</h3>
        <p role="status" data-status-tone={state.status==='error'?'error':undefined}>{status}</p>
        {state.status==='downloading'&&<progress aria-label="Update download" value={state.percent} max={100}/>}
      </div>
    </div>
    <Notes state={state}/>
    <div className="update-controls">
      {!!state.checkedAt&&<small>Last checked {new Date(state.checkedAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</small>}
      {state.status==='manual'
        ? <a className="button secondary" href="https://github.com/calinadrian/hasimio/releases" target="_blank" rel="noreferrer"><ExternalLink size={16}/> View Mac downloads</a>
        : state.status==='ready'
          ? <button className="button primary" onClick={()=>void desktop?.installUpdate()}><RotateCw size={16}/> {android?'Install update':'Restart to update'}</button>
          : <button className="button primary" disabled={busy||state.status==='dev'||state.status==='preview'} onClick={()=>void desktop?.checkForUpdates()}><RefreshCw size={16}/> Check for updates</button>}
    </div>
  </section>;
}
