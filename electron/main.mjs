// Hasimio desktop app: runs Hasimio Engine in a utility process and shows the Hasimio UI it serves.
import {safeStorage} from 'electron';
import {createTrakt} from './trakt.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {app,BrowserWindow,dialog,ipcMain,Menu,screen,session,shell,utilityProcess} from 'electron';
import {watchPointerActivity} from './player-activity.mjs';
import {buildContextMenuTemplate} from './context-menu.mjs';
import {createPictureInPicture} from './picture-in-picture.mjs';
import electronUpdater from 'electron-updater';
import {createUpdates,isLocalPreview} from './updates.mjs';
import {ENGINE_PORT} from '../shared/engine-port.mjs';

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const APP_ID='app.hasimio.desktop';
const HOUR=60*60_000;
const icon=path.join(app.getAppPath(),'resources','icon.png');

let win;let pictureInPicture;let engine;let origin;let quitting=false;let engineStopped=false;

app.setName('Hasimio');
// Keep the existing profile and its saved data while disabling Chromium's HTTP disk cache.
app.commandLine.appendSwitch('disable-http-cache');
if(process.platform==='win32')app.setAppUserModelId(APP_ID);
const primary=app.requestSingleInstanceLock();

/** Written right before an update installs and read on the next start, to log the version change. */
const updateMarker=path.join(app.getPath('userData'),'update.json');
let afterUpdate;
try {if(primary){afterUpdate=JSON.parse(fs.readFileSync(updateMarker,'utf8'));fs.rmSync(updateMarker);}}catch {/* no update just happened */}

const packagedUpdateMode=app.isPackaged?JSON.parse(fs.readFileSync(path.join(app.getAppPath(),'package.json'),'utf8')).updateMode:undefined;
const localPreview=isLocalPreview({
  packaged:app.isPackaged,platform:process.platform,executablePath:process.execPath,updateMode:packagedUpdateMode,
  hasUpdateConfig:app.isPackaged&&fs.existsSync(path.join(process.resourcesPath,'app-update.yml')),
});
const updates=createUpdates({
  current:app.getVersion(),
  // Only ad-hoc builds opt in. Developer ID builds still use the signed update feed.
  manual:app.isPackaged&&process.platform==='darwin'&&packagedUpdateMode==='manual',
  // Packaged preview builds must never download or auto-install the public release.
  preview:localPreview,
  updater:app.isPackaged&&!localPreview?electronUpdater.autoUpdater:null,
  publish:state=>{if(win&&!win.isDestroyed())win.webContents.send('hasimio:update',state);},
  beforeInstall:()=>{quitting=true;},
});
function installUpdate() {
  if(updates.get().status!=='ready')return;
  try {fs.writeFileSync(updateMarker,JSON.stringify({from:app.getVersion()}));}catch {/* the update still installs */}
  updates.install();
}

/** Sites besides the app itself that may use this engine, e.g. a hosted Hasimio page: %APPDATA%\Hasimio\engine.json. */
function allowedOrigins() {
  try {const config=JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'engine.json'),'utf8'));return Array.isArray(config.allowedOrigins)?config.allowedOrigins.map(String):[];}
  catch {return [];}
}

function startEngine() {
  return new Promise((resolve,reject)=>{
    engine=utilityProcess.fork(path.join(__dirname,'engine-process.mjs'),[],{serviceName:'Hasimio Engine'});
    const timer=setTimeout(()=>reject(new Error('Hasimio Engine did not start within 20 seconds.')),20_000);
    engine.once('message',message=>{
      clearTimeout(timer);
      if(message?.type==='ready')resolve(message.port);
      else reject(Object.assign(new Error(message?.message||'Hasimio Engine could not start.'),{code:message?.code}));
    });
    engine.once('exit',code=>{
      engineStopped=true;clearTimeout(timer);reject(new Error(`Hasimio Engine stopped (code ${code}).`));
      if(!quitting&&origin){dialog.showErrorBox('Hasimio stopped streaming','The streaming engine closed unexpectedly. Hasimio will close; start it again to keep watching.');app.quit();}
    });
    engine.postMessage({port:ENGINE_PORT,uiRoot:path.join(app.getAppPath(),'dist'),allowedOrigins:allowedOrigins()});
  });
}

function showWindow() {
  if(!win||win.isDestroyed())createWindow();
  if(win.isMinimized())win.restore();
  win.show();win.focus();
}

function createWindow() {
  win=new BrowserWindow({
    width:1280,height:820,minWidth:900,minHeight:600,show:false,frame:process.platform!=='win32',title:'Hasimio',backgroundColor:'#000000',icon,autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true},
  });
  const publishWindowState=()=>{if(!win.isDestroyed())win.webContents.send('hasimio:window-state',{maximized:win.isMaximized(),fullscreen:win.isFullScreen()});};
  for(const event of ['maximize','unmaximize','enter-full-screen','leave-full-screen'])win.on(event,publishWindowState);
  watchPointerActivity(win,screen);
  pictureInPicture=createPictureInPicture(win,screen,()=>quitting);
  // Links to other sites open in the browser; the window only ever shows the app.
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https?:\/\//i.test(url))void shell.openExternal(url);return {action:'deny'};});
  win.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(origin+'/')){event.preventDefault();if(/^https?:\/\//i.test(url))void shell.openExternal(url);}});
  win.webContents.on('context-menu',(_event,params)=>{const template=buildContextMenuTemplate(params);if(template.length)Menu.buildFromTemplate(template).popup({window:win});});
  win.once('ready-to-show',()=>win.show());
  win.webContents.once('did-finish-load',()=>app.emit('hasimio:startup-ready'));
  void win.loadURL(origin+'/');
}

async function start() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'File',submenu:[{label:'Quit Hasimio',accelerator:'Ctrl+Q',click:()=>app.quit()}]},
    {role:'editMenu'},{role:'viewMenu'},
  ]));
  session.defaultSession.setPermissionRequestHandler((_contents,permission,callback)=>callback(['fullscreen','clipboard-sanitized-write'].includes(permission)));
  let port;
  try {port=await startEngine();}
  catch(error){
    dialog.showErrorBox('Hasimio could not start',error.code==='EADDRINUSE'?`Another program is using port ${ENGINE_PORT}. If Hasimio Engine (the zip version) is running, close it, then start Hasimio again.`:error.message);
    quitting=true;app.quit();return;
  }
  origin=`http://127.0.0.1:${port}`;
  const trakt=createTrakt({dir:app.getPath('userData'),safeStorage});
  ipcMain.handle('hasimio:trakt',(event,profile,action,input)=>{
    if(event.sender!==win?.webContents||event.senderFrame!==win.webContents.mainFrame||new URL(event.senderFrame.url).origin!==origin)throw Error('Invalid window');
    return trakt(profile,action,input);
  });
  ipcMain.handle('hasimio:window-state',event=>{if(event.sender!==win?.webContents)throw Error('Invalid window');return {maximized:win.isMaximized(),fullscreen:win.isFullScreen()};});
  ipcMain.handle('hasimio:window-action',(event,action)=>{if(event.sender!==win?.webContents)throw Error('Invalid window');if(action==='minimize')win.minimize();else if(action==='maximize'){if(win.isMaximized())win.unmaximize();else win.maximize();}else if(action==='close')win.close();else throw Error('Invalid window action');});
  ipcMain.handle('hasimio:pip',(event,enabled)=>{if(event.sender!==win?.webContents||typeof enabled!=='boolean')throw Error('Invalid player window');return pictureInPicture.set(enabled);});
  ipcMain.handle('hasimio:update-state',event=>{if(event.sender!==win?.webContents)throw Error('Invalid window');return updates.get();});
  ipcMain.handle('hasimio:update-check',event=>{if(event.sender!==win?.webContents)throw Error('Invalid window');return updates.check();});
  ipcMain.handle('hasimio:update-install',event=>{if(event.sender!==win?.webContents)throw Error('Invalid window');return installUpdate();});
  createWindow();
  if(afterUpdate&&afterUpdate.from!==app.getVersion())console.log(`[hasimio] updated from ${afterUpdate.from} to ${app.getVersion()}`);
  // Check soon after starting, hourly, and when Hasimio comes back to the front, so releases reach open copies quickly.
  if(!['dev','manual','preview'].includes(updates.get().status)){setTimeout(()=>updates.check(),10_000);setInterval(()=>updates.check(),HOUR).unref();app.on('browser-window-focus',()=>{if(Date.now()-(updates.get().checkedAt??0)>HOUR/4)updates.check();});}
}

if(!primary)app.quit();
else {
  app.on('second-instance',()=>{if(origin)showWindow();});
  app.whenReady().then(start).catch(error=>{dialog.showErrorBox('Hasimio could not start',error.message);app.quit();});
}

// Closing the window quits Hasimio. The engine stops first, so torrents and converted files are cleaned up.
app.on('window-all-closed',()=>app.quit());
let stoppingEngine=false;
app.on('before-quit',event=>{
  quitting=true;
  if(!engine||engineStopped)return;
  event.preventDefault();
  if(stoppingEngine)return;
  stoppingEngine=true;
  let finished=false;
  const done=()=>{if(finished)return;finished=true;clearTimeout(killTimer);engine.removeListener('exit',done);engineStopped=true;app.quit();};
  const killTimer=setTimeout(()=>{try{engine.kill();}catch{/**/}done();},5000);killTimer.unref();
  engine.once('exit',done);
  engine.postMessage({type:'stop'});
});
