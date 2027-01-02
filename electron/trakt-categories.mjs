// Category imports are entirely separate from Watch Later/history reconciliation.
// A read snapshot must NEVER be turned into an outbound diff.
const pos=n=>Number.isSafeInteger(n)&&n>0, nonneg=n=>Number.isSafeInteger(n)&&n>=0;
const imdb=s=>typeof s==='string'&&/^tt\d{1,15}$/.test(s);
const slug=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(s);
const invalid=()=>Error('Incomplete Trakt category response; previous data kept.');
function count(h,key){const x=h?.get('X-Pagination-'+key);if(x==null)return null;if(!/^\d+$/.test(x)||!nonneg(+x))throw invalid();return +x;}
async function pages(call,path,{unpaged=false,expected,query={}}={}){
  const all=[],seen=new Set();let last=null,total=null,step=100;
  for(let page=1;page<=1000;page++){
    const q=new URLSearchParams(query); if(!unpaged||page>1){q.set('page',String(page));q.set('limit',String(step));}
    const {data,headers,status}=await call(path+(q.size?'?'+q:''));
    const c=count(headers,'page'),p=count(headers,'page-count'),n=count(headers,'item-count'),l=count(headers,'limit');
    if(p!==null&&(p>1000||last!==null&&p!==last)||n!==null&&total!==null&&total!==n||c!==null&&c!==page)throw invalid();
    if(unpaged&&page===1&&l!==null&&l>0)step=l;last=p??last;total=n??total;const rows=status===204&&page===1&&(total===0||last===0)?[]:data;
    if(!Array.isArray(rows)||l!==null&&rows.length>l||last===0&&rows.length||(!rows.length&&last!==null&&page<last))throw invalid();
    for(const row of rows){const key=JSON.stringify(row);if(seen.has(key))throw invalid();seen.add(key);all.push(row);}
    if(!rows.length||(last!==null&&page>=last)||(total!==null&&all.length===total&&last===null)||(unpaged&&last===null&&total===null)){
      if(total!==null&&all.length!==total||expected!==undefined&&expected!==all.length)throw invalid();return all;
    }
  }throw invalid();
}
const collection={key:'collection',name:'Collection',kind:'collection',source:'fixed',editable:true};
const watchparts={key:'watchparts',name:'Watch Later · seasons & episodes',kind:'watchparts',source:'fixed',editable:false};
const dirs={owned:'/users/me/lists',collaboration:'/users/me/lists/collaborations',liked:'/users/likes/lists'};
function listInfo(row,source){
  const l=source==='liked'?row?.list:row,id=l?.ids?.trakt,name=l?.name;
  if(!pos(id)||typeof name!=='string'||!name.trim())throw invalid();
  const owner=source==='owned'?'me':l.user?.ids?.slug;
  if(!slug(owner))throw invalid();
  const suffix=source==='owned'?'':source==='liked'?' · liked':' · shared';
  return {key:(source==='owned'?'list:':source+':')+id,name:name.slice(0,200)+suffix,kind:'list',source,editable:source==='owned'&&!l.converted_to,id,owner,stamp:typeof l.updated_at==='string'?l.updated_at:null,expected:nonneg(l.item_count)?l.item_count:undefined};
}
async function directory(call,source){
  // The collaborations route has no pagination contract: one complete GET.
  const rows=await pages(call,dirs[source],{unpaged:source!=='liked',query:source==='liked'?{extended:'full'}:{}});
  return rows.map(x=>listInfo(x,source));
}
function normalized(info,rows){
  const titles=new Map(),members=[],unresolved=[],seen=new Set();let noCatalog=0;
  for(const row of rows){
    const kind=row?.type??(row?.movie?'movie':row?.episode?'episode':row?.season?'season':row?.show?'show':'');
    if(kind==='person'){unresolved.push('Non-title list member: '+String(row?.person?.name||'person').slice(0,200));continue;}
    const leaf=row?.[kind],parent=kind==='movie'?row?.movie:row?.show;
    const id=parent?.ids?.imdb,tid=parent?.ids?.trakt,name=parent?.title;
    if(!['movie','show','season','episode'].includes(kind)||typeof name!=='string'||!name.trim()||(!pos(tid)&&!imdb(id))||!leaf){unresolved.push(typeof name==='string'?name.slice(0,200):'Unidentified Trakt item');continue;}
    const season=kind==='season'?leaf.number:kind==='episode'?leaf.season:undefined,episode=kind==='episode'?leaf.number:undefined;
    if((kind==='season'||kind==='episode')&&!nonneg(season)||kind==='episode'&&!pos(episode)){unresolved.push(name.slice(0,200));continue;}
    const type=kind==='movie'?'movie':'series',titleId=imdb(id)?id:'trakt:'+type+':'+tid,key=type+':'+titleId;
    const member={kind,titleId,...(pos(tid)?{parentTrakt:tid}:{}),...(season!==undefined?{season}:{}),...(episode!==undefined?{episode}:{})};
    const mk=[kind,titleId,season,episode].join('|'); if(seen.has(mk))throw invalid();seen.add(mk);members.push(member);
    if(!imdb(id))noCatalog++;
    if(!titles.has(key))titles.set(key,{id:titleId,type,name:name.slice(0,500),metadataPartial:true,...(typeof parent.year==='number'?{releaseInfo:String(parent.year)}:{})});
  }
  return {key:info.key,name:info.name,kind:info.kind,source:info.source,editable:info.editable,status:'verified',rows:rows.length,titles:[...titles.values()],members,unmatched:unresolved.length+noCatalog,unresolved};
}
async function fetchOne(call,info){
  if(info===collection){
    const stamp=async()=>{const {data}=await call('/sync/last_activities');return [data?.movies?.collected_at??null,data?.episodes?.collected_at??null].join('|');};
    const before=await stamp(),movies=await pages(call,'/sync/collection/movies'),eps=await pages(call,'/sync/collection/episodes');if(before!==await stamp())throw invalid();return normalized(info,[...movies,...eps]);
  }
  if(info===watchparts){const s=await pages(call,'/sync/watchlist/seasons/rank/asc');const e=await pages(call,'/sync/watchlist/episodes/rank/asc');return normalized(info,[...s,...e]);}
  const base='/users/'+info.owner+'/lists/'+info.id+'/items';
  let rows=await pages(call,base+'/movie,show,season,episode/rank/asc');
  // Legacy lists can contain a person/non-media item counted by item_count.
  // Try the documented unfiltered listing, never treat a partial list as complete.
  if(info.expected!==undefined&&rows.length!==info.expected)rows=await pages(call,base,{expected:info.expected});
  if(info.stamp){const {data}=await call('/users/'+info.owner+'/lists/'+info.id);if(data?.updated_at!==info.stamp||data?.ids?.trakt!==info.id)throw invalid();}
  return normalized(info,rows);
}
const human=e=>e?.status===429?'Trakt rate limit reached. Try later.':e?.status===401?'Reconnect Trakt.':e?.status===403?'Trakt denied access.':e?.status===404?'Not found or no longer accessible.':e?.status===420?'Trakt account limit reached.':'Could not verify the complete category.';
export async function pullTraktCategories(api){
  const categories=[],directories={},errors=[];let stopped=null,requests=0;
  const call=async(...args)=>{if(stopped)throw stopped;if(++requests>4000)throw invalid();try{return await api(...args)}catch(e){if(e.status===429||e.status===401)stopped=e;throw e;}};
  async function one(i){try{categories.push(await fetchOne(call,i));}catch(e){categories.push({key:i.key,name:i.name,source:i.source,kind:i.kind,editable:false,status:'unavailable',error:human(e)});}}
  await one(collection);await one(watchparts);
  const encountered=new Set();
  for(const source of Object.keys(dirs)){
    let lists;try{lists=await directory(call,source);directories[source]=true;}catch(e){directories[source]=false;errors.push(source+': '+human(e));continue;}
    for(const i of lists){if(encountered.has(i.id))continue;encountered.add(i.id);await one(i);}
  }
  return {version:1,directories,categories,errors};
}
// Validate every renderer-provided field. Never accept a raw API route/body.
export async function editTraktCategory(call,input){
  const {category,operation,kind,titleId,season,episode}=input??{};
  if(!['add','remove'].includes(operation)||!['movie','show','season','episode'].includes(kind)||(!imdb(titleId)&&!(typeof titleId==='string'&&/^trakt:(movie|series):[1-9]\d{0,14}$/.test(titleId))))throw Error('Invalid membership edit.');
  if((kind==='episode'||kind==='season')&&!nonneg(season)||kind==='episode'&&!pos(episode)||kind!=='episode'&&episode!==undefined||kind==='movie'&&season!==undefined||kind==='show'&&season!==undefined)throw Error('Invalid season or episode.');
  const t=kind==='movie'?'movie':'series';if(titleId.startsWith('trakt:')&&!titleId.startsWith('trakt:'+t+':'))throw Error('Title type mismatch.');
  let info;
  if(category==='collection'){if(kind!=='movie'&&kind!=='episode')throw Error('Choose a single movie or episode for Collection.');info=collection;}
  else{if(typeof category!=='string'||!/^list:[1-9]\d{0,14}$/.test(category))throw Error('Only owned personal lists can be changed.');info=(await directory(call,'owned')).find(i=>i.key===category&&i.editable);if(!info)throw Error('This list is no longer editable.');}
  // Resolve the stable parent before comparing. Otherwise a renamed title or missing
  // IMDb ID could re-add an existing collectible and clear its technical metadata.
  let parentTrakt;if(imdb(titleId)){const {data}=await call('/'+(t==='movie'?'movies/':'shows/')+titleId);if(data?.ids?.imdb!==titleId||!pos(data?.ids?.trakt))throw Error('Could not verify title identity.');parentTrakt=data.ids.trakt;}else parentTrakt=Number(titleId.split(':')[2]);
  const snapshot=await fetchOne(call,info);
  if(snapshot.unresolved.length)throw Error('This category contains unidentified items. No edit was sent.');
  const present=snapshot.members.some(m=>m.kind===kind&&(m.parentTrakt===parentTrakt||m.titleId===titleId)&&m.season===season&&m.episode===episode);
  if(present===(operation==='add'))return {changed:false};
  const ids={trakt:parentTrakt},body=kind==='movie'?{movies:[{ids}]}:kind==='show'?{shows:[{ids}]}:{shows:[{ids,seasons:[{number:season,...(kind==='episode'?{episodes:[{number:episode}]}:{})}]}]};
  const path=category==='collection'?'/sync/collection':'/users/me/lists/'+info.id+'/items';
  const {data}=await call(path+(operation==='remove'?'/remove':''),body);
  if(!data||typeof data!=='object'||!data.not_found||Object.values(data.not_found).some(a=>!Array.isArray(a)||a.length))throw Error('Trakt did not confirm the requested item. Refresh before retrying.');
  const counts=data[operation==='add'?'added':'deleted'],type=kind==='movie'?'movies':kind==='show'?'shows':kind==='season'?'seasons':'episodes';
  if(!counts||!nonneg(counts[type])||counts[type]!==1)throw Error('The membership may have changed elsewhere. Refresh before retrying.');
  return {changed:true};
}
