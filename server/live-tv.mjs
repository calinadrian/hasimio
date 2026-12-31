import {createHash} from 'node:crypto';
import {createIptvOrg} from './iptv-org.mjs';
import verifiedIptv from './iptv-org-verified.mjs';

const channels={
  'prima-tv':{pages:{main:'https://www.cool-etv.net/ch/primatv.htm',alternative:'https://www.cool-etv.net/ch/primatv-s2.htm'},players:['https://saruman1.tharen001.cfd/000/prima.html'],origin:'https://saruman1.tharen001.cfd',path:'/prima/',encoding:'prima'},
  'pro-tv':{pages:{alternative:'https://www.cool-etv.net/ch/protv-s2.htm'},players:['https://ultra3.ronanx001.shop/000/porkys.html'],origin:'https://ultra3.ronanx001.shop',path:'/porky/',encoding:'protv'},
  'cartoon-network':{pages:{main:'https://www.cool-etv.net/ch/cartoon.htm',alternative:'https://www.cool-etv.net/ch/cartoon-s2.htm'},players:['https://saruman1.tharen001.cfd/000/cartun.html'],origin:'https://saruman1.tharen001.cfd',path:'/cartun/',encoding:'cartoon'},
  a1:{pages:{main:'https://www.cool-etv.net/ch/an1.htm',alternative:'https://www.cool-etv.net/ch/an1-s2.htm'},players:['https://canale-tv.net/channel-v2/a1.html','https://canale-tv.net/channel/a1.html','https://alpha1.yozefina.cfd/000/anyone.html'],origin:'https://alpha1.yozefina.cfd',path:'/ah1/',encoding:'a1'},
  tlc:{pages:{main:'https://www.cool-etv.net/ch/tlc-s1.htm'},players:['https://atlantida1.aquax001.shop/000/t1c.html'],origin:'https://atlantida1.aquax001.shop',path:'/telece/',encoding:'tlc'},
};
// The index can rotate numbered pages. Only these station slugs on the official
// HTTPS origin can become inputs to the existing video-only resolver.
const directoryUrl='https://www.cool-etv.net/vezi-tv-online-android-smartphones-index.htm';
const stations={primatv:'prima-tv',protv:'pro-tv',cartoon:'cartoon-network',an1:'a1',tlc:'tlc'};
const embeds={'prima-tv':'primatv','pro-tv':'pr0tv','cartoon-network':'cartoonnet',a1:'a1'};
const cleanMarkup=html=>html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
export function coolEtvPages(html){
  const found={};
  for(const [,raw] of cleanMarkup(html).matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"'<>]{1,180})["']/gi)){
    let url;
    try{url=new URL(raw,directoryUrl);}catch{continue;}
    if(url.origin!=='https://www.cool-etv.net'||url.username||url.password||url.search||url.hash)continue;
    const match=/^\/ch\/(primatv|protv|cartoon|an1|tlc)(?:-s([1-9]\d?))?\.htm$/.exec(url.pathname);
    if(!match)continue;
    const channel=stations[match[1]],n=Number(match[2]||1);
    if(channel==='pro-tv'&&n===7)continue; // News feed, not the main channel
    const id=n===1?'main':n===2?'alternative':'s'+n;
    (found[channel]??={})[id]=url.href;
  }
  return found;
}
function allowedFrames(page,channel){
  const slug=embeds[channel],allowed=new Set(channelConfig(channel).players);
  if(slug)for(const host of ['canale-tv.net','canale-tv.com'])for(const path of ['channel','channel-v2']){
    allowed.add('https://'+host+'/'+path+'/'+slug+'.html');
  }
  const frames=new Set();
  for(const [,raw] of cleanMarkup(page).matchAll(/<iframe\b[^>]*?\s(?:data-src|src)\s*=\s*["']([^"'<>]+)["']/gi)){
    const decoded=raw.replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCharCode(n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n))).replaceAll('&amp;','&');
    if(allowed.has(decoded))frames.add(decoded);
  }
  return [...frames].sort((a,b)=>Number(b.startsWith(channels[channel].origin))-Number(a.startsWith(channels[channel].origin)));
}

const encodings={
  prima:{outer:[1119424,532,225,35909,15905,4131133],inner:[532,225,35909,15905,4131133],dictionary:[76,79,81,80,85,82,86,65,88,90,89,66,71,74,94,87,72,70,60,75],prefix:[92,96,32,10,42,39]},
  protv:{outer:[379391,497,253,36717,30250,1644018],inner:[477,117,23691,21462,1360405],dictionary:[75,90,89,80,76,81,72,88,94,70,82,86,60,65,79,71,85,87,66,74],prefix:[10,92,32,39,42,96]},
  cartoon:{outer:[818886,254,633,21878,43077,2549222],inner:[107,101,50102,38953,4477073],dictionary:[70,94,90,75,86,76,87,74,82,65,81,79,85,80,60,88,66,71,89,72],prefix:[10,32,39,96,42,92]},
  a1:{outer:[3293193,300,106,22960,36563,6421831],inner:[61,340,20120,40325,7001151],dictionary:[94,74,70,79,66,90,71,89,81,82,85,72,75,87,88,60,86,80,65,76],prefix:[96,92,32,10,42,39]},
  tlc:{outer:[2873238,489,391,41997,35660,3782086],inner:[489,391,41997,35660,3782086],dictionary:[74,60,88,85,66,76,70,94,82,86,71,72,87,81,65,79,89,75,80,90],prefix:[92,32,39,10,96,42]},
};
function channelConfig(channel){
  if(!Object.hasOwn(channels,channel))throw Object.assign(Error('Unknown Live TV channel.'),{status:404});
  return channels[channel];
}
function shuffle(text,seed,offsetA,offsetB,modA,modB,mod){
  const chars=[...text],length=chars.length;
  for(let i=0;i<length;i++){
    const a=seed*(i+offsetA)+(seed%modA),b=seed*(i+offsetB)+(seed%modB),x=a%length,y=b%length;
    [chars[x],chars[y]]=[chars[y],chars[x]];seed=(a+b)%mod;
  }
  return chars.join('');
}
function literal(text,start){
  const quote=text[start];let value='';
  for(let i=start+1;i<text.length;i++){
    const char=text[i];
    if(char===quote)return {value,end:i+1};
    if(char!=='\\'){value+=char;continue;}
    const next=text[++i];
    if(next==='x'||next==='u'){
      const length=next==='x'?2:4,hex=text.slice(i+1,i+1+length);
      if(!new RegExp('^[a-f\\d]{'+length+'}$','i').test(hex))throw Error('Unsupported player encoding.');
      value+=String.fromCharCode(parseInt(hex,16));i+=length;
    }else value+=({n:'\n',r:'\r',t:'\t'}[next]??next);
  }
  throw Error('Incomplete player data.');
}
// Decode data strings only. Provider JavaScript and advertising are never executed.
function unpack(text,{dictionary,prefix}){
  const indices=[];dictionary.forEach((value,index)=>indices[value]=index+1);
  const words=text.split(' ');let expanded=text.length;
  for(let b=words.length-1;b>=0;b--){
    const word=words[b];let parts,start=0;
    for(let i=0;i<word.length;i++){
      const code=word.charCodeAt(i),entry=indices[code];let index,at;
      if(entry){index=(entry-1)*93+word.charCodeAt(i+1)-33;at=i;i++;}
      else if(code===96){index=93*(dictionary.length-33+word.charCodeAt(i+1))+word.charCodeAt(i+2)-33;at=i;i+=2;}
      else continue;
      parts??=[];if(at>start)parts.push(word.slice(start,at));parts.push(words[index+1]??'');start=i+1;
    }
    if(parts){
      if(start<word.length)parts.push(word.slice(start));
      const length=parts.reduce((total,part)=>total+part.length,0);expanded+=length-word.length;
      if(expanded>1024*1024)throw Error('The channel player data is too large.');
      words[b]=parts.join('');
    }
  }
  let value=words[0];
  [...prefix,...dictionary].forEach((code,index)=>{value=value.split('.'+'abcdefghijklmnopqrstuvwxyz'[index]).join(String.fromCharCode(code));});
  return value.split('.!').join('.');
}
function streamUrl(value,channel){
  const config=channelConfig(channel);
  if(value.length>4096)throw Error('The channel video URL is too long.');
  const url=new URL(value);
  if(url.origin!==config.origin||!url.pathname.startsWith(config.path)||url.username||url.password||url.hash)throw Error('The channel returned an unsupported video host.');
  return url.href;
}
export function decodeCoolEtvStream(html,channel='cartoon-network'){
  const config=channelConfig(channel),encoding=encodings[config.encoding];
  const direct=[...html.matchAll(/https:\/\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?/g)].find(match=>match[0].startsWith(config.origin+config.path));
  if(direct)return streamUrl(direct[0],channel);
  const end=html.indexOf('var catsafi');
  const block=html.slice(html.indexOf('var cat1;'),end<0?html.length:end);
  const encoded=/var\s+\w+\s*=\s*\w+\(\s*\w+\(\s*(['"])/.exec(block);
  if(!encoded)throw Error('The provider changed its player. Try the other server.');
  const data=literal(block,encoded.index+encoded[0].length-1).value;
  if(data.length>16384)throw Error('Unsupported channel player data.');
  const decoded=unpack(shuffle(data,...encoding.outer),encoding);
  const payload=/\)\(\s*(['"])/.exec(decoded);
  if(!payload)throw Error('The provider did not supply a video source.');
  const value=literal(decoded,payload.index+payload[0].length-1);
  const seed=/^\s*,\s*(\d+)\s*\)/.exec(decoded.slice(value.end));
  if(!seed)throw Error('Unsupported channel source encoding.');
  return streamUrl(shuffle(value.value,Number(seed[1]),...encoding.inner).split('%')[0].replaceAll('#1','%').replaceAll('#0','#'),channel);
}
async function bytes(response,limit){
  const reader=response.body?.getReader();if(!reader)throw Error('The channel returned an empty response.');
  const chunks=[];let size=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('The channel response is too large.');chunks.push(Buffer.from(value.buffer,value.byteOffset,value.byteLength));}}
  catch(error){await reader.cancel().catch(()=>{});throw error;}
  return chunks.length===1?chunks[0]:Buffer.concat(chunks,size);
}
export function createLiveTv({fetchImpl=fetch,now=Date.now}={}){
  const iptv=createIptvOrg({fetchImpl,now,catalogChannels:verifiedIptv.channels});
  const sources=new Map(),assets=new Map(),refreshTokens=new Map();
  async function request(url,referer,signal){
    const response=await fetchImpl(url,{headers:{Referer:referer},redirect:'manual',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(12000)});
    if(response.status!==200)throw Error('The channel server is unavailable. Try the other server.');
    return response;
  }
  let directory={},lastSuccess=0,nextCheck=0,retryAfter=0,checking;
  const pagesFor=channel=>Object.hasOwn(directory,channel)?directory[channel]:channelConfig(channel).pages;
  async function coolServers(force=false){
    if(!checking&&now()>=(force?retryAfter:nextCheck)){
      retryAfter=now()+60000;
      checking=(async()=>{
        try{
          const data=await bytes(await request(directoryUrl,directoryUrl,AbortSignal.timeout(7000)),1024*1024);
          const found=coolEtvPages(data.toString('utf8'));
          if(!Object.keys(found).length)throw Error('No supported channels in directory');
          for(const [channel,pages] of Object.entries(found)){
            for(const [id,url] of Object.entries(pagesFor(channel))){
              if(pages[id]!==url)sources.delete(channel+':'+id);
            }
          }
          directory={...directory,...found};
          lastSuccess=now();
          nextCheck=lastSuccess+15*60000;
        }catch{nextCheck=now()+60000;}
      })().finally(()=>{checking=undefined;});
    }
    await checking;
    const servers=Object.fromEntries(Object.keys(channels).map(channel=>{
      const number=id=>id==='main'?1:id==='alternative'?2:Number(id.slice(1));
      return [channel,Object.keys(pagesFor(channel)).sort((a,b)=>number(a)-number(b)).map(id=>({id,name:'Server '+number(id)}))];
    }));
    return {servers,checkedAt:lastSuccess||null,stale:!lastSuccess||now()-lastSuccess>=15*60000};
  }
  async function resolve(channel,id){
    const pages=pagesFor(channel),sourceKey=channel+':'+id;
    if(!Object.hasOwn(pages,id))throw Object.assign(Error('Unknown Live TV server.'),{status:404});
    let item=sources.get(sourceKey);
    if(!item||item.expires<=now()){
      const promise=(async()=>{
        const page=(await bytes(await request(pages[id],pages[id]),512*1024)).toString('utf8');
        const frames=allowedFrames(page,channel);
        let failure=Error('The provider changed its channel player.');
        for(const player of frames){
          try{
            const html=(await bytes(await request(player,pages[id]),512*1024)).toString('utf8');
            return {url:decodeCoolEtvStream(html,channel),referer:player};
          }catch(error){failure=error;}
        }
        throw failure;
      })();
      item={promise,expires:now()+120000};sources.set(sourceKey,item);promise.catch(()=>{if(sources.get(sourceKey)===item)sources.delete(sourceKey);});
    }
    return item.promise;
  }
  function asset(channel,id,url,referer){
    const target=streamUrl(url,channel),key=createHash('sha256').update(channel+':'+id+':'+target).digest('hex').slice(0,32);
    assets.delete(key);assets.set(key,{channel,id,url:target,referer,expires:now()+10*60000});
    if(assets.size>2048)assets.delete(assets.keys().next().value);
    return `/api/live-tv/${channel}/${id}/asset/${key}`;
  }
  async function resource(channel,id,name,signal,refreshToken){
    if(channel.startsWith('iptv-org-'))return iptv.resource(channel,id,name,signal);
    const pages=pagesFor(channel),sourceKey=channel+':'+id;
    if(!Object.hasOwn(pages,id))throw Object.assign(Error('Unknown Live TV server.'),{status:404});
    let target;
    if(name==='index.m3u8'){
      if(typeof refreshToken==='string'&&/^[a-z0-9-]{1,80}$/i.test(refreshToken)&&refreshTokens.get(sourceKey)!==refreshToken){sources.delete(sourceKey);refreshTokens.set(sourceKey,refreshToken);}
      target=await resolve(channel,id);
    }
    else{const item=assets.get(name);if(!item||item.channel!==channel||item.id!==id||item.expires<=now())throw Object.assign(Error('This live segment expired. Reload the channel.'),{status:404});target=item;}
    try{
      const response=await request(target.url,target.referer,signal),data=await bytes(response,16*1024*1024);
      if(data.subarray(0,7).toString()==='#EXTM3U'){
        const playlist=data.toString('utf8').split(/\r?\n/).map(line=>{
          if(!line.trim())return line;
          if(!line.startsWith('#'))return asset(channel,id,new URL(line.trim(),target.url).href,target.referer);
          return line.replace(/\bURI="([^"]+)"/g,(_,value)=>'URI="'+asset(channel,id,new URL(value,target.url).href,target.referer)+'"');
        }).join('\n');
        return {body:playlist,type:'application/vnd.apple.mpegurl'};
      }
      if(/^\s*<(?:!doctype|html|script)/i.test(data.subarray(0,80).toString()))throw Error('The channel returned a webpage instead of video. Try the other server.');
      return {body:data,type:data[0]===0x47?'video/mp2t':'application/octet-stream'};
    }catch(error){sources.delete(sourceKey);throw error;}
  }
  return {resolve,resource,coolServers,channels:iptv.channels,checkedAt:verifiedIptv.checkedAt};
}
