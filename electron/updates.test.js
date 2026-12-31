import {describe,it,expect,vi} from 'vitest';
import {EventEmitter} from 'node:events';
import {createUpdates,isLocalPreview,releaseSections} from './updates.mjs';

function fakeUpdater() {
  const emitter=new EventEmitter();
  return Object.assign(emitter,{autoDownload:false,autoInstallOnAppQuit:false,autoRunAppAfterInstall:false,checkForUpdates:vi.fn(),quitAndInstall:vi.fn()});
}
describe('desktop updates',()=>{
  it('distinguishes an unpacked local preview from an installed release with a broken feed',()=>{
    const opts={packaged:true,platform:'win32',hasUpdateConfig:false};
    expect(isLocalPreview({...opts,executablePath:'D:\\Projects\\Hasimio\\review\\win-unpacked\\Hasimio.exe'})).toBe(true);
    expect(isLocalPreview({...opts,executablePath:'C:\\Users\\Test\\AppData\\Local\\Programs\\Hasimio\\Hasimio.exe'})).toBe(false);
    expect(isLocalPreview({...opts,executablePath:'D:\\test\\win-unpacked\\Hasimio.exe',hasUpdateConfig:true})).toBe(false);
    expect(isLocalPreview({...opts,executablePath:'D:\\renamed\\Hasimio.exe',updateMode:'preview',hasUpdateConfig:true})).toBe(true);
    expect(isLocalPreview({...opts,packaged:false,updateMode:'preview'})).toBe(false);
    expect(isLocalPreview({...opts,platform:'darwin',updateMode:'manual'})).toBe(false);
  });
  it('never invokes or installs through the updater in a packaged local preview',async()=>{
    const updater=fakeUpdater();
    const updates=createUpdates({current:'1.0.7',updater,preview:true});
    expect(updates.check()).toEqual({current:'1.0.7',status:'preview'});
    await Promise.resolve();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    expect(updater.autoDownload).toBe(false);
    expect(updater.autoInstallOnAppQuit).toBe(false);
    updater.emit('update-downloaded',{version:'1.0.8'});
    updates.install();
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    expect(updates.get().status).toBe('preview');
  });
  it('retains a true error on failed installed checks, and clears it when the feed confirms latest',async()=>{
    const updater=fakeUpdater(),updates=createUpdates({current:'1.0.7',updater});
    updater.checkForUpdates.mockRejectedValueOnce(new Error('ENOENT: app-update.yml'));
    updates.check();
    await Promise.resolve();await Promise.resolve();await Promise.resolve();await Promise.resolve();
    expect(updates.get()).toMatchObject({status:'error',message:expect.stringContaining('update failed')});
    updater.emit('update-not-available');
    expect(updates.get()).toMatchObject({current:'1.0.7',status:'latest',message:undefined});
  });
  it('never checks or installs automatically for a manual Mac build',async()=>{
    const updater=fakeUpdater();
    const updates=createUpdates({current:'1.0.1',updater,manual:true});
    expect(updates.check()).toEqual({current:'1.0.1',status:'manual'});
    await Promise.resolve();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    expect(updater.autoDownload).toBe(false);
    expect(updater.autoInstallOnAppQuit).toBe(false);
    updater.emit('update-downloaded',{version:'1.0.2'});
    updates.install();
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    expect(updates.get().status).toBe('manual');
  });
  it('offers the official releases link only on the manual Mac panel',async()=>{
    vi.stubGlobal('hasimioDesktop',{});
    try{
      const {createElement}=await import('react');
      const {renderToStaticMarkup}=await import('react-dom/server');
      const {UpdatePanel}=await import('../src/DesktopUpdates.tsx');
      const panel=status=>renderToStaticMarkup(createElement(UpdatePanel,{state:{current:'1.0.1',status}}));
      const manual=panel('manual');
      expect(manual).toContain('href="https://github.com/calinadrian/hasimio/releases"');
      expect(manual).toContain('target="_blank"');
      expect(manual).toContain('updates manually');
      expect(manual).not.toContain('Check for updates');
      expect(panel('idle')).toContain('Check for updates');
      expect(panel('idle')).not.toContain('View Mac downloads');
      expect(panel('preview')).toContain('Local preview. Automatic updates are unavailable in this build.');
      expect(panel('preview')).toMatch(/button[^>]+disabled=""/);
      expect(panel('preview')).not.toContain('up to date');
      expect(panel('latest')).toContain('You&#x27;re up to date.');
      expect(panel('error')).toContain('The update failed.');
    }finally{vi.unstubAllGlobals();}
  });
  it('stays in dev mode without an updater',()=>{const updates=createUpdates({current:'0.1.0'});expect(updates.check().status).toBe('dev');updates.install();expect(updates.get().status).toBe('dev');});
  it('downloads automatically and installs only once ready',()=>{
    const updater=fakeUpdater(),published=[],beforeInstall=vi.fn();
    const updates=createUpdates({current:'0.1.0',updater,publish:s=>published.push(s.status),beforeInstall});
    expect([updater.autoDownload,updater.autoInstallOnAppQuit,updater.autoRunAppAfterInstall]).toEqual([true,true,true]);
    updates.check();expect(updater.checkForUpdates).not.toHaveBeenCalled();
    return Promise.resolve().then(()=>{
      expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
      updates.install();expect(updater.quitAndInstall).not.toHaveBeenCalled();
      updater.emit('update-available',{version:'0.2.0',releaseNotes:'### New\n- Faster starts'});
      updater.emit('download-progress',{percent:42.4});expect(updates.get().percent).toBe(42);
      updater.emit('update-downloaded',{version:'0.2.0'});
      expect(updates.get()).toMatchObject({status:'ready',version:'0.2.0',notes:[{title:'New',items:['Faster starts']}]});
      expect(updates.get().status).toBe('ready');
      updates.install();expect(beforeInstall).toHaveBeenCalled();expect(updater.quitAndInstall).toHaveBeenCalledWith(true,true);
      expect(published).toContain('installing');
    });
  });
  it('keeps a downloaded update ready while checking for a newer one',async()=>{
    const updater=fakeUpdater(),updates=createUpdates({current:'0.1.0',updater});
    updates.check();await Promise.resolve();
    updater.emit('update-available',{version:'0.1.1'});updater.emit('update-downloaded',{version:'0.1.1'});
    expect(updates.check()).toMatchObject({status:'ready',version:'0.1.1'});await Promise.resolve();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
    updates.check();expect(updater.checkForUpdates).toHaveBeenCalledTimes(2); // one check at a time
    updater.emit('update-not-available');expect(updates.get()).toMatchObject({status:'ready',version:'0.1.1'});
    await Promise.resolve();updates.check();await Promise.resolve();
    updater.emit('error',new Error('net::ERR_INTERNET_DISCONNECTED'));expect(updates.get()).toMatchObject({status:'ready',version:'0.1.1'});
    updates.check();await Promise.resolve();
    updater.emit('update-available',{version:'0.1.2'});expect(updates.get()).toMatchObject({status:'downloading',version:'0.1.2'});
    updater.emit('update-downloaded',{version:'0.1.2'});expect(updates.get()).toMatchObject({status:'ready',version:'0.1.2'});
  });
  it('treats an empty release list as up to date and explains network errors',()=>{
    const updater=fakeUpdater(),updates=createUpdates({current:'0.1.0',updater});
    updater.emit('error',new Error('No published versions on GitHub'));expect(updates.get().status).toBe('latest');
    updater.emit('error',new Error('net::ERR_INTERNET_DISCONNECTED'));expect(updates.get()).toMatchObject({status:'error',message:expect.stringContaining('No connection')});
  });
  it('turns GitHub release HTML into sections',()=>{
    expect(releaseSections('<h3>Fixed</h3><ul><li>Audio &amp; subtitles</li></ul><script>x</script>')).toEqual([{title:'Fixed',items:['Audio & subtitles']}]);
    expect(releaseSections(null)).toEqual([]);
  });
  it('keeps release notes readable when they contain an impossible character reference',()=>{
    expect(releaseSections('<ul><li>Fixed &#x110000; and &#99999999999; &#128512;</li></ul>')).toEqual([{title:'',items:['Fixed &#x110000; and &#99999999999; \u{1F600}']}]);
  });
});
