// Isolated Electron renderer run. Never read or change the owner's profile.
export async function reviewColors({origin,win,js,wait,click,byText,style,shot,pointer,openSettings,openLibrary,openSources,sleep,assert}){
 const setHex=async(role,v)=>{await js('(()=>{const e=document.getElementById('+JSON.stringify('hex-'+role)+');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+JSON.stringify(v)+');e.dispatchEvent(new Event("input",{bubbles:true}))})()');await sleep(50)};
 const stored=()=>js('JSON.parse(localStorage.getItem("hasimio:settings")).customColors');
 const restart=async()=>{await win.loadURL(origin);await wait('!!document.querySelector(".profile-menu-button")');};
 const expand=async()=>{if(!await js('!!document.querySelector("#personal-panel")'))await click('.personal-summary')};
 const apply=()=>byText('.personal-actions button','Apply colors');
 const geometry=async()=>{assert(await js('(()=>{const p=document.querySelector("#personal-panel"),r=p.getBoundingClientRect();return p.scrollWidth<=p.clientWidth+1&&[...p.querySelectorAll("button,input,.personal-preview")].every(e=>{const b=e.getBoundingClientRect();return b.right<=r.right+2&&b.left>=r.left-2})})()'));};
 const seeCinema=async()=>{await win.loadURL(origin+'/__approved_player');await wait('!!document.querySelector("[aria-label=\'Episode list\']")');await click('[aria-label="Episode list"]');await wait('document.querySelectorAll(".cinema-episode-item").length>0');};
 win.setContentSize(1056,708);await restart();await openSettings();await expand();
 assert.equal(await js('document.querySelector(".personal-actions button").disabled'),true);
 await setHex('selection','xy1234');assert.equal(await js('document.querySelector("#hex-selection").getAttribute("aria-invalid")'),'true');assert(await js('document.querySelector(".personal-actions button").disabled'));
 await setHex('selection','ffcc44');await setHex('hover','#385493');await setHex('surface','#e9e3ce');
 assert.equal(await stored(),undefined);assert.equal(await style('.personal-selected','color'),'rgb(0, 0, 0)');await apply();
 assert.deepEqual(await stored(),{selection:'#ffcc44',hover:'#385493',surface:'#e9e3ce'});await geometry();
 await js('document.querySelector(".custom-appearance").scrollIntoView({block:"start"})');await sleep(200);await shot('personal-desktop.png');
 win.setContentSize(390,844);await sleep(250);await geometry();await shot('personal-mobile.png');win.setContentSize(1056,708);await sleep(200);
 for(const palette of ['Graphite','Mineral']){
  await restart();await openSettings();await byText('.source-palette-choice',palette);await expand();assert.equal(await js('document.querySelector("#hex-hover").value'),'#385493');
  await openLibrary();await wait('!document.querySelector(".detail-actions .button.primary").disabled');await pointer('.detail-title h2');await sleep(250);
  assert.equal(await style('.detail-actions .button.primary','backgroundColor'),'rgb(255, 204, 68)');assert.equal(await style('.detail-actions .button.primary','color'),'rgb(0, 0, 0)');
  await shot('custom-title-'+palette+'.png');await openSources();await wait('!document.querySelector(".source-compact-play").disabled');await pointer('.source-compact-copy');await sleep(250);
  assert.equal(await style('.source-compact-play','backgroundColor'),'rgb(255, 204, 68)');assert.equal(await style('.source-compact-play','color'),'rgb(0, 0, 0)');
  assert.equal(await style('.source-sheet','backgroundColor'),'rgb(233, 227, 206)');assert.equal(await style('.source-row-provider strong','color'),'rgb(0, 0, 0)');
  assert.equal(await style('.source-quality-group [aria-pressed=true]','backgroundColor'),'rgb(255, 204, 68)');assert.equal(await style('.source-quality-group [aria-pressed=true]','color'),'rgb(0, 0, 0)');
  await js('document.querySelector(".source-sheet-row").scrollIntoView({block:"center"})');await sleep(170);await pointer('.source-sheet-row');
  assert.equal(await style('.source-sheet-row','backgroundColor'),'rgb(56, 84, 147)');assert.equal(await style('.source-row-provider strong','color'),'rgb(255, 255, 255)');
  await shot('custom-sources-'+palette+'.png');await seeCinema();await pointer('.cinema-menu-header');
  assert.equal(await style('.cinema-menu[aria-label="Episodes"]','backgroundColor'),'rgb(233, 227, 206)');assert.equal(await style('.cinema-episode-item.is-current','backgroundColor'),'rgb(255, 204, 68)');
  await shot('custom-cinema-'+palette+'.png');
 }
 await restart();await openSettings();await expand();await click('[aria-label="Reset selection to default"]');assert.equal((await stored()).selection,'#ffcc44');await apply();
 assert.deepEqual(await stored(),{hover:'#385493',surface:'#e9e3ce'});await openLibrary();await openSources();assert.equal(await style('.source-quality-group [aria-pressed=true]','backgroundColor'),'rgb(75, 80, 86)');
 await restart();await openSettings();await expand();await byText('.personal-actions button','Reset all');await apply();await restart();await openSettings();await expand();
 assert.equal(await stored(),undefined);assert.equal(await js('document.documentElement.hasAttribute("data-custom-hover")'),false);assert.equal(await js('document.querySelector(".personal-actions button").disabled'),true);
 await openLibrary();await openSources();assert.equal(await style('.source-sheet','backgroundColor'),'rgb(36, 38, 41)');assert.equal(await js('document.querySelector(".stream-picker").hasAttribute("data-custom-media")'),false);
 console.log('PASS custom colors: actual Settings, real Sources, Cinema menu, both palettes, hover + selected, compact desktop and 390px mobile, partial + global reset, validation, persistent reload, isolated data.');
}
