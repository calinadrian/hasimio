// After npm run build, run node scripts/package-windows-preview.mjs on Windows.
// Only the staged copy gets a preview identity. Never install, launch, or publish it.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {cp,mkdir,mkdtemp,readFile,readdir,rename,rm,symlink,unlink,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import asar from '@electron/asar';
import yaml from 'js-yaml';

const root=fileURLToPath(new URL('../',import.meta.url));
const cache=path.join(root,'.cache'),destination=path.join(root,'release','preview');
const productName='Hasimio Preview',appId='app.hasimio.desktop.preview',name='hasimio-preview';
// Keep this stable across builds. Browser storage is tied to the engine's origin.
const port=11477;
const readText=file=>readFile(file,'utf8');
const digest=data=>createHash('sha256').update(data).digest('hex');
const hashFile=async file=>digest(await readFile(file));

function previewMain(source){
  // Fail closed on changes to the production startup path.
  const replace=(from,to)=>{
    assert.equal(source.split(from).length,2,'Review preview packaging for '+from);
    source=source.replace(from,to);
  };
  replace("const APP_ID='app.hasimio.desktop';","const APP_ID='"+appId+"';");
  replace("app.setName('Hasimio');",[
    "app.setName('"+productName+"');",
    "const previewProfile=path.join(app.getPath('appData'),app.getName());",
    "fs.mkdirSync(previewProfile,{recursive:true});",
    "app.setPath('userData',previewProfile);",
    "app.setPath('sessionData',previewProfile);",
    "const previewCache=path.join(process.env.LOCALAPPDATA||previewProfile,app.getName(),'cache');",
  ].join('\n'));
  replace("title:'Hasimio'","title:'"+productName+"'");
  // The engine resolves cache paths while importing its modules, before receiving IPC.
  replace("{serviceName:'Hasimio Engine'}",
    "{serviceName:'Hasimio Preview Engine',env:{...process.env,HASIMIO_CACHE_DIR:previewCache}}");
  replace("import electronUpdater from 'electron-updater';",'');
  replace('updater:app.isPackaged?electronUpdater.autoUpdater:null,','updater:null,');
  assert.ok(!source.includes('electronUpdater'));
  return source;
}

async function build(stage){
  const manifest=JSON.parse(await readText(path.join(root,'package.json')));
  const version=manifest.version+'-preview.1';
  const installer='Hasimio-Preview-Setup-'+version+'.exe';
  const config=yaml.load(await readText(path.join(root,'electron-builder.yml')));
  const modules=path.join(root,'node_modules');
  const electronDist=path.join(modules,'electron','dist');
  const cli=path.join(modules,'electron-builder','cli.js');
  const output=path.join(stage,'out');
  const index=await readText(path.join(root,'dist','index.html'));
  assert.ok(index.includes('/assets/'),'Run npm run build before packaging the preview.');
  assert.equal(manifest.main,'electron/main.mjs');
  for(const folder of ['dist','resources','build','electron','server','shared']){
    await cp(path.join(root,folder),path.join(stage,folder),{recursive:true});
  }
  const main=previewMain(await readText(path.join(stage,manifest.main)));
  await writeFile(path.join(stage,manifest.main),main);
  await writeFile(path.join(stage,'shared','engine-port.mjs'),'export const ENGINE_PORT='+port+';\n');
  Object.assign(manifest,{name,productName,version});
  delete manifest.repository;
  delete manifest.dependencies['electron-updater'];
  await writeFile(path.join(stage,'package.json'),JSON.stringify(manifest,null,2));

  Object.assign(config,{appId,productName,publish:null,electronDist,npmRebuild:false});
  config.directories.output=output;
  Object.assign(config.win,{signExecutable:false,publish:null,executableName:productName});
  Object.assign(config.nsis,{
    artifactName:installer,shortcutName:productName,uninstallDisplayName:productName,
    oneClick:false,perMachine:false,allowElevation:false,packElevateHelper:false,runAfterFinish:false,
  });
  delete config.nsis.guid; // electron-builder derives the uninstall GUID from the preview appId.
  await writeFile(path.join(stage,'electron-builder.yml'),yaml.dump(config));

  // Use the installed runtime and local tool cache. Keep builder locks and temporary
  // output in this invocation's directory, even under a redirected LOCALAPPDATA.
  const localTools=[process.env.ELECTRON_BUILDER_CACHE,
    process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'electron-builder','Cache'),
    path.join(homedir(),'AppData','Local','electron-builder','Cache'),
  ].find(folder=>folder&&existsSync(folder));
  const tools=path.join(stage,'tools');
  await mkdir(tools);
  if(localTools)await cp(localTools,tools,{recursive:true});
  // The cached icon converter is CommonJS. It must not inherit the app's ESM package type.
  await writeFile(path.join(tools,'package.json'),'{"type":"commonjs"}');
  const env={...process.env,ELECTRON_BUILDER_CACHE:tools,CSC_IDENTITY_AUTO_DISCOVERY:'false',
    npm_config_offline:'true',npm_config_cache:path.join(stage,'npm'),TEMP:stage,TMP:stage};
  for(const key of ['CSC_LINK','WIN_CSC_LINK','GH_TOKEN','GITHUB_TOKEN'])delete env[key];
  const link=path.join(stage,'node_modules');
  await symlink(modules,link,'junction');
  try{
    execFileSync(process.execPath,[cli,'--win','nsis','--x64','--publish','never'],{
      cwd:stage,env,stdio:'inherit',windowsHide:true,
    });
  }finally{
    await unlink(link);
  }

  const resources=path.join(output,'win-unpacked','resources');
  const archive=path.join(resources,'app.asar');
  const packed=file=>asar.extractFile(archive,path.normalize(file));
  const pkg=JSON.parse(packed('package.json'));
  assert.deepEqual([pkg.name,pkg.productName,pkg.version,pkg.main],[name,productName,version,manifest.main]);
  assert.equal(packed(manifest.main).toString(),main);
  assert.equal(packed('shared/engine-port.mjs').toString(),'export const ENGINE_PORT='+port+';\n');
  assert.ok(!existsSync(path.join(resources,'app-update.yml')),'Unexpected update feed');
  for(const dep of Object.keys(manifest.dependencies))packed('node_modules/'+dep+'/package.json');
  const files=(await readdir(path.join(stage,'dist'),{recursive:true,withFileTypes:true}))
    .filter(entry=>entry.isFile()).map(entry=>path.relative(stage,path.join(entry.parentPath,entry.name)));
  for(const file of [...files,'electron/preload.cjs','electron/engine-process.mjs','resources/icon.png','server/engine.mjs','server/service.mjs']){
    assert.equal(digest(packed(file)),await hashFile(path.join(root,file)),file+' changed while packaging');
  }
  const ffmpeg='node_modules/ffmpeg-static/ffmpeg.exe';
  assert.equal(await hashFile(path.join(resources,'app.asar.unpacked',ffmpeg)),await hashFile(path.join(root,ffmpeg)));

  // Verify the actual installer payload without executing its setup program.
  const exe=path.join(output,installer),verify=path.join(stage,'verify');
  const zip=(await readdir(tools,{recursive:true})).find(file=>file.endsWith('7za.exe'));
  assert.ok(zip,'Could not locate electron-builder’s 7-Zip tool');
  const payload=['resources/app.asar','resources/app.asar.unpacked/'+ffmpeg,productName+'.exe'];
  execFileSync(path.join(tools,zip),['x','-t7z','-y','-o'+verify,exe,...payload],{windowsHide:true});
  for(const file of payload){
    assert.equal(await hashFile(path.join(verify,file)),await hashFile(path.join(output,'win-unpacked',file)),file);
  }
  const hash=await hashFile(exe);
  await mkdir(destination,{recursive:true});
  const target=path.join(destination,installer);
  await rename(exe,target);
  await writeFile(target+'.sha256',hash+'  '+installer+'\n');
  console.log('Verified '+productName+' '+version+' with '+files.length+' UI files and the embedded engine.');
  console.log(target+'\nSHA256 '+hash);
}

assert.equal(process.platform,'win32','Build this Windows installer on Windows.');
await mkdir(cache,{recursive:true});
const stage=await mkdtemp(path.join(cache,'win-preview-'));
try{
  await build(stage);
}finally{
  if(path.dirname(stage)===cache&&!existsSync(path.join(stage,'node_modules'))){
    await rm(stage,{recursive:true,force:true,maxRetries:4,retryDelay:250});
  }
}
