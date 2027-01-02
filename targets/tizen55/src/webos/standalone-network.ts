// Standalone Samsung Web app: direct HTTPS only. Internal app URLs are virtual,
// resolved here without a Node process, LAN relay or private network access.
import {searchTvSource} from './tv-sources.mjs';
import {samsungWidgetVersion,samsungUpdateNotice} from './samsung-edition';
import {peerMode,standaloneEngineOrigin,standaloneHttpsUrl} from './platform';
import {romanianCatalog} from '../../shared/romanian-series.mjs';
import {titleCategory} from '../../shared/title-categories.mjs';

const metadataHost='https://v3-cinemeta.strem.io';
const debridProviders=new Set(['realdebrid','alldebrid','premiumize','debridlink','torbox','offcloud']);
const directJson=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8'}});
const unavailable=(message:string)=>directJson({error:message},501);

export function standaloneFetch(native:typeof fetch):typeof fetch{
  let years:Promise<{catalogs?:{type:string;id:string;genres?:string[]}[]}|undefined>|undefined;
  const recent=new Map<string,{until:number;body:string}>();
  return async(input,options)=>{
    const text=typeof input==='string'?input:input instanceof URL?input.href:input.url;
    const url=new URL(text,text.startsWith('/api/')?standaloneEngineOrigin:location.href);
    const signal=options?.signal??(input instanceof Request?input.signal:undefined);
    if(url.origin!==standaloneEngineOrigin){
      if(url.protocol==='http:'||url.protocol==='https:'){
        if(!standaloneHttpsUrl(url.href))throw Error('Standalone Samsung playback requires a public HTTPS source.');
        const headers=new Headers(options?.headers??(input instanceof Request?input.headers:undefined));
        if(headers.has('X-Hasimio-Debrid'))throw Error('Debrid credentials are only accepted by the selected built-in source.');
      }
      return native(input,options?.keepalive?{...options,keepalive:false}:options);
    }
    const pathname=url.pathname,method=(options?.method??(input instanceof Request?input.method:'GET')).toUpperCase();
    if(pathname==='/api/streaming/health')return unavailable('This Samsung TV uses direct playback, not a local torrent service.');
    if(pathname==='/api/cast')return directJson({available:false});
    if(pathname==='/api/webos/updates'&&method==='GET'){const version=samsungWidgetVersion();return directJson({current:version,bundled:version,notice:samsungUpdateNotice});}
    if(pathname==='/api/webos/stop'&&method==='POST')return directJson({stopped:true});
    const route=/^\/api\/extensions\/(titles|torrentio|eztv|yts|piratebay|torrentdownloads|comet|torrentclaw)\/(catalog|meta|stream)\/([^/]+)\/([^/]+)(?:\/([^/]+))?\.json$/.exec(pathname);
    if(!route||method!=='GET')return unavailable('This feature requires the Hasimio Engine and is unavailable in standalone Samsung mode.');
    const [,source,resource,encodedType,encodedId,extras]=route;
    const type=decodeURIComponent(encodedType),id=decodeURIComponent(encodedId);
    if(!['movie','series','anime'].includes(type))return directJson({error:'Unsupported media type.'},400);
    try{
      if(source==='titles'&&['catalog','meta'].includes(resource)&&type!=='anime'){
        const params=new URLSearchParams(extras||'');
        if(resource==='catalog'&&type==='series'&&id==='romanian')return directJson(romanianCatalog(Math.max(0,Number(params.get('skip'))||0),30));
        if(resource==='meta'&&!/^tt\d+$/.test(id))return directJson({error:'Invalid title ID.'},400);
        let remoteId=id;
        if(resource==='catalog'){
          if(id==='popular')remoteId='top';
          else if(id==='top-rated')remoteId='imdbRating';
          else if(id==='new'){
            remoteId='year';
            // Use the provider's actual published list rather than guessing next year's release list.
            const manifest=await (years??=native(metadataHost+'/manifest.json',{signal:AbortSignal.timeout(6000),credentials:'omit',redirect:'error'}).then(r=>r.ok?r.json():undefined).catch(()=>undefined));
            const available=manifest?.catalogs?.find((c:{type:string;id:string})=>c.type===type&&c.id==='year')?.genres;
            params.set('genre',Array.isArray(available)&&available.length?String(available[0]):String(new Date().getFullYear()-1));
          }else{
            const category=titleCategory(type,id);
            if(!category?.genres?.length)return unavailable('This catalog needs a local title index.');
            remoteId='top';params.set('genre',category.genres[0]);
          }
        }
        const query=params.toString().replace(/\+/g,'%20');
        const target=metadataHost+'/'+resource+'/'+encodeURIComponent(type)+'/'+encodeURIComponent(remoteId)+(query?'/'+query:'')+'.json';
        const cached=recent.get(target);
        if(cached && cached.until>Date.now())return new Response(cached.body,{headers:{'Content-Type':'application/json'}});
        // Cinemeta's public list endpoints redirect to their catalog CDN.
        // Never reuse this path for extension headers or debrid credentials.
        const response=await native(target,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:resource==='catalog'?'follow':'error'});
        if(response.redirected&&!standaloneHttpsUrl(response.url))return unavailable('Invalid catalog destination.');
        if(!response.ok)return directJson({error:'Metadata source returned HTTP '+response.status+'.'},response.status);
        const value=await response.json();
        if(Array.isArray(value.metas)){
          const all=value.metas;
          const page={metas:all.slice(0,30),hasMore:all.length>=30,nextSkip:Number(params.get('skip')||0)+Math.min(30,all.length)};
          if(!params.has('search')&&!params.has('skip')){
            const body=JSON.stringify(page);
            if(body.length<=150000){
              if(recent.size>=8)recent.delete(recent.keys().next().value!);
              recent.set(target,{until:Date.now()+180000,body});
            }
          }
          return directJson(page);
        }
        return directJson(value);
      }
      if(source==='torrentclaw'&&peerMode())return directJson(await searchTvSource(source,type,id,native,signal,resource,extras));
      if(resource==='stream' && peerMode() && source!=='titles'){
        const headers=new Headers(options?.headers??(input instanceof Request?input.headers:undefined));
        if(source!=='torrentio'||!headers.has('X-Hasimio-Debrid'))return directJson(await searchTvSource(source,type,id,native,signal));
      }
      if(source==='torrentio'&&resource==='stream'){
        const headers=new Headers(options?.headers??(input instanceof Request?input.headers:undefined));
        const match=/^([a-z]+)=([A-Za-z0-9._:@-]{8,200})$/.exec(headers.get('X-Hasimio-Debrid')||'');
        // Raw-hash lookup is not useful on this TV. Only explicitly configured
        // debrid accounts can request direct links from the built-in provider.
        if(!match||!debridProviders.has(match[1]))return directJson({streams:[]});
        if(!/^(?:tt\d+(?::\d+:\d+)?|kitsu:\d+(?::\d+)?)$/.test(id))return directJson({error:'Invalid media ID.'},400);
        const target='https://torrentio.strem.fun/'+match[1]+'='+encodeURIComponent(match[2])+'/stream/'+(type==='anime'?'series':type)+'/'+encodeURIComponent(id)+'.json';
        const response=await native(target,{signal,credentials:'omit',redirect:'error'});
        if(!response.ok)return directJson({error:'Direct-link provider returned HTTP '+response.status+'.'},response.status);
        const payload=await response.json();
        if(!Array.isArray(payload?.streams))return directJson({error:'Invalid direct-link response.'},502);
        const streams=payload.streams.flatMap((row:any)=>{
          if(!row||typeof row!=='object')return [];
          const direct=standaloneHttpsUrl(row.url);
          if(!direct)return [];
          const name=typeof row.name==='string'?row.name:'Direct stream',title=typeof row.title==='string'?row.title:undefined;
          const state=/\[(?:RD|AD|PM|DL|TB|OC)\+\]/i.test(name+' '+title)?'cached':/\[(?:RD|AD|PM|DL|TB|OC)\s+download\]/i.test(name+' '+title)?'uncached':undefined;
          if(state==='uncached')return [];
          return [{url:direct,provider:'Torrentio',name,title,filename:typeof row.behaviorHints?.filename==='string'?row.behaviorHints.filename:undefined,...(state?{debrid:state}:{})}];
        });
        return directJson({streams});
      }
      return unavailable('This feature requires the Hasimio Engine.');
    }catch(error){if(signal?.aborted)throw error;return directJson({error:'The direct source could not be reached. It may require CORS or codecs this TV does not support.'},502);}
  };
}



