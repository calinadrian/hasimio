import {readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';

const auth='https://auth.trakt.tv/oauth/', api='https://api.trakt.tv';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const authError='Reconnect Trakt to continue.';
export function createTrakt({dir,safeStorage,request=fetch,now=Date.now}){
  const pending=new Map(), queues=new Map();
  let nextWrite=0;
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
      const response=await request(url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000),redirect:'error'});
      if(!response.ok){
        const message=response.status===401?authError:response.status===429?'Trakt rate limit reached. Try again later.':'Trakt request failed ('+response.status+').';
        throw Object.assign(Error(message),{status:response.status});
      }
      return {data:response.status===204?null:await response.json(),pages:Number(response.headers.get('x-pagination-page-count')||1)};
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
      if(account.until<=now()+120000){
        const {data}=await send(auth+'token',{grant_type:'refresh_token',client_id:account.id,refresh_token:account.refresh,redirect_uri:account.redirect});
        account=save(account,data);
      }
      if(body){if(nextWrite>now())await delay(nextWrite-now());nextWrite=now()+1100;}
      try{return await send(api+path,body,{'trakt-api-version':'2','trakt-api-key':account.id,Authorization:'Bearer '+account.access});}
      catch(e){if(e.status!==401||!retry)throw e;account.until=0;return call(path,body,false);}
    }
    if(action==='pull'){
      const list=async path=>{
        const all=[];
        for(let page=1; ;page++){
          const {data,pages}=await call(path+'?extended=full&limit=100&page='+page);
          if(!Array.isArray(data)||!Number.isSafeInteger(pages)||pages>1000)throw Error('Incomplete Trakt response.');
          all.push(...data);if(page>=pages)return all;
        }
      };
      const movies=(await call('/sync/watched/movies')).data,shows=(await call('/sync/watched/shows')).data;
      const watch=[...await list('/sync/watchlist/movies/rank/asc'),...await list('/sync/watchlist/shows/rank/asc')];
      return {movies,shows,watch,playback:await list('/sync/playback')};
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
