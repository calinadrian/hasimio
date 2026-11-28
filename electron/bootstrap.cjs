// Keep the Mac entry point synchronous so failures while loading ESM modules
// can be recorded before the application window exists.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {format}=require('node:util');
const logDir=process.platform==='darwin'
  ?path.join(os.homedir(),'Library','Logs','Hasimio')
  :process.platform==='win32'
    ?path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'Hasimio','Logs')
    :path.join(process.env.XDG_STATE_HOME||path.join(os.homedir(),'.local','state'),'hasimio');
const logFile=path.join(logDir,'startup.log');
const MAX_LOG_BYTES=512*1024;
let started=false;
try {
  fs.mkdirSync(logDir,{recursive:true});
  if(fs.existsSync(logFile)&&fs.statSync(logFile).size>MAX_LOG_BYTES)fs.truncateSync(logFile,0);
} catch {/* A logging failure must not prevent startup. */}
function log(message) {
  try {
    fs.appendFileSync(logFile,`${new Date().toISOString()} [${process.pid}] ${message}\n`);
  } catch {/* A logging failure must not prevent startup. */}
}
log(`Bootstrap started: ${process.platform}/${process.arch}, Electron ${process.versions.electron}`);
for(const level of ['log','info','warn','error']) {
  const original=console[level].bind(console);
  console[level]=(...args)=>{if(!started)log(format(...args));original(...args);};
}
const {app,dialog}=require('electron');
app.setName('Hasimio');
let failed=false;
function fail(error) {
  log(error?.stack||String(error));
  if(failed)return;
  failed=true;
  clearTimeout(timer);
  dialog.showErrorBox('Hasimio could not start',`${error?.message||error}\n\nStartup details were saved to:\n${logFile}`);
  app.exit(1);
}
function logRuntimeError(error) {
  log(`Runtime error: ${error?.stack||String(error)}`);
}
const timer=setTimeout(()=>fail(new Error('Startup did not finish within 30 seconds.')),30_000);
timer.unref();
app.once('hasimio:startup-ready',()=>{
  started=true;
  clearTimeout(timer);
  process.removeListener('uncaughtException',fail);
  process.removeListener('unhandledRejection',fail);
  process.on('uncaughtException',logRuntimeError);
  process.on('unhandledRejection',logRuntimeError);
  log('Application window loaded');
});
app.once('before-quit',()=>clearTimeout(timer));
app.on('child-process-gone',(_event,details)=>log(`Child process stopped: ${JSON.stringify(details)}`));
process.on('uncaughtException',fail);
process.on('unhandledRejection',fail);
import('./main.mjs').then(()=>log('Main module loaded')).catch(fail);
