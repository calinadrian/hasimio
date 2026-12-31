/** Real Electron decode check against Hasimio's FFmpeg HLS remux. All media is
 * generated on this PC and served over loopback, without sound or external URLs. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {_electron} from 'playwright';
import ffmpeg from 'ffmpeg-static';
import {createAudioJob,stopAudioJob,probeAudioTracks} from '../server/compatible-audio.mjs';
const require=createRequire(import.meta.url);
const dir=await mkdtemp(path.join(tmpdir(),'hasimio-anime-qa-'));
const hevc=process.argv.includes('--hevc');
const clip=path.join(dir,hevc?'generated-video.mkv':'generated-hi10p.mkv');
const hls=await readFile(path.resolve('node_modules/hls.js/dist/hls.min.js'));
let electron,job,server;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
  await promisify(execFile)(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=480x270:rate=24','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','8','-vf','format=yuv420p10le','-c:v',hevc?'libx265':'libx264','-preset','ultrafast','-threads','2','-g','48','-c:a','aac',clip],{windowsHide:true});
  const data=await readFile(clip),profile=path.join(dir,'profile');
  server=createServer((req,res)=>{
    const u=new URL(req.url,'http://127.0.0.1');
    if(u.pathname==='/video.mkv'){
      const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||''),from=m?Number(m[1]):0,to=m&&m[2]?Math.min(Number(m[2]),data.length-1):data.length-1;
      res.writeHead(m?206:200,{'Content-Type':'video/x-matroska','Content-Length':to-from+1,'Accept-Ranges':'bytes',...(m?{'Content-Range':'bytes '+from+'-'+to+'/'+data.length}:{})});return res.end(data.subarray(from,to+1));
    }
    if(u.pathname==='/hls.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end(hls);}
    if(/^\/(main\.m3u8|init\.mp4|segment-\d+\.m4s)$/.test(u.pathname)&&job)return job.output.serve(req,res,u.pathname.slice(1),job.generation);
    res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><video muted autoplay playsinline></video><script src="/hls.js"></script><script>window.result={};let v=document.querySelector("video");v.muted=true;v.onplaying=()=>window.result.playing=true;v.onerror=()=>window.result.error=v.error?.message;const h=new Hls();h.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)window.result.hlsError=data.details||data.error?.message});h.loadSource("/main.m3u8");h.attachMedia(v);</script>');
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const tracks=await probeAudioTracks(origin+'/video.mkv');
  console.log('Probe',JSON.stringify(tracks));assert.equal(tracks.audioTracks.length,1);
  job=await createAudioJob('a'.repeat(36),0,origin+'/video.mkv',path.basename(clip),0,0);
  for(let i=0;i<200&&job.state==='preparing';i++)await wait(100);
  assert.equal(job.state,'ready',job.log||job.error);
  const main=path.join(dir,'main.cjs');
  await writeFile(main,`const {app,BrowserWindow}=require('electron');app.commandLine.appendSwitch('mute-audio');app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');app.setPath('userData',${JSON.stringify(profile)});app.whenReady().then(()=>{global.win=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});global.win.webContents.setAudioMuted(true);global.win.loadURL(${JSON.stringify(origin)});})`);
  electron=await _electron.launch({executablePath:require('electron'),args:[main]});const page=await electron.firstWindow();
  await page.waitForFunction(()=>window.result?.playing||window.result?.error||window.result?.hlsError,undefined,{timeout:15000});
  if(await page.evaluate(()=>!!window.result?.playing))await page.waitForFunction(()=>document.querySelector('video').currentTime>0.5&&document.querySelector('video').getVideoPlaybackQuality().totalVideoFrames>0);
  const state=await page.evaluate(()=>{const v=document.querySelector('video');return {result:window.result,ready:v.readyState,position:v.currentTime,frames:v.getVideoPlaybackQuality().totalVideoFrames,width:v.videoWidth,height:v.videoHeight}});
  console.log('Decode',JSON.stringify(state));
  assert.ok(state.result.playing&&!state.result.error&&!state.result.hlsError,'Generated 10-bit source failed Electron decode');
}finally{
  await electron?.close();await stopAudioJob(job);if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
  const target=await realpath(dir),parent=await realpath(tmpdir());if(path.dirname(target)===parent&&path.basename(target).startsWith('hasimio-anime-qa-'))await rm(target,{recursive:true,force:true,maxRetries:3,retryDelay:120});
}