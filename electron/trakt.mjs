import {readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {pullTraktCategories,editTraktCategory} from './trakt-categories.mjs';

const auth='https://auth.trakt.tv/oauth/', api='https://api.trakt.tv';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const authError='Reconnect Trakt to continue.';
export function createTrakt({dir,safeStorage,request=fetch,now=Date.now}){
  const pending=new Map(), queues=new Map();
  let nextWrite=0,apiBlockedUntil=0;
  const rateLimitError=()=>Object.assign(Error('Trakt rate limit reached. Try again later.'),{status:429});
  async function run(profile,action,input){
    const file=join(dir,'trakt-'+profile+'.bin');
    function read(){
      try{return JSON.parse(safeStorage.decryptString(readFileSync(file)));}
      catch(e){if(e.code==='ENOENT')return null;throw Error('Cannot open saved Trakt account. Unlock the keychain or disconnect.');}
    }
    function save(config,t){
      if(!t.access_token||!t.refresh_token||!(t.expires_in>0))throw Error(authError);
      const data={...config,access:t.access_token,refresh:t.refresh_token,until:now()+t.expires_in*1000};
      writeFileSync(file+'.tmp',safeStorage.encryptString(JSON.stringify(data)),{mode:0o600});
      renameSync(file+'.tmp',file);
      return data;
    }
    async function send(url,body,headers={}){
      const traktApi=url.startsWith(api+'/');
      if(traktApi&&now()<apiBlockedUntil)throw rateLimitError();
      const response=await request(url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000),redirect:'error'});
      if(!response.ok){
        if(traktApi&&response.status===429){
          const hint=response.headers.get('retry-after');
          const wait=hint&&/^\d+$/.test(hint)?Number(hint)*1000:hint?Date.parse(hint)-now():NaN;
          // Respect the server's cooldown across core/category actions and all
          // profiles. A missing/malformed header gets a conservative 5 minutes.
          apiBlockedUntil=Math.max(apiBlockedUntil,now()+(Number.isFinite(wait)&&wait>0?wait:5*60*1000));
        }
        const message=response.status===401?authError:response.status===429?'Trakt rate limit reached. Try again later.':'Trakt request failed ('+response.status+').';
        throw Object.assign(Error(message),{status:response.status});
      }
      return {data:response.status===204?null:await response.json(),headers:response.headers,status:response.status};
    }
    if(action==='disconnect'){
      pending.delete(profile);rmSync(file,{force:true});rmSync(file+'.tmp',{force:true});return false;
    }
    let account=read();
    if(action==='status')return Boolean(account);
    if(action==='connect'){
      if(account)throw Error('Disconnect first.');
      if(!safeStorage.isEncryptionAvailable()||(process.platform==='linux'&&safeStorage.getSelectedStorageBackend?.()==='basic_text'))throw Error('Secure storage is unavailable.');
      if(!/^[a-zA-Z0-9_-]{20,128}$/.test(input.id)||!/^https:\/\//.test(input.redirect))throw Error('Check the Client ID and registered HTTPS redirect URI.');
      const {data}=await send(auth+'device/code',{client_id:input.id});
      const link=new URL(data.verification_url);
      if(link.protocol!=='https:'||!['trakt.tv','auth.trakt.tv','app.trakt.tv','www.trakt.tv'].includes(link.hostname)||!data.device_code||!data.user_code||!(data.expires_in>0))throw Error('Invalid Trakt verification response.');
      const interval=Math.max(5,Number(data.interval)||5)*1000;
      pending.set(profile,{id:input.id,redirect:input.redirect,code:data.device_code,interval,next:now()+interval,expires:now()+1000*data.expires_in});
      return {url:link.href,code:data.user_code,interval};
    }
    if(action==='poll'){
      const p=pending.get(profile);
      if(!p||now()>=p.expires){pending.delete(profile);throw Error('Code expired. Connect again.');}
      if(now()<p.next)return false;
      p.next=now()+p.interval;
      try{
        const {data}=await send(auth+'device/token',{client_id:p.id,code:p.code});
        save({id:p.id,redirect:p.redirect},data);pending.delete(profile);return true;
      }catch(e){
        if(e.status===400)return false;
        if(e.status===429){p.interval+=5000;p.next=now()+p.interval;return false;}
        pending.delete(profile);throw e;
      }
    }
    if(!account)throw Error(authError);
    async function call(path,body,retry=true){
      if(now()<apiBlockedUntil)throw rateLimitError();
      if(account.until<=now()+120000){
        const {data}=await send(auth+'token',{grant_type:'refresh_token',client_id:account.id,refresh_token:account.refresh,redirect_uri:account.redirect});
        account=save(account,data);
      }
      if(body){if(nextWrite>now())await delay(nextWrite-now());nextWrite=now()+1100;}
      try{return await send(api+path,body,{'trakt-api-version':'2','trakt-api-key':account.id,Authorization:'Bearer '+account.access});}
      catch(e){if(e.status!==401||!retry)throw e;account.until=0;return call(path,body,false);}
    }
    if(action==='pullCategories')return pullTraktCategories(call);
    if(action==='editCategory')return editTraktCategory(call,input);
    if(action==='pull'){
      const pagingFields=['page-count','page','item-count','limit'];
      const safeCount=raw=>raw===null?'missing':/^\d+$/.test(raw.trim())&&Number.isSafeInteger(Number(raw))?Number(raw):'invalid';
      const problem=(path,page,reason,result,loaded=0,retry=false)=>{
        const fields=result?pagingFields.map(name=>name+'='+safeCount(result.headers.get('x-pagination-'+name))).join(', '):'';
        const sample=result?'HTTP '+result.status+', rows='+(Array.isArray(result.data)?result.data.length:'non-array')+', loaded='+loaded+', '+fields:'';
        return Object.assign(Error('Trakt returned incomplete pagination. Nothing was synced; try again. ('+path+', page='+page+': '+reason+(sample?'; '+sample:'')+')'),{retryPagination:retry});
      };
      const list=async(path,params={extended:'full'})=>{
        const all=[];
        let expectedPages=null,expectedItems=null,previousFirst=null;
        for(let page=1;page<=1000;page++){
          const query=new URLSearchParams({...params,limit:'100',page:String(page)});
          const result=await call(path+'?'+query);
          const {headers,status}=result;
          const incomplete=(reason,retry=false)=>problem(path,page,reason,result,all.length,retry);
          const count=name=>{
            const n=safeCount(headers.get('x-pagination-'+name));
            if(n==='missing')return null;
            if(n==='invalid')throw incomplete('invalid '+name);
            return n;
          };
          const pages=count('page-count'),current=count('page'),items=count('item-count'),limit=count('limit');
          // A 204 on these paginated GET routes is only evidence of an empty
          // collection if Trakt explicitly also reports zero items/pages.
          const data=status===204&&page===1&&(items===0||pages===0)&&!(items>0||pages>1)?[]:result.data;
          if(!Array.isArray(data))throw incomplete('expected array');
          if(current!==null&&current!==page)throw incomplete('wrong page returned',true);
          if(limit!==null&&data.length>limit)throw incomplete('rows exceed effective limit',true);
          if(pages!==null){
            if(pages>1000)throw incomplete('page limit exceeded');
            if(pages===0&&(page!==1||data.length))throw incomplete('zero pages with data',true);
            if(expectedPages!==null&&pages!==expectedPages)throw incomplete('page count changed',true);
            expectedPages=pages;
          }
          if(items!==null){
            if(expectedItems!==null&&items!==expectedItems)throw incomplete('item count changed',true);
            expectedItems=items;
          }
          const finish=()=>{
            if(expectedItems!==null&&all.length!==expectedItems)throw incomplete('item total mismatch',true);
            return all;
          };
          if(!data.length){
            if(expectedPages!==null&&page<=expectedPages&&!(page===1&&expectedPages===1))throw incomplete('empty advertised page',true);
            return finish();
          }
          if(expectedPages!==null&&page>expectedPages)throw incomplete('data beyond advertised last page',true);
          const first=JSON.stringify(data[0]);
          if(page>1&&first===previousFirst)throw incomplete('repeated page',true);
          previousFirst=first;
          all.push(...data);
          if(expectedItems!==null&&all.length>expectedItems)throw incomplete('rows exceed item total',true);
          if(page===expectedPages||(expectedPages===null&&all.length===expectedItems))return finish();
        }
        throw problem(path,1000,'page limit exceeded',null,all.length);
      };
      const playback=async()=>{
        // Unlike watched history, Trakt explicitly supports one complete,
        // unpaginated playback response. Avoid forcing legacy servers to page.
        const path='/sync/playback',result=await call(path+'?extended=full');
        if(pagingFields.every(name=>result.headers.get('x-pagination-'+name)===null)){
          if(result.status===204)return [];
          if(!Array.isArray(result.data))throw problem(path,1,'expected array',result);
          return result.data;
        }
        return await list(path);
      };
      const activity=async()=>{
        const {data}=await call('/sync/last_activities');
        // Only compare timestamps relevant to the data this sync consumes. Never
        // log the activities or the user's watch history.
        if(!data||typeof data!=='object'||Array.isArray(data))return null;
        const keys=[['movies','watched_at'],['episodes','watched_at'],['movies','paused_at'],['episodes','paused_at'],['movies','watchlisted_at'],['shows','watchlisted_at']];
        const values=keys.map(([type,key])=>typeof data[type]?.[key]==='string'?data[type][key]:null);
        if(values.every(v=>v===null))return typeof data.all==='string'?data.all:null;
        return JSON.stringify(values);
      };
      // Offset pagination can shift when a different client updates Trakt mid-
      // pull. Restart once from page 1, then fail closed rather than sync a
      // partial snapshot. No history or watchlist writes occur in this action.
      for(let attempt=0;attempt<2;attempt++){
        try{
          const before=await activity();
          const movies=await list('/sync/watched/movies',{});
          const shows=await list('/sync/watched/shows',{extended:'progress',specials:'true'});
          const watchMovies=await list('/sync/watchlist/movies/rank/asc');
          const watchShows=await list('/sync/watchlist/shows/rank/asc');
          const watch=[...watchMovies,...watchShows];
          const positions=await playback();
          const after=await activity();
          if(before!==null&&after!==null&&before!==after)throw problem('/sync/last_activities',1,'activity changed during sync',null,0,true);
          return {movies,shows,watch,playback:positions,watchCounts:{movies:watchMovies.length,shows:watchShows.length}};
        }catch(e){if(attempt||!e.retryPagination)throw e;}
      }
    }
    if(['history','watch','remove'].includes(action)){
      const path={history:'/sync/history',watch:'/sync/watchlist',remove:'/sync/watchlist/remove'}[action];
      const {data}=await call(path,input);
      if(Object.values(data?.not_found??{}).some(items=>items.length))throw Error('Trakt could not match some titles. Check their IMDb IDs.');
      return true;
    }
    if(['pause','start','stop'].includes(action)){
      const {id,season,episode,progress}=input;
      if(!/^tt\d+$/.test(id)||!Number.isFinite(progress)||progress<0||progress>100)throw Error('Invalid playback progress.');
      let media={movie:{ids:{imdb:id}}};
      if(season!=null){
        if(!Number.isSafeInteger(season)||season<0||!Number.isSafeInteger(episode)||episode<1)throw Error('Invalid episode.');
        const {data}=await call('/shows/'+id+'/seasons/'+season+'/episodes/'+episode);
        if(!data.ids?.trakt)throw Error('Missing episode ID.');
        media={episode:{ids:{trakt:data.ids.trakt}}};
      }
      try{await call('/scrobble/'+action,{...media,progress});}
      catch(e){if(action!=='stop'||e.status!==409)throw e;}
      return true;
    }
    throw Error('Unknown Trakt action.');
  }
  return (profile,action,input)=>{
    if(typeof profile!=='string'||!/^(default|[a-f0-9]{32})$/.test(profile))throw Error('Invalid profile.');
    const job=(queues.get(profile)??Promise.resolve()).then(()=>run(profile,action,input));
    queues.set(profile,job.catch(()=>{}));return job;
  };
}
