import {catalogTorrentClaw,metadataTorrentClaw,searchTorrentClaw} from './tv-torrentclaw.mjs';
import {searchPirateBay} from '../../server/piratebay.mjs';
import {searchYts} from '../../server/yts.mjs';
import {eztvResults,EZTV_API} from '../../server/eztv.mjs';
import {searchTorrentDownloads} from '../../server/torrentdownloads.mjs';

// Explicit, bounded browser requests to the same endpoints used by the desktop
// adapters. Never follow a result's download URL or forward account headers.
export async function searchTvSource(key,type,id,native,signal,resource="stream",extras=""){
  if(key!=="torrentclaw" && !/^(?:tt\d{1,12}(?::\d{1,5}:\d{1,5})?|kitsu:\d{1,10}(?::\d{1,5})?)$/.test(id))throw Error('Invalid video');
  const hosts=['v3-cinemeta.strem.io','apibay.org','movies-api.accel.li','eztvx.to','www.torrentdownloads.pro','torrentio.strem.fun','comet.elfhosted.com','torrentclaw.com'];
  let left=20,remaining=5*1024*1024;
  async function fetchPage(input){
    const u=new URL(input);
    if(u.protocol!=='https:'||u.port||u.username||u.password||!hosts.includes(u.hostname)||--left<0)throw Error('Unsupported request');
    const r=await native(u.href,{signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    if(!r.ok||!r.body)throw Error('Source unreachable');
    const reader=r.body.getReader(),decoder=new TextDecoder();
    let text='',bytes=0;
    try{
      while(true){
        const {value,done}=await reader.read();if(done)break;
        bytes+=value.length;remaining-=value.length;
        if(bytes>1048576||remaining<0)throw Error('Source too large');
        text+=decoder.decode(value,{stream:true});
      }
      text+=decoder.decode();
    }finally{await reader.cancel().catch(()=>{});}
    return {ok:true,status:200,json:async()=>JSON.parse(text),text:async()=>text};
  }
  async function lookup(imdb){
    const result=await (await fetchPage('https://v3-cinemeta.strem.io/meta/'+type+'/'+imdb+'.json')).json();
    if(result.meta?.id!==imdb || typeof result.meta.name!=='string')throw Error('Title mismatch');
    return {name:result.meta.name.slice(0,160),start:parseInt(result.meta.releaseInfo)||undefined};
  }
  if(key==='torrentclaw'){
    if(id.length>64||extras.length>384)throw Error('Request too long');
    if(resource==='catalog')return catalogTorrentClaw(type,id,Object.fromEntries(new URLSearchParams(extras)),fetchPage);
    if(resource==='meta')return metadataTorrentClaw(type,id,fetchPage);
    return searchTorrentClaw(type,id,fetchPage);
  }
  if(key==='yts')return searchYts(type,id,fetchPage);
  if(key==='piratebay' && id.startsWith('tt'))return searchPirateBay(type,id,fetchPage,lookup);
  if(key==='torrentdownloads')return searchTorrentDownloads(type,id,fetchPage,lookup);
  if(key==='eztv'){
    const m=/^(tt\d+):(\d+):(\d+)$/.exec(id);
    if(!m||type!=='series')return {streams:[]};
    const video={imdb:m[1],season:Number(m[2]),episode:Number(m[3])};
    const rows=[];
    for(let page=1;page<=6;page++){
      const json=await (await fetchPage(EZTV_API+'?imdb_id='+Number(m[1].slice(2))+'&limit=100&page='+page)).json();
      if(!Array.isArray(json.torrents)||json.torrents.length>100)throw Error('Invalid page');
      rows.push(...eztvResults(json.torrents,video));
      if(page*100>=Number(json.torrents_count)||!json.torrents.length)break;
    }
    return {streams:rows.slice(0,40)};
  }
  if(key==='torrentio'||key==='comet'){
    const host=key==='torrentio'?'torrentio.strem.fun':'comet.elfhosted.com';
    const result=await (await fetchPage('https://'+host+'/stream/'+(type==='anime'?'series':type)+'/'+encodeURIComponent(id)+'.json')).json();
    if(!Array.isArray(result.streams))throw Error('Invalid response');
    return {streams:result.streams.slice(0,40).filter(row=>typeof row?.infoHash==='string' && /^[a-f0-9]{40}$/i.test(row.infoHash)).map(({infoHash,fileIdx,title,name})=>({infoHash,fileIdx,title,name,provider:key==='torrentio'?'Torrentio':'Comet'}))};
  }
  return {streams:[]};
}

