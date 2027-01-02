// Real Library page and Sync now bridge; isolated browser/profile and synthetic replies only.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:0}}),origin=server.resolvedUrls.local[0];
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||undefined,headless:true});
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});page.setDefaultTimeout(7500);
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(!url.startsWith(origin))return route.abort();
    if(url.startsWith(origin+'api/'))return route.fulfill({json:{metas:[],hasMore:false,people:[],streams:[],channels:[]}});
    return route.continue();
  });
  const fixtures={
    movies:[{id:'tt911001',name:'Saved and watched'},{id:'tt911002',name:'Only on Watch later'},
      {id:'tt911003',name:'Finished movie'},{id:'tt911004',name:'Paused movie'}],
    series:{id:'tt911005',name:'Unfinished show'},
  };
  await page.addInitScript(({movies,series})=>{
    const collection={type:'movie',name:'Collection only',id:'trakt:movie:911006',metadataFetchedAt:Date.now()};
    const c1={key:'collection',name:'My collection',kind:'collection',source:'fixed',status:'verified',editable:true,rows:1,members:[{kind:'movie',titleId:collection.id}],titles:[collection],unresolved:[],unmatched:0};
    const c2={...c1,key:'list:31',kind:'list',source:'owned',name:'My favorites',rows:2,
      members:[...c1.members,{kind:'movie',titleId:movies[2].id}],titles:[collection,{...movies[2],type:'movie'}]};
    if(!localStorage.getItem('fixture-ready')){
      localStorage.setItem('hasimio:trakt-categories:v1',JSON.stringify({version:1,categories:[c1,c2]}));
      const asMeta=(m,type)=>({...m,type,description:'Fixture only',genres:['Drama'],metadataFetchedAt:Date.now()});
      localStorage.setItem('hasimio:library',JSON.stringify(movies.slice(0,2).map(m=>asMeta(m,'movie'))));
      localStorage.setItem('hasimio:progress-metadata:v1',JSON.stringify([
        ...movies.map(m=>asMeta(m,'movie')),
        {...asMeta(series,'series'),videos:[1,2].map(n=>({id:series.id+':1:'+n,season:1,episode:n,released:'2025-01-01'}))},
      ]));
      localStorage.setItem('fixture-ready','1');
    }
    const trakt=m=>({title:m.name,ids:{imdb:m.id},runtime:100}),time='2026-01-01T10:00:00Z';
    window.fixtureCalls=[];
    window.hasimioDesktop={getUpdate:async()=>({current:'1.0.8',status:'preview'}),onUpdate:()=>()=>{},trakt:async (_profile,action)=>{
      window.fixtureCalls.push(action);
      if(action==='status')return true;
      if(action==='pullCategories')return {version:1,categories:[c1,c2],directories:{owned:true,liked:true,collaboration:true},errors:[]};
      if(action==='pull')return {
        movies:[0,2].map(i=>({movie:trakt(movies[i]),last_watched_at:time})),
        shows:[{show:trakt(series),seasons:[{number:1,episodes:[{number:1,last_watched_at:time}]}]}],
        playback:[{movie:trakt(movies[3]),progress:20,paused_at:time}],
        watch:movies.slice(0,2).map(m=>({movie:trakt(m)})),
      };
      throw Error('Unexpected Trakt write: '+action);
    }};
  },fixtures);
  await page.goto(origin);
  const library=page.getByRole('button',{name:'Library',exact:true});
  try{await library.click();}catch(e){console.error((await page.locator('body').innerText()).slice(0,900));throw e;}
  const header=page.locator('.library-header .count-label');await header.filter({hasText:'6 titles'}).waitFor();
  const cards=page.locator('.library-workspace .poster-card');
  const filter=name=>page.getByRole('group',{name:'Watch status'}).getByRole('button',{name:new RegExp('^'+name)});
  for(const [name,count] of [['Watched history',3],['Watch later',2],['In progress',2],['Finished',2],['Not started',2],['All titles',6]]){
    await filter(name).click();await page.waitForFunction(count=>document.querySelectorAll('.library-workspace .poster-card').length===count,count);
  }
  await page.getByRole('button',{name:'Filters and display',exact:true}).click();
  const sources=page.getByLabel('Library source',{exact:true});await sources.selectOption('collection');
  assert.equal(await cards.count(),1);assert.match(await cards.first().innerText(),/Collection only/);
  await page.getByRole('group',{name:'Collection only, Trakt only, no catalog match'}).waitFor();
  assert.equal(await page.getByRole('button',{name:/Actions for Collection only/}).count(),0);
  await sources.selectOption('list:31');assert.equal(await cards.count(),2);
  await sources.selectOption('');await page.keyboard.press('Escape');
  await page.getByLabel('Search your library').fill('Finished movie');
  await cards.getByText('Finished movie',{exact:true}).first().waitFor();
  await page.getByRole('button',{name:/Actions for Finished movie/}).click();
  assert.equal(await page.getByRole('menuitemcheckbox',{name:'Add to Watch later'}).getAttribute('aria-checked'),'false');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Clear search'}).click();
  await page.setViewportSize({width:390,height:844});
  await page.getByLabel('Filters and display',{exact:true}).click();
  await page.getByLabel('Filter by watch status').selectOption('watched');
  await page.getByRole('navigation',{name:'titles pages'}).getByRole('status').filter({hasText:'of 3 titles'}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:library')).map(m=>m.id).sort()),fixtures.movies.slice(0,2).map(m=>m.id).sort());
  assert.deepEqual(await page.evaluate(()=>window.fixtureCalls.filter(x=>!['status','pull','pullCategories'].includes(x))),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: real Trakt import + Library navigation, six distinct titles, six filters, named list and collection, saved actions, desktop and 390px mobile with no outgoing watchlist or history writes.');
}finally{await browser?.close();await new Promise(r=>server.httpServer.close(r));}
