import {useState} from 'react';
import {configuredCompanion,companionKey,saveCompanion} from './address';
export default function TizenConnection(){
 const [address,setAddress]=useState(configuredCompanion()||''),[error,setError]=useState(''),[key,setKey]=useState(companionKey());
 return <section className="settings-card tizen-connection">
  <h3>Samsung TV companion</h3>
  <p>Keep Hasimio Engine running on a trusted computer connected to this home network. Direct video sources still depend on the TV's supported formats.</p>
  <label className="settings-field">Computer address<input type="text" aria-label="Companion address" placeholder="http://192.168.1.20:11475" value={address} onChange={event=>setAddress(event.target.value)} /></label>
  <label className="settings-field">Connection key<input type="password" autoComplete="off" spellCheck={false} aria-label="Connection key" value={key} onChange={event=>setKey(event.target.value)} /></label>
  <div className="settings-actions"><button className="button primary" onClick={()=>{try{saveCompanion(address,key);location.reload();}catch(problem){setError(problem instanceof Error?problem.message:'Invalid address');}}}>Save and reconnect</button></div>
  {error&&<p role="alert">{error}</p>}
  <p>The computer must remain on. Use only a computer you trust; this build does not install a Samsung background streaming engine.</p>
 </section>;
}
