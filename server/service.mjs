import {extManifest,searchExt} from './ext.mjs';
import {createLiveTv} from './live-tv.mjs';
import {createPeopleIndex} from './people.mjs';
import {createActorPhotos} from './people-photos.mjs';
import {stremioManifests} from '../shared/stremio-sources.mjs';
import {searchStremioSource,parseDebrid,debridTag} from './stremio-sources.mjs';
import {debridLink,openRemoteFile,remoteTorrent} from './remote-file.mjs';
import {randomBytes} from 'node:crypto';
import {mkdir,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {pirateBayManifest,searchPirateBay,validHash} from './piratebay.mjs';
import {ytsManifest,searchYts} from './yts.mjs';
import {eztvManifest,createEztvSearch} from './eztv.mjs';
import {torrentClawManifest,searchTorrentClaw,catalogTorrentClaw,metadataTorrentClaw} from './torrentclaw.mjs';
import {torrentDownloadsManifest,searchTorrentDownloads} from './torrentdownloads.mjs';
import {createTitleIndex,titleIndexManifest} from './title-index.mjs';
import {byteRange,corsHeaders,localRequest,parseOrigins,preflightHeaders,selectVideo,VIDEO_EXTENSIONS,CONTAINER_HEADER,videoContainer,lanOrigins} from './torrent-utils.mjs';
import {cacheDir} from './paths.mjs';
import {liveSeeders} from '../shared/live-seeders.mjs';
import {ENGINE_API_VERSION} from '../shared/engine-api.mjs';

const engineVersion=(()=>{try {return JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;}catch {return 'unknown';}})();
import {createAudioJob,stopAudioJob,audioStatus,probeAudioTracks,audioRoot} from './compatible-audio.mjs';

import {createSubtitleJob,stopSubtitleJob,subtitleStatus} from './subtitles.mjs';
import {createCastController} from './cast.mjs';
import {createOnlineSubtitleService} from './online-subtitles.mjs';
import {createRomanianSubtitles} from './romanian-subtitles.mjs';
import {createAddic7ed,createSubsRo,createYify} from './subtitle-sources.mjs';
import {readRarSubtitles} from './rar-subtitles.mjs';
import {createInspectionScheduler} from './inspection-scheduler.mjs';
import {inspectionStream} from './inspection-stream.mjs';
import {createMemoryStore,pieceCacheBytes,PLAYBACK_READ_WINDOW} from './memory-store.mjs';
import {createSkipSegmentLookup,imdbVideoId} from './segments.mjs';

const cacheRoot=cacheDir('torrents');
const trackers=['udp://tracker.opentrackr.org:1337/announce','udp://open.stealth.si:80/announce','udp://tracker.torrent.eu.org:451/announce'];
// Bytes per second sent back to peers. A little keeps them trading pieces with us; every uploaded byte is sharing.
export const UPLOAD_LIMIT=64*1024;
// A crash skips stop(), so the first torrent of each run clears what an earlier run left behind.
let swept;
const sweepCache=()=>swept??=Promise.all([cacheRoot,audioRoot].map(dir=>rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{})));
export function createMediaService({clientFactory,inspectionClientFactory,fetchImpl=fetch,allowedOrigins=parseOrigins(process.env.HASIMIO_ALLOWED_ORIGINS),titles=createTitleIndex({dir:cacheDir('titles')}),lan=false,castMediaOrigins,pieceCache=pieceCacheBytes()}={}) {
  let clientPromise;let inspectionClientPromise;const scheduleInspection=createInspectionScheduler();let shuttingDown=false;const inspectionCache=new Map();
  const sessions=new Map();const searches=new Map();let lifecycleQueue=Promise.resolve();
  const serializeLifecycle=task=>{const work=lifecycleQueue.catch(()=>{}).then(task);lifecycleQueue=work.catch(()=>{});return work;};
  const onlineSubtitles=createOnlineSubtitleService({fetchImpl,romanian:createRomanianSubtitles({fetchImpl,extractRar:readRarSubtitles}),sources:[createSubsRo({fetchImpl,extractRar:readRarSubtitles}),createYify({fetchImpl}),createAddic7ed({fetchImpl})]});
  // Created on first use so engines that never cast do not open discovery sockets or TLS connections.
  let castController;
  const cast=()=>castController??=createCastController({fetchImpl,mediaOrigins:castMediaOrigins});
  const searchEztv=createEztvSearch({fetchImpl});
  const skipSegments=createSkipSegmentLookup({fetchImpl});
  const liveTv=createLiveTv({fetchImpl});
  const people=createPeopleIndex({dir:cacheDir('people'),titleRows:()=>titles.peopleRows(),fetchImpl});
  const actorPhotos=createActorPhotos({dir:cacheDir('people'),fetchImpl});
  const lookupTitle=id=>titles.title(id);
  const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  async function client(inspection=false) {
    let promise=inspection?inspectionClientPromise:clientPromise;
    if(!promise){promise=(async()=>{await sweepCache();if(pieceCache===0)await mkdir(cacheRoot,{recursive:true});const {default:WebTorrent}=await import('webtorrent');const factory=inspection?inspectionClientFactory:clientFactory;const instance=factory?factory():new WebTorrent({natUpnp:false,natPmp:false,lsd:false,utp:false,maxConns:inspection?12:40,uploadLimit:UPLOAD_LIMIT});instance.on('error',error=>{for(const session of sessions.values())if(session.inspection===inspection)session.error=error.message;if(inspection)inspectionClientPromise=undefined;else clientPromise=undefined;});return instance;})().catch(error=>{if(inspection)inspectionClientPromise=undefined;else clientPromise=undefined;throw error;});if(inspection)inspectionClientPromise=promise;else clientPromise=promise;}
    return promise;
  }
  async function clearAudio(session){session.audioAbort?.abort();session.audioAbort=undefined;if(session.audioPending){try{await session.audioPending;}catch{/* Failed startup still needs any completed job cleaned. */}}await stopAudioJob(session.audioJob);session.audioJob=undefined;}
  async function clearSubtitles(session){if(session.subtitleQueue)await session.subtitleQueue.catch(()=>{});await stopSubtitleJob(session.subtitleJob);session.subtitleJob=undefined;}
  async function stop(id) {
    const session=sessions.get(id);
    if(!session)return;
    sessions.delete(id);
    clearTimeout(session.timer);
    session.opening?.abort();
    session.probeController?.abort();
    // The queue itself awaits the seek probe. Cancel it before joining the queue.
    session.audioAbort?.abort();
    if(session.audioQueue)await session.audioQueue.catch(()=>{});
    await clearAudio(session);
    await clearSubtitles(session);
    for(const stream of session.readers)stream.destroy();
    if(session.torrent&&!session.torrent.destroyed)await new Promise(resolve=>session.torrent.destroy({destroyStore:true},resolve));
  }
  function snapshot(session) {session.touched=Date.now();return {id:session.id,state:session.error?'error':session.ready?'ready':'buffering',error:session.error,files:session.files,selected:session.selected,duration:session.duration,audio:audioStatus(session.audioJob,session.id),audioTracks:session.audioTracks,subtitleTracks:session.subtitleTracks,subtitle:subtitleStatus(session.subtitleJob,session.id),numPeers:session.torrent?.numPeers ?? 0,downloadSpeed:session.torrent?.downloadSpeed ?? 0,downloaded:session.memory?session.torrent?.received ?? 0:session.torrent?.downloaded ?? 0,progress:session.memory?reached(session):session.torrent?.progress ?? 0,mediaUrl:session.ready&&session.selected!=null?`/api/torrents/${session.id}/files/${session.selected}`:undefined};}
  // Pieces in memory come and go, so progress is how far into the selected video any reader has got.
  function reached(session){const length=session.selected==null?0:session.torrent?.files[session.selected]?.length;return length?Math.min(1,(session.reach??0)/length):0;}
  // A debrid link (Torrentio with a debrid account in Settings) plays as a
  // one-file session, so the same routes give it compatible audio and subtitles.
  async function startRemote(input) {
    const link=debridLink(input.url);if(!link)throw new Error('Only debrid links from Torrentio can play through Hasimio Engine.');
    for(const [id,active] of [...sessions.entries()])if(!active.inspection)await stop(id);
    if(shuttingDown)throw new Error('Streaming service is stopping.');
    const id=randomBytes(18).toString('hex'),opening=new AbortController();
    const session={id,inspection:false,remote:true,touched:Date.now(),ready:false,files:[],selected:undefined,readers:new Set(),opening};sessions.set(id,session);
    openRemoteFile(link,{name:input.filename,fetchImpl,signal:AbortSignal.any([opening.signal,AbortSignal.timeout(45000)])}).then(file=>{
      if(!sessions.has(id))return;
      session.torrent=remoteTorrent(file);session.files=[{index:0,name:file.name,length:file.length}];session.selected=0;session.ready=true;
    },error=>{if(sessions.has(id))session.error=opening.signal.aborted?'Playback stopped.':error?.name==='TimeoutError'?'The debrid service took too long to answer. Try again or choose another source.':error?.message||'The debrid link could not be opened.';}).finally(()=>{session.opening=undefined;});
    return snapshot(session);
  }
  function start(input,inspection=false) {return inspection?startInternal(input,true):serializeLifecycle(()=>startInternal(input,false));}
  async function startInternal(input,inspection=false) {
    if(!inspection&&input?.url!==undefined&&input.infoHash===undefined)return startRemote(input);
    if(!validHash(input.infoHash))throw new Error('A valid torrent info hash is required.');
    const hash=input.infoHash.toLowerCase();
    if(!inspection)for(const [id,active] of [...sessions.entries()])if(!active.inspection)await stop(id);
    if(shuttingDown)throw new Error('Streaming service is stopping.');
    const engine=await client(inspection);
    const id=randomBytes(18).toString('hex');
    // Track checks read a few hundred kilobytes; playback gets the configured cache. 0 keeps pieces on disk as before.
    const memory=pieceCache>0?{limit:inspection?Math.min(pieceCache,64*1024*1024):pieceCache}:undefined;
    // Two windows are selected at once. Kept to half the cache, the download cannot push out what a reader still needs.
    if(memory)memory.window=Math.max(64*1024,Math.min(PLAYBACK_READ_WINDOW,Math.floor(memory.limit/4)));
    const session={id,inspection,touched:Date.now(),ready:false,files:[],selected:undefined,readers:new Set(),memory};sessions.set(id,session);
    const magnet=`magnet:?xt=urn:btih:${hash}`;
    let torrent;
    try{torrent=engine.add(magnet,{...(memory?{store:createMemoryStore(memory.limit,memory),storeCacheSlots:0}:{path:path.join(cacheRoot,inspection?'inspections':'playback',hash),addUID:true}),destroyStoreOnDestroy:true,deselect:true,strategy:'sequential',announce:trackers});session.torrent=torrent;}
    catch(error){await stop(id);throw error;}
    session.timer=setTimeout(()=>{session.error='No torrent metadata arrived within 90 seconds. Try a source with more seeders.';if(!torrent.destroyed)torrent.destroy({destroyStore:true},()=>{});},90000);session.timer.unref();
    torrent.on('error',error=>{clearTimeout(session.timer);session.error=error.message;});
    torrent.once('ready',()=>{clearTimeout(session.timer);const selection=selectVideo(torrent.files,input.videoId,input.fileIdx);session.files=selection.files;session.selected=selection.selected;if(!session.files.length){session.error='This torrent contains no supported video files.';return;}session.ready=true;for(const file of torrent.files)file.deselect();
      // Selecting the whole file would download far ahead of the reader and push unread pieces out of memory.
      if(!inspection&&!memory&&session.selected!=null)torrent.files[session.selected].select();});
    return snapshot(session);
  }
  // Every read of a file, FFmpeg's included, waits for its first bytes to prove it is a video container.
  function checkContainer(session,index){
    session.checks??=new Map();
    if(!session.checks.has(index))session.checks.set(index,(async()=>{
      const file=session.torrent.files[index];const stream=file.createReadStream({start:0,end:Math.min(file.length,CONTAINER_HEADER)-1});session.readers.add(stream);
      const waiting=setTimeout(()=>stream.destroy(new Error(session.remote?'The debrid service sent no video data. Try again or choose another source.':'Peers connected, but no video data arrived. Try a source with more active seeders.')),45000);waiting.unref();
      const chunks=[];
      try{for await(const chunk of stream)chunks.push(chunk);}
      catch(error){session.checks.delete(index);throw error;}
      finally{clearTimeout(waiting);session.readers.delete(stream);}
      if(!videoContainer(Buffer.concat(chunks))){session.error='This file is not a real video, so Hasimio will not open it. Choose another source.';throw new Error(session.error);}
    })());
    return session.checks.get(index);
  }
  async function inspect(input,port,controller){
    if(!validHash(input.infoHash))throw new Error('A valid torrent info hash is required.');
    // One torrent can contain multiple releases of the same episode. Automatic selection
    // and an explicit file index must stay distinct, as in the player's trackSourceKey.
    const key=JSON.stringify([input.infoHash.toLowerCase(),input.videoId,input.fileIdx??null]);
    if(controller.signal.aborted)throw new Error('Track check cancelled.');
    if(inspectionCache.has(key))return inspectionCache.get(key);
    const initial=await start(input,true);const session=sessions.get(initial.id);
    try{
      while(!session.ready&&!session.error){if(controller.signal.aborted||!sessions.has(session.id))throw new Error('Track check cancelled.');await new Promise(resolve=>setTimeout(resolve,100));}
      if(session.error)throw new Error(session.error);
      if(session.selected==null)throw new Error('This pack needs an episode selection. Choose a specific episode before checking tracks.');
      if(controller.signal.aborted)throw new Error('Track check cancelled.');
      session.probeController=controller;
      const tracks=await probeAudioTracks('http://127.0.0.1:'+port+'/api/torrents/'+session.id+'/files/'+session.selected,controller.signal,{fast:/\.(mp4|m4v|mkv|mov|webm)$/i.test(session.torrent.files[session.selected].name)});
      const result={...tracks,fileIndex:session.selected,filename:session.torrent.files[session.selected].name};
      if(inspectionCache.size>=100)inspectionCache.delete(inspectionCache.keys().next().value);
      inspectionCache.set(key,result);return result;
    }finally{await stop(session.id);}
  }
  const tizenCompanion=process.env.HASIMIO_TIZEN_COMPANION==='1';
  const cleanup=setInterval(()=>{for(const session of sessions.values())if(Date.now()-session.touched>(tizenCompanion?45000:3*60*1000))stop(session.id).catch(()=>{});for(const [key,item] of searches)if(item.expires<Date.now())searches.delete(key);},tizenCompanion?10000:60000);cleanup.unref();
  // Debrid links carry the key, the info hash and an encoded file name, so allow more than a torrent request needs.
  async function body(req) {let text='';for await(const chunk of req){text+=chunk;if(text.length>8192)throw new Error('Request is too large.');}return JSON.parse(text);}
  async function handle(req,res,next=()=>{res.writeHead(404);res.end();}) {
    const url=new URL(req.url ?? '/','http://localhost');if(!url.pathname.startsWith('/api/'))return next();
    if(req.method==='OPTIONS'){const headers=localRequest(req,undefined,allowedOrigins)&&preflightHeaders(req,allowedOrigins);res.writeHead(headers?204:403,headers||{});return res.end();}
    if(!localRequest(req,undefined,allowedOrigins))return json(res,403,{error:'Streaming requests must come from this app on localhost, this PC’s private LAN address, or an allowed Hasimio site.'});
    for(const [name,value] of Object.entries(corsHeaders(req,allowedOrigins)))res.setHeader(name,value);
    try {
      if(req.method==='GET'&&url.pathname==='/api/live-tv/cool-etv/servers')return json(res,200,await liveTv.coolServers(url.searchParams.has('refresh')));
      if(req.method==='GET'&&url.pathname==='/api/live-tv/iptv-org/channels')return json(res,200,{channels:await liveTv.channels(),checkedAt:liveTv.checkedAt});
      const liveRoute=/^\/api\/live-tv\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(main|alternative|s[1-9][0-9]*)\/(index\.m3u8|asset\/[a-f0-9]{32})$/.exec(url.pathname);
      if(req.method==='GET'&&liveRoute){
        const controller=new AbortController();const cancel=()=>{if(!res.writableEnded)controller.abort();};res.once('close',cancel);
        try{const output=await liveTv.resource(liveRoute[1],liveRoute[2],liveRoute[3].replace('asset/',''),controller.signal,url.searchParams.get('reconnect'));res.writeHead(200,{'Content-Type':output.type,'Cache-Control':'no-store'});res.end(output.body);}
        catch(error){if(!controller.signal.aborted)json(res,error.status??502,{error:error.message});}
        finally{res.removeListener('close',cancel);}return;
      }
      if(req.method==='GET'&&url.pathname==='/api/streaming/health'){
        let port='';try {port=new URL(`http://${req.headers.host ?? ''}`).port;}catch{/* A malformed Host header was already rejected by localRequest. */}
        return json(res,200,{available:true,apiVersion:ENGINE_API_VERSION,engineVersion,provider:'The Pirate Bay',engine:'WebTorrent',audioCompatibility:'aac-stereo-hls',active:sessions.size,pieceCache:pieceCache>0?{limit:pieceCache,sessions:[...sessions.values()].filter(s=>s.memory).map(s=>({inspection:s.inspection,bytes:s.memory.bytes??0,pieces:s.memory.pieces??0,evictedBytes:s.memory.evictedBytes??0}))}:undefined,...(lan?{lanOrigins:lanOrigins(port)}:{})});
      }
      // Native Chromecast control for the desktop app, where the Google Cast sender SDK is unavailable.
      if(req.method==='GET'&&url.pathname==='/api/cast')return json(res,200,{available:Boolean(castMediaOrigins)});
      if(req.method==='GET'&&url.pathname==='/api/cast/status'){
        const status=castController?.status()??{active:false};
        return json(res,200,{available:Boolean(castMediaOrigins),scopedCancellation:true,...status});
      }
      if(req.method==='GET'&&url.pathname==='/api/cast/devices'){
        if(!castMediaOrigins)return json(res,503,{error:'Casting is not available in this engine.'});
        return json(res,200,{devices:await cast().listDevices({refresh:url.searchParams.get('refresh')==='1'})});
      }
      if(req.method==='POST'&&url.pathname==='/api/cast/start'){
        if(!castMediaOrigins)return json(res,503,{error:'Casting is not available in this engine.'});
        if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'Send JSON.'});
        const input=await body(req);
        if(typeof input.deviceId!=='string'||!input.deviceId)return json(res,400,{error:'Choose a TV first.'});
        if(typeof input.url!=='string'||!/^https?:\/\//i.test(input.url))return json(res,400,{error:'This source cannot be cast.'});
        const position=Number(input.position),castId=input.castId;
        if(castId!==undefined&&(typeof castId!=='string'||!/^[a-f\d]{32}$/.test(castId)))return json(res,400,{error:'Invalid casting request ID.'});
        const controller=cast();
        const cancel=()=>{if(castId&&!res.writableEnded)void controller.stop(castId).catch(()=>{});};
        res.once?.('close',cancel);
        if(res.destroyed){res.removeListener?.('close',cancel);return;}
        try{
          const result=await controller.start({deviceId:input.deviceId,url:input.url,title:typeof input.title==='string'?input.title:undefined,subtitle:typeof input.subtitle==='string'?input.subtitle:undefined,contentType:typeof input.contentType==='string'?input.contentType:undefined,position:Number.isFinite(position)?Math.max(0,position):0,castId});
          if(!res.destroyed)return json(res,200,result);
          if(castId)await controller.stop(castId);
        }finally{res.removeListener?.('close',cancel);}
        return;
      }
      // A separate route ensures an older engine cannot interpret an
      // automatic scoped cancellation as a legacy global Stop.
      if(req.method==='POST'&&url.pathname==='/api/cast/cancel'){
        const castId=url.searchParams.get('castId');
        if(typeof castId!=='string'||!/^[a-f\d]{32}$/.test(castId))return json(res,400,{error:'Invalid casting request ID.'});
        if(castMediaOrigins)await cast().stop(castId);
        return json(res,200,{stopped:true});
      }
      if(req.method==='POST'&&url.pathname==='/api/cast/stop'){
        if(castController)await castController.stop();
        return json(res,200,{stopped:true});
      }
      // Optional intro/credits markers. The player quietly uses its own timing
      // when this lookup is unavailable or has no data for the episode.
      if(req.method==='GET'&&url.pathname==='/api/segments'){
        const videoId=url.searchParams.get('videoId')??'';
        if(!imdbVideoId(videoId))return json(res,400,{error:'Skip timestamps need an IMDb movie or episode ID.'});
        const value=Number(url.searchParams.get('durationMs'));
        try{return json(res,200,{available:true,...await skipSegments(videoId,Number.isFinite(value)&&value>0?value:undefined)});}
        catch(error){return json(res,502,{error:error.message||'Skip timestamps are unavailable.'});}
      }
      if(req.method==='GET'&&url.pathname==='/api/extensions/piratebay/manifest.json')return json(res,200,pirateBayManifest);
      if(req.method==='GET'&&url.pathname==='/api/extensions/yts/manifest.json')return json(res,200,ytsManifest);
      if(req.method==='GET'&&url.pathname==='/api/extensions/ext/manifest.json')return json(res,200,extManifest);
      if(req.method==='GET'&&url.pathname==='/api/extensions/eztv/manifest.json')return json(res,200,eztvManifest);
      if(req.method==='GET'&&url.pathname==='/api/extensions/torrentdownloads/manifest.json')return json(res,200,torrentDownloadsManifest);
      if(req.method==='GET'&&url.pathname==='/api/extensions/torrentclaw/manifest.json')return json(res,200,torrentClawManifest);
      const stremioManifest=/^\/api\/extensions\/(torrentio|comet)\/manifest\.json$/.exec(url.pathname);
      if(req.method==='GET'&&stremioManifest)return json(res,200,stremioManifests[stremioManifest[1]]);
      const clawRoute=/^\/api\/extensions\/torrentclaw\/(catalog|meta)\/(movie|series)\/([^/]+)(?:\/([^/]+))?\.json$/.exec(url.pathname);
      if(req.method==='GET'&&clawRoute){
        const [,resource,type,encoded,extras]=clawRoute,key=url.pathname;let item=searches.get(key);
        if(!item||item.expires<Date.now()){
          const id=decodeURIComponent(encoded),promise=resource==='catalog'?catalogTorrentClaw(type,id,Object.fromEntries(new URLSearchParams(extras??'')),fetchImpl):metadataTorrentClaw(type,id,fetchImpl);
          item={expires:Date.now()+5*60*1000,promise};if(searches.size>=300)searches.delete(searches.keys().next().value);searches.set(key,item);promise.catch(()=>searches.delete(key));
        }
        try{return json(res,200,await item.promise);}catch(error){return json(res,502,{error:error.message});}
      }
      const source=/^\/api\/extensions\/(piratebay|yts|eztv|ext|torrentdownloads|torrentclaw|torrentio|comet)\/stream\/(movie|series|anime)\/([^/]+)\.json$/.exec(url.pathname);
      if(req.method==='GET'&&source){
        // A configured debrid service (Settings) comes with each Torrentio request; searches stay separate per account.
        const [,provider,type,encoded]=source,id=decodeURIComponent(encoded),debrid=provider==='torrentio'?parseDebrid(req.headers['x-hasimio-debrid']):undefined,key=`${provider}:${type}:${id}${debridTag(debrid)}`;let item=searches.get(key);
        if(!item||item.expires<Date.now()){
          const promise=provider==='ext'?searchExt(type,id,fetchImpl,lookupTitle):['torrentio','comet'].includes(provider)?searchStremioSource(provider,type,id,fetchImpl,debrid):provider==='torrentclaw'?searchTorrentClaw(type,id,fetchImpl):provider==='torrentdownloads'?searchTorrentDownloads(type,id,fetchImpl,lookupTitle):provider==='eztv'?searchEztv(type,id):provider==='yts'?searchYts(type,id,fetchImpl):searchPirateBay(type,id,fetchImpl,lookupTitle);
          item={expires:Date.now()+5*60*1000,promise};if(searches.size>=300)searches.delete(searches.keys().next().value);searches.set(key,item);item.promise.catch(()=>searches.delete(key));
        }
        try{return json(res,200,await item.promise);}catch(error){return json(res,502,{error:error.message});}
      }
      if(['GET','POST'].includes(req.method)&&url.pathname.startsWith('/api/people/')){
        try{
          if(req.method==='POST'&&url.pathname==='/api/people/retry'){void people.refresh();return json(res,202,{state:'building'});}
          if(req.method!=='GET')return json(res,405,{error:'Method not allowed.'});
          if(url.pathname==='/api/people/photos')return json(res,200,await actorPhotos.photos((url.searchParams.get('ids')??'').split(',')));
          if(url.pathname==='/api/people/search')return json(res,200,await people.search((url.searchParams.get('q')??'').slice(0,200)));
          if(url.pathname==='/api/people/status')return json(res,200,people.status());
          const cast=/^\/api\/people\/title\/(tt\d+)\/cast$/.exec(url.pathname);
          const credits=/^\/api\/people\/(nm\d+)\/credits$/.exec(url.pathname);
          if(cast)return json(res,200,await people.cast(cast[1]));
          if(credits)return json(res,200,await people.credits(credits[1],url.searchParams.get('skip'),url.searchParams.get('type')));
          return json(res,404,{error:'Unknown actor resource.'});
        }catch(error){return json(res,error.status??502,{error:error.message,state:error.state??'error'});}
      }
      if(req.method==='GET'&&url.pathname==='/api/extensions/titles/manifest.json')return json(res,200,titleIndexManifest);
      const titleRoute=/^\/api\/extensions\/titles\/(catalog|meta)\/(movie|series)\/([^/]+)(?:\/([^/]+))?\.json$/.exec(url.pathname);
      if(req.method==='GET'&&titleRoute){
        const [,resource,type,id,extras]=titleRoute;
        const controller=new AbortController();
        const cancel=()=>{if(!res.writableEnded)controller.abort();};
        res.once('close',cancel);
        try{
          const data=resource==='catalog'
            ?await titles.catalog(type,decodeURIComponent(id),Object.fromEntries(new URLSearchParams(extras??'')),controller.signal)
            :await titles.meta(type,decodeURIComponent(id));
          if(!controller.signal.aborted&&!res.writableEnded)return json(res,200,data);
          return;
        }catch(error){
          if(!controller.signal.aborted&&!res.writableEnded)return json(res,error.status??502,{error:error.message});
          return;
        }finally{res.removeListener('close',cancel);}
      }
      if(req.method==='GET'&&url.pathname==='/api/subtitles/search'){
        const id=url.searchParams.get('id')??'',filename=(url.searchParams.get('filename')??'').slice(0,300);
        try{return json(res,200,await onlineSubtitles.search(id,filename,url.searchParams.get('language')??''));}catch(e){return json(res,502,{error:e instanceof Error?e.message:'Online subtitles are unavailable.'});}
      }
      const onlineSubtitle=/^\/api\/subtitles\/files\/(\d{1,12}|noi-\d{1,12}(?:-\d{1,3}-\d{1,4})?|subsro-(?:ro|en)-\d{1,12}(?:-\d{1,3}-\d{1,4})?|yify-(?:ro|en)-[a-z0-9-]{1,200}|a7-[A-Za-z0-9]{6,40})$/.exec(url.pathname);
      if(req.method==='GET'&&onlineSubtitle){
        try{const text=await onlineSubtitles.download(onlineSubtitle[1]);res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(text);}catch(e){return json(res,502,{error:e instanceof Error?e.message:'This subtitle could not be downloaded.'});}
      }
      if(req.method==='POST'&&url.pathname==='/api/torrent-inspections'){
        if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'Send JSON.'});
        const input=await body(req);if(!validHash(input.infoHash))return json(res,400,{error:'A valid torrent info hash is required.'});
        const controller=new AbortController();const cancel=()=>controller.abort();res.once('close',cancel);
        try{const operation=scheduleInspection(input.infoHash.toLowerCase(),()=>inspect(input,req.socket.localPort,controller),controller.signal);const result=await operation;if(!res.destroyed)return json(res,200,result);}finally{res.removeListener('close',cancel);}
        return;
      }
      // Live seeder counts from the trackers, so Play ranks sources by swarms that can deliver (shared/live-seeders.mjs).
      if(req.method==='POST'&&url.pathname==='/api/torrents/swarm'){if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'Send JSON.'});const input=await body(req);return json(res,200,{seeders:await liveSeeders(input?.hashes)});}
      if(req.method==='POST'&&url.pathname==='/api/torrents'){
        if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'Send JSON.'});
        const input=await body(req);
        if(res.destroyed)return;
        const session=await start(input);
        // A cancelled POST leaves the player without an ID to DELETE on unmount.
        if(res.destroyed)return await stop(session.id);
        return json(res,202,session);
      }
      const tracksRoute=/^\/api\/torrents\/([a-f\d]{36})\/audio-tracks$/.exec(url.pathname);
      if(tracksRoute&&req.method==='GET'){
        const session=sessions.get(tracksRoute[1]);if(!session)return json(res,404,{error:'This streaming session has ended.'});
        if(!session.ready||session.selected==null)return json(res,409,{error:'Choose a ready video file first.'});
        session.touched=Date.now();const index=session.selected;
        if(!session.audioTracks&&!session.probePending){
          const controller=new AbortController();session.probeController=controller;
          session.probePending=probeAudioTracks('http://127.0.0.1:'+req.socket.localPort+'/api/torrents/'+session.id+'/files/'+index,controller.signal).then(tracks=>{if(session.selected===index&&!controller.signal.aborted){session.duration=tracks.duration;session.audioTracks=tracks.audioTracks;session.subtitleTracks=tracks.subtitleTracks;}}).finally(()=>{if(session.probeController===controller){session.probePending=undefined;session.probeController=undefined;}});
        }
        if(session.probePending)await session.probePending;
        if(!sessions.has(session.id)||session.selected!==index)return json(res,409,{error:'The video file changed. Reload audio languages.'});
        return json(res,200,snapshot(session));
      }
      const subtitleRoute=/^\/api\/torrents\/([a-f\d]{36})\/subtitles\/(\d+)(\.vtt)?$/.exec(url.pathname);
      if(subtitleRoute){
        const session=sessions.get(subtitleRoute[1]);if(!session)return json(res,404,{error:'This streaming session has ended.'});session.touched=Date.now();
        const track=Number(subtitleRoute[2]);const selected=session.selected;
        if(req.method==='POST'&&!subtitleRoute[3]){
          if(selected==null||!session.subtitleTracks?.some(item=>item.index===track&&item.supported))return json(res,400,{error:'Choose an available text subtitle track. Image subtitles need a different source or a separate SRT / VTT file.'});
          const mutate=async()=>{if(!sessions.has(session.id)||session.selected!==selected)throw new Error('The video file changed. Choose subtitles again.');if(session.subtitleJob?.track!==track||session.subtitleJob?.state==='error'){await stopSubtitleJob(session.subtitleJob);session.subtitleJob=undefined;}if(!session.subtitleJob)session.subtitleJob=await createSubtitleJob(session.id,selected,track,'http://127.0.0.1:'+req.socket.localPort+'/api/torrents/'+session.id+'/files/'+selected);};
          const operation=(session.subtitleQueue??Promise.resolve()).catch(()=>{}).then(mutate);session.subtitleQueue=operation;await operation;return json(res,202,snapshot(session));
        }
        if(req.method==='GET'&&subtitleRoute[3]){
          const job=session.subtitleJob;if(!job||job.track!==track||String(job.fileIndex)!==url.searchParams.get('file'))return json(res,404,{error:'This subtitle track is no longer selected.'});
          if(job.state==='error')return json(res,409,{error:job.error});
          if(!job.text){res.writeHead(204,{'Cache-Control':'no-store'});return res.end();}
          res.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
          return res.end(job.text);
        }
        if(req.method==='DELETE'&&!subtitleRoute[3]){await clearSubtitles(session);return json(res,200,snapshot(session));}
      }
      const audioRoute=/^\/api\/torrents\/([a-f\d]{36})\/audio(?:\/(main\.m3u8|init\.mp4|segment-\d{6,}\.m4s))?$/.exec(url.pathname);
      if(audioRoute){const session=sessions.get(audioRoute[1]);if(!session)return json(res,404,{error:'This streaming session has ended.'});session.touched=Date.now();
        if(['GET','HEAD'].includes(req.method)&&audioRoute[2]){
          const job=session.audioJob;
          if(url.searchParams.has('job')&&url.searchParams.get('job')!==job?.generation)return json(res,409,{error:'The playback position changed.'});
          if(!job||job.state!=='ready')return json(res,409,{error:job?.error||'Compatible audio is still buffering.'});
          return job.output.serve(req,res,audioRoute[2],job.generation);
        }
        if(['POST','DELETE'].includes(req.method)&&!audioRoute[2]){
          const input=req.method==='POST'&&req.headers['content-type']?.startsWith('application/json')?await body(req):{};
          const mutate=async()=>{
            if(!sessions.has(session.id))throw new Error('This streaming session has ended.');
            if(req.method==='DELETE'){await clearAudio(session);return;}
            if(!session.ready||session.selected==null)throw new Error('Choose a ready video file first.');
            const track=input.track??0;
            const start=input.start??0;
            const attempt=input.attempt??0;
            if(!Number.isSafeInteger(attempt)||attempt<0)throw new Error('Invalid playback attempt.');
            if(!Number.isFinite(start)||start<0||(session.duration && start>=session.duration))throw new Error('Choose a time within the video.');
            if(!Number.isInteger(track)||track<0||(track!==0&&!session.audioTracks?.some(item=>item.index===track)))throw new Error('Choose an available audio track.');
            if(session.audioJob?.track!==track||session.audioJob?.start!==start||session.audioJob?.attempt!==attempt)await clearAudio(session);
            if(!sessions.has(session.id))throw new Error('This streaming session has ended.');
            if(!session.audioJob){const index=session.selected;const mediaInput='http://127.0.0.1:'+req.socket.localPort+'/api/torrents/'+session.id+'/files/'+index;const abort=new AbortController();session.audioAbort=abort;session.audioPending=createAudioJob(session.id,index,mediaInput,session.torrent.files[index].name,track,start,{signal:abort.signal}).then(job=>{job.attempt=attempt;session.audioJob=job;}).finally(()=>{session.audioPending=undefined;if(session.audioAbort===abort)session.audioAbort=undefined;});await session.audioPending;}
          };
          const operation=(session.audioQueue??Promise.resolve()).catch(()=>{}).then(mutate);session.audioQueue=operation;await operation;
          return json(res,req.method==='POST'?202:200,snapshot(session));
        }
      }
      const sessionRoute=/^\/api\/torrents\/([a-f\d]{36})(?:\/files\/(\d+))?$/.exec(url.pathname);
      if(sessionRoute){const session=sessions.get(sessionRoute[1]);if(!session)return json(res,404,{error:'This streaming session has ended.'});
        if(req.method==='DELETE'){await stop(session.id);return json(res,200,{stopped:true});}
        if(req.method==='GET'&&!sessionRoute[2])return json(res,200,snapshot(session));
        if(req.method==='PATCH'&&!sessionRoute[2]){const input=await body(req);const file=session.files.find(f=>f.index===input.fileIndex);if(!file)return json(res,400,{error:'Choose a video file from this torrent.'});session.probeController?.abort();session.probePending=undefined;session.duration=undefined;session.audioTracks=undefined;session.subtitleTracks=undefined;await clearSubtitles(session);if(session.audioQueue)await session.audioQueue.catch(()=>{});await clearAudio(session);for(const f of session.torrent.files)f.deselect();session.selected=file.index;session.reach=0;if(!session.memory)session.torrent.files[file.index].select();return json(res,200,snapshot(session));}
        if(['GET','HEAD'].includes(req.method)&&sessionRoute[2]){const index=Number(sessionRoute[2]),file=session.torrent?.files[index];if(!session.ready||!file||!VIDEO_EXTENSIONS.test(file.name))return json(res,404,{error:'Video file is not ready.'});session.touched=Date.now();
          try{await checkContainer(session,index);}catch(error){return json(res,415,{error:error.message});}
          const range=byteRange(req.headers.range,file.length);if(!range){res.writeHead(416,{'Content-Range':`bytes */${file.length}`});return res.end();}
          const ext=path.extname(file.name).toLowerCase();const mime={'.mp4':'video/mp4','.m4v':'video/mp4','.webm':'video/webm','.mkv':'video/x-matroska','.mov':'video/quicktime','.avi':'video/x-msvideo'}[ext];
          const headers={'Content-Type':mime,'Content-Length':range.end-range.start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};if(range.partial)headers['Content-Range']=`bytes ${range.start}-${range.end}/${file.length}`;
          if(url.searchParams.get('download')==='1')headers['Content-Disposition']="attachment; filename*=UTF-8''"+encodeURIComponent(path.basename(file.name)).replace(/['()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase());
          res.writeHead(range.partial?206:200,headers);if(req.method==='HEAD')return res.end();const pin=session.memory&&((first,last)=>{const item={from:file.offset+first,to:file.offset+last};session.memory.pins.add(item);return()=>session.memory.pins.delete(item);});
          const stream=session.inspection?inspectionStream(file,range,undefined,false,pin):session.memory?inspectionStream(file,range,session.memory.window,true,pin):file.createReadStream({start:range.start,end:range.end});session.readers.add(stream);
          if(session.memory&&!session.inspection&&index===session.selected){let position=range.start;stream.on('data',chunk=>{position+=chunk.length;if(position>(session.reach??0))session.reach=position;});}const waiting=setTimeout(()=>{session.error=session.remote?'The debrid service stopped sending video data. Try again or choose another source.':'Peers connected, but no video data arrived. Try a source with more active seeders.';stream.destroy(new Error(session.error));},45000);waiting.unref();stream.once('data',()=>clearTimeout(waiting));stream.on('error',()=>{clearTimeout(waiting);res.destroy();});res.once('close',()=>{clearTimeout(waiting);session.readers.delete(stream);stream.destroy();});stream.pipe(res);return;
        }
      }
      return json(res,404,{error:'Unknown local streaming endpoint.'});
    }catch(error){if(!res.headersSent)json(res,400,{error:error.message || 'The local streaming service could not complete this request.'});else res.destroy();}
  }
  async function close() {shuttingDown=true;clearInterval(cleanup);await actorPhotos.close();await people.close();await titles.close();if(castController)await castController.close();for(const id of [...sessions.keys()])await stop(id);for(const pending of [clientPromise,inspectionClientPromise])if(pending){try{const instance=await pending;if(instance&&!instance.destroyed)await new Promise(resolve=>instance.destroy(resolve));}catch{/* Ignore failed client initialization during shutdown. */}}}
  return {handle,close};
}
