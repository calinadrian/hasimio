// Real React entry with isolated storage, synthetic titles and no network providers.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright';
import {createServer,preview} from 'vite';
import react from '@vitejs/plugin-react';

const production=process.argv.includes('--production');
const server=production?await preview({configFile:false,preview:{host:'127.0.0.1',port:0}}):await createServer({
  configFile:false,plugins:[react()],cacheDir:'.cache/vite-browse-qa',
  optimizeDeps:{entries:['index.html']},server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
});
let browser;
try{
  if(!production)await server.listen();
  const origin=server.resolvedUrls.local[0];
  const installed=process.env.BROWSER_EXE||[
    chromium.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find(existsSync);
  browser=await chromium.launch({executablePath:installed,headless:true});
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{
    if(message.type()==='error'&&!message.text().startsWith('Failed to load resource'))errors.push(message.text());
  });
  page.setDefaultTimeout(7500);
  const library=['Summer','Autumn','Winter'].map((name,i)=>({
    name,type:'movie',id:'open:qa-'+i,genres:[i?'Drama':'Adventure'],releaseInfo:'2026',
    metadataFetchedAt:Date.now(),background:origin+'favicon.png',description:'Local test title.',
  }));
  const progress=Object.fromEntries(library.slice(0,2).map((meta,i)=>[
    'movie:'+meta.id,{position:i?100:25,duration:100,completed:i===1,updatedAt:Date.now(),titleKey:'movie:'+meta.id},
  ]));
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(!url.startsWith(origin))return route.abort();
    if(url.startsWith(origin+'api/'))return route.fulfill({json:{
      metas:url.includes('/catalog/movie/popular')?library:[],hasMore:false,people:[],streams:[],
      channels:[null,{name:'Invalid',servers:[]},...Array.from({length:64},(_,i)=>({
        id:'fixture'+i,name:'Test Channel '+i,provider:'IPTV-org',servers:[{id:'one',name:'Local'}],
      }))],
    }});
    return route.continue();
  });
  await page.goto(origin+'favicon.png');
  await page.evaluate(({library,progress})=>{
    localStorage.setItem('hasimio:library',JSON.stringify(library.slice(0,2)));
    localStorage.setItem('hasimio:watch-later',JSON.stringify(library.slice(1)));
    localStorage.setItem('hasimio:playback-progress:v1',JSON.stringify(progress));
  },{library,progress});
  const field=page.locator('.search input');
  const profile=page.locator('.profile-menu-button');
  const items=page.locator('.shelf-grid .poster-card');
  const button=label=>page.getByRole('button',{name:label,exact:true});
  const mobile=width=>page.setViewportSize({width,height:844});
  const fit=async selector=>{
    const overflow=await page.locator(selector).evaluate(el=>Math.max(
      el.scrollWidth-el.clientWidth,document.documentElement.scrollWidth-innerWidth,
    ));
    assert(overflow<=2,selector+' overflows by '+overflow);
  };
  await page.goto(origin);
  await page.locator('.hero-actions').waitFor();
  await page.locator('.hero-actions .secondary:not(.hero-save)').click();
  const details=page.locator('.detail-dialog[open]');
  await details.locator('.source-overview-options button').first().waitFor();
  for(const width of [1366,390,320]){
    await mobile(width);
    await fit('.detail-dialog');
    await fit('.detail-actions');
    await details.locator('.source-overview-options button').first().click();
    await details.locator('.source-sheet-row').first().waitFor();
    await fit('.source-sheet-dialog');
    assert.equal(await details.locator('.source-quality-group [aria-pressed=true]').count(),1);
    assert.equal(await details.locator('video').count(),0);
    const release=details.locator('.source-release-toggle').first();
    assert.equal(await release.getAttribute('aria-expanded'),'false');
    await release.click();
    await details.locator('.source-release-panel').first().waitFor();
    await page.keyboard.press('Escape');
    await details.locator('.detail-heading').waitFor();
    assert(await details.locator('[data-source-shortcut]').first().evaluate(el=>el===document.activeElement));
  }
  await details.locator('.close-dialog').click();
  await mobile(1366);
  console.log('PASS More info, quality shortcuts, release details, no autoplay and Back at 1366, 390 and 320px');
  const firstTitle=await page.locator('.hero-title h1').textContent();
  await button('Next featured title').click();
  assert.notEqual(await page.locator('.hero-title h1').textContent(),firstTitle);
  await button('Feature '+firstTitle).click();
  assert.equal(await page.locator('.hero-title h1').textContent(),firstTitle);
  await button('Filters and display').click();
  await page.getByLabel('Filter by genre').focus();
  await page.keyboard.press('Escape');
  assert.equal(await button('Filters and display').getAttribute('aria-expanded'),'false');
  assert(await button('Filters and display').evaluate(el=>document.activeElement===el));
  await mobile(780);
  await fit('.topbar');
  await button('Previous featured title').click();
  await button('Collapse navigation').click();
  await page.locator('.spotlight-choices').waitFor();
  await fit('.hero-actions');
  await page.reload();
  await button('Expand navigation').click();
  await mobile(1366);
  await profile.click();await profile.click();
  assert.equal(await profile.getAttribute('aria-expanded'),'false');
  await profile.click();
  await page.getByRole('menuitem',{name:'Settings'}).click();
  await button('Playback').click();
  const auto=page.getByLabel('Play the next episode automatically');
  await auto.uncheck();
  await button('Subtitles').click();
  await mobile(320);
  await page.getByLabel('Settings section',{exact:true}).selectOption('playback');
  assert.equal(await auto.isChecked(),false);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:settings')).autoPlayNext),false);
  await fit('.app-settings');
  await button('Library').click();
  await page.locator('.library-header').waitFor();
  await items.nth(2).waitFor();
  assert.equal(await items.count(),3);
  assert.equal(await page.evaluate(()=>localStorage.getItem('hasimio:watch-later')),null);
  await button('Filters and display').click();
  await page.getByLabel('Filter by watch status').selectOption('finished');
  assert.equal(await items.count(),1);
  assert.match(await items.first().innerText(),/Autumn/);
  assert.equal(await page.locator('.wide-card').count(),0);
  await fit('.browse-tools');
  await page.getByLabel('Filter by genre').selectOption('Adventure');
  await button('Clear search and filters').click();
  await items.nth(2).waitFor();
  assert.equal(await items.count(),3);
  await field.fill('No matches');
  await page.locator('.browse-empty').waitFor();
  await field.press('Escape');
  assert.equal(await field.inputValue(),'');
  await items.nth(2).waitFor();
  assert.equal(await items.count(),3);
  await mobile(1440);
  await page.getByLabel('Library order').selectOption('year');
  await button('Filters and display').click();
  await button('Reset filters and sorting').click();
  assert.equal(await button('Filters and display').getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator('.active-browse-filters').count(),0);
  const action=page.locator('.shelf-grid .poster-save').first();
  await action.focus();
  await action.press('ArrowDown');
  await page.locator('.poster-menu-item:focus').waitFor();
  await page.keyboard.press('Escape');
  assert(await action.evaluate(el=>el===document.activeElement));
  await action.click();
  await page.getByRole('menuitemcheckbox',{name:'Remove from Watch later'}).click();
  assert.equal(await items.count(),2);
  await button('Undo').click();
  await items.nth(2).waitFor();
  assert.equal(await items.count(),3);
  console.log('PASS profile menu, featured navigation, playback settings, mobile filters, search, poster menu, Undo and saved-list migration');

  await mobile(375);
  await button('Live TV').click();
  await page.locator('.live-tv-list-footer').waitFor();
  for(const [width,height] of [[900,600],[1366,768],[1920,1080],[320,760],[375,844]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1&&
      ['.live-tv-channel-list','.live-tv-list-footer','.live-tv-browser','.live-tv-stage','.live-tv-collections'].every(selector=>{
        const el=document.querySelector(selector);return el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().bottom<=innerHeight;
      })),'Live TV must fit '+width+'x'+height);
  }
  await button('Next channels').click();
  assert.equal(await page.getByLabel('Channel page').inputValue(),'1');
  await page.getByLabel('Search channels',{exact:true}).fill('Test Channel 43');
  await page.locator('.live-tv-channel-select').filter({hasText:'Test Channel 43'}).click();
  await page.locator('.live-tv-idle button:focus').waitFor();
  const stage=await page.locator('.live-tv-stage').boundingBox();
  assert(stage.y>0&&stage.y+stage.height<770);
  assert.equal(await page.locator('.live-tv-stage video').count(),0);
  assert.equal(await page.locator('.live-tv-channel-title h2').innerText(),'Test Channel 43');
  console.log('PASS switching channels on a phone brings Watch channel into view without autoplay');
  await mobile(1440);

  await page.locator('.top-nav [aria-label="Calendar"]').click();
  const picker=page.locator('.cal-month-trigger');
  await picker.click();
  const initialYear=await page.locator('.cal-year strong').innerText();
  await button('Next year').click();
  assert.equal(await page.locator('.cal-year strong').innerText(),String(Number(initialYear)+1));
  await page.keyboard.press('Escape');
  assert.equal(await picker.getAttribute('aria-expanded'),'false');
  assert(await picker.evaluate(el=>document.activeElement===el));
  for(const width of [1440,390,320]){
    await mobile(width);await picker.click();await fit('.cal-month-options');
    await page.locator('.cal-months button').first().click();
    await fit('.cal-grid');
    await page.locator('[data-calendar-day="1"]').focus();
    await page.keyboard.press('ArrowLeft');
    await page.locator('[data-calendar-day="31"]:focus').waitFor();
    await page.keyboard.press('ArrowRight');
    await page.locator('[data-calendar-day="1"]:focus').waitFor();
    await button('Today').click();
    assert.equal(await page.locator('.cal-day[aria-current="date"]').getAttribute('aria-pressed'),'true');
  }
  await mobile(1440);
  console.log('PASS calendar month picker, year navigation, Escape, cross-month keyboard focus and Today');
  // Simulate storage failure during the old Watch later migration. A retry
  // must write the merged list before retiring the legacy key.
  await page.evaluate(meta=>localStorage.setItem('hasimio:watch-later',JSON.stringify([meta])),{...library[0],id:'open:qa-last',name:'Spring'});
  await page.addInitScript(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='hasimio:library'&&!sessionStorage.getItem('qa-writable'))throw new DOMException('Blocked','SecurityError');
      original.call(this,key,value);
    };
  });
  await page.reload();
  await page.locator('.storage-warning').waitFor();
  assert(await page.evaluate(()=>!!localStorage.getItem('hasimio:watch-later')));
  await page.evaluate(()=>sessionStorage.setItem('qa-writable','1'));
  await page.locator('.storage-warning button').click();
  await page.locator('.storage-warning').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:library')).length),4);
  assert.equal(await page.evaluate(()=>localStorage.getItem('hasimio:watch-later')),null);
  await page.evaluate(()=>localStorage.setItem('hasimio:library','damaged'));
  await page.reload();
  await page.locator('.storage-warning').waitFor();
  await button('Library').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('hasimio:library')),'damaged');
  console.log('PASS failed write, migration retry and unreadable library protection');

  // Verify fitted grids and tab return with a large saved collection.
  await page.evaluate(()=>{
    const titles=Array.from({length:620},(_,i)=>({
      id:'open:long-'+i,name:'Library entry '+i,type:'movie',runtime:'100 min',metadataFetchedAt:Date.now(),
    }));
    const history=Object.fromEntries(titles.map(({id},index)=>['movie:'+id,{
      titleKey:'movie:'+id,videoId:id,completed:true,duration:6000,position:6000,updatedAt:Date.now()-index*1000,
    }]));
    localStorage.setItem('hasimio:library',JSON.stringify(titles));
    localStorage.setItem('hasimio:playback-progress:v1',JSON.stringify(history));
  });
  await page.reload();
  await button('Library').click();
  await items.first().waitFor();
  const checkPages=async()=>{
    for(const [width,height] of [[900,600],[1280,720],[1366,768],[1920,1080],[390,844],[320,760]]){
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await fit('.collection-grid');
      await fit('.collection-pager');
      assert(await page.evaluate(()=>{
        const grid=document.querySelector('.collection-grid'),pager=document.querySelector('.collection-pager');
        return grid.childElementCount>0&&grid.childElementCount<100&&grid.scrollHeight<=grid.clientHeight+1&&
          pager.getBoundingClientRect().bottom<=innerHeight&&document.documentElement.scrollHeight<=innerHeight+1;
      }),'Titles and controls must fit '+width+'x'+height);
    }
    await mobile(1440);
  };
  await checkPages();
  await button('Next titles page').click();
  await page.locator('.collection-pager [aria-current=page]').filter({hasText:/^2$/}).waitFor();
  const secondPage=await items.first().innerText();
  await button('Progress').click();
  await page.locator('.progress-movie').first().waitFor();
  await checkPages();
  await button('Library').click();
  await items.first().waitFor();
  assert.equal(await page.locator('.collection-pager [aria-current=page]').innerText(),'2');
  assert.equal(await items.first().innerText(),secondPage);
  console.log('PASS 620 titles, paired viewport-sized grids, restored Library page');
  // Exercise the extra 32px of Windows chrome and the native updater with isolated data.
  await page.addInitScript(()=>{
    let publish;
    const state={current:'1.0.3',status:'idle'};
    window.hasimioDesktop={
      windowChrome:true,getUpdate:async()=>state,
      onUpdate:listener=>{publish=listener;return ()=>{};},
      checkForUpdates:async()=>publish({...state,status:'latest',checkedAt:Date.now()}),
    };
  });
  await page.clock.setFixedTime(new Date(2026,10,12,10));
  await page.evaluate(({library,progress})=>{
    const tracked=library.map(movie=>({...movie,released:'2026-11-12T18:45:00',videos:[{id:movie.id,released:'2026-11-12T18:45:00'}]}));
    localStorage.setItem('hasimio:library',JSON.stringify(tracked));
    localStorage.setItem('hasimio:playback-progress:v1',JSON.stringify(progress));
  },{library,progress});
  await page.reload();
  await button('Calendar').click();
  await page.locator('.cal-upcoming').first().waitFor();
  assert.equal(await page.locator('.cal-day').count(),42);
  for(const [width,height] of [[900,600],[1280,720],[1366,768],[1920,1080]]){
    await page.setViewportSize({width,height});
    await fit('.cal-workspace');
    assert(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1&&
      ['.cal-grid','.cal-agenda'].every(selector=>document.querySelector(selector).getBoundingClientRect().bottom<=innerHeight)),
      'Month should fit at '+width+'x'+height);
  }
  await button('Tracked titles').click();
  await page.locator('.cal-tracking[open] .cal-tracked-title').first().waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.cal-tracking[open]').waitFor({state:'detached'});
  await button('Progress').click();
  await page.locator('.progress-movie').first().waitFor();
  assert.equal(await page.locator('.progress-movie .progress-row-track').first().getAttribute('aria-valuenow'),'25');
  await button('Activity').click();
  await page.locator('.progress-heatmap').waitFor();
  await button('Hide activity').click();
  await button('Achievements').click();
  await page.locator('.ach-compact-head').first().waitFor();
  assert.doesNotMatch(await page.locator('.achievements-page').innerText(),/milestone/i);
  assert(await page.locator('.ach-meter-track').first().evaluate(el=>el.clientHeight>0));
  await page.locator('.ach-compact-footer button').first().click();
  await page.locator('.ach-dialog[open] .ach-check-row').first().waitFor();
  await button('Close checklist').click();
  await button('Timelines').click();
  await page.locator('.ach-rail').first().waitFor();
  await button('Cards').click();
  await button('Extensions').click();
  await page.locator('.extension-group').first().waitFor();
  assert.equal(await page.locator('.update-panel,.engine-panel').count(),0);
  await button('Settings').click();
  const palette=['#b5122a','#111111','#f5f0e6','#343434','#800020'];
  const inputs=page.locator('.palette-field input[type=text]');
  const readColors=async()=>{await inputs.first().waitFor();return inputs.evaluateAll(els=>els.map(el=>el.value));};
  assert.deepEqual(await readColors(),palette);
  await inputs.first().fill('oops');
  assert(await button('Apply colors').isDisabled());
  const custom=['#3377ee','#081725','#e1e4ff','#242942','#353973'];
  for(const [i,color] of custom.entries())await inputs.nth(i).fill(color);
  const cssColor=name=>page.evaluate(token=>getComputedStyle(document.documentElement).getPropertyValue(token).trim(),name);
  assert.equal(await cssColor('--brand-accent'),palette[0]);
  await button('Apply colors').click();
  assert.equal(await cssColor('--brand-accent'),custom[0]);
  await page.reload();
  await button('Settings').click();
  assert.deepEqual(await readColors(),custom);
  await page.locator('.theme-choice.cinema').click();
  assert.equal(await cssColor('--brand-accent'),'#e2b464');
  await inputs.first().fill('#7766ee');await button('Apply colors').click();
  await page.locator('.theme-choice.oled').click();
  assert.deepEqual(await readColors(),['#97c5ff','#000000','#f2f6ff','#20242b','#234671']);
  await inputs.nth(4).fill('#331a46');await button('Apply colors').click();
  await page.reload();await button('Settings').click();
  assert.equal((await readColors())[4],'#331a46');
  await page.locator('.theme-choice.cinema').click();
  assert.equal((await readColors())[0],'#7766ee');
  await button('Restore defaults').click();await button('Apply colors').click();
  assert.equal(await cssColor('--brand-accent'),'#e2b464');
  await page.locator('.theme-choice.crimson').click();
  assert.deepEqual(await readColors(),custom);
  await button('Restore defaults').click();
  await button('Apply colors').click();
  assert.equal(await cssColor('--brand-hover'),palette[4]);
  console.log('PASS five-color editing, invalid input, preview, persistence, theme change and reset');
  await button('Updates').click();
  await button('Check for updates').click();
  await page.getByText('You have the latest version.').waitFor();
  await mobile(390);
  await fit('.update-panel');
  assert.equal(await page.locator('.settings-jump').inputValue(),'updates');
  console.log('PASS Windows six-week calendar fit, tracked titles, unfinished films, activity, achievement views and Settings updates');
  // Multi-provider titles can expose all six quality tiers, plus a partial failure.
  const movie={...library[0],id:'tt0123456',name:'Quality comparison'};
  const tiers=['720p','1080p','2K','4K','SD','Other'];
  let failProvider=true;
  await page.route('**/api/streaming/health*',route=>route.fulfill({json:{available:true,apiVersion:1,engineVersion:'1.0.4'}}));
  await page.route('**/stream/movie/tt0123456.json*',route=>{
    if(failProvider&&route.request().url().includes('torrentdownloads'))return route.fulfill({status:503,json:{}});
    if(!route.request().url().includes('/torrentio/'))return route.fulfill({json:{streams:[]}});
    const streams=tiers.flatMap((quality,j)=>Array.from({length:j===1?101:2},(_,i)=>({
      quality,name:quality,title:'Fixture '+i,sizeBytes:j===4?undefined:(i+1)*1024**3,
      url:'https://example.invalid/'+quality+'/'+i+'.mp4',
    })));
    return route.fulfill({json:{streams}});
  });
  await page.evaluate(m=>localStorage.setItem('hasimio:library',JSON.stringify([m])),movie);
  await page.setViewportSize({width:1366,height:900});
  await page.reload();
  await button('Library').click();
  await page.locator('.poster-card').first().click();
  const shortcuts=details.locator('[data-source-shortcut]');
  await shortcuts.nth(5).waitFor();
  await details.locator('.quality-warning').waitFor();
  assert.match(await shortcuts.nth(1).getAttribute('aria-label'),/1080p, 101 sources, 1\.0 GB – 101\.0 GB/);
  assert.equal(await shortcuts.nth(4).locator('.quality-size').count(),0);
  for(const width of [1366,1056,955,820,760,390,320]){
    await mobile(width);
    await fit('.source-overview-options');
    const boxes=await shortcuts.evaluateAll(buttons=>buttons.map(b=>{
      const r=b.getBoundingClientRect();
      return {y:r.y,height:r.height,fit:b.scrollWidth<=b.clientWidth+1&&[...b.children].every(c=>{
        const box=c.getBoundingClientRect();
        return !box.width||(box.left>=r.left-1&&box.right<=r.right+1);
      })};
    }));
    assert(boxes.every(box=>box.fit&&box.height>=44),'Quality fit at '+width+': '+JSON.stringify(boxes));
    if(width>=955)assert(boxes.every(box=>box.y===boxes[0].y&&box.height<=64),'Single compact quality row at '+width);
    if(width<=390)assert.equal(new Set(boxes.map(box=>box.y)).size,6);
  }
  await mobile(1366);
  failProvider=false;
  await details.locator('.quality-warning button').click();
  await details.locator('.quality-warning').waitFor({state:'detached'});
  await shortcuts.first().focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await details.locator('.source-quality-group [aria-pressed=true]').waitFor();
  assert.match(await details.locator('.source-quality-group [aria-pressed=true]').getAttribute('aria-label'),/^SD,/);
  assert.equal(await details.locator('video').count(),0);
  await page.keyboard.press('Escape');
  await details.locator('[data-source-shortcut="SD"]:focus').waitFor();
  console.log('PASS six quality shortcuts, counts and file sizes, partial failure retry, keyboard selection and restored focus');
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  if(production)server.httpServer.close();
  else await server.close();
}
