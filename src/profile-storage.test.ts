import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {createProfile,profiles,removeProfile,renameProfile} from './profile-storage';

const registry='hasimio:profiles:v1';
let data:Map<string,string>;
beforeEach(()=>{
  data=new Map();
  vi.stubGlobal('localStorage',{
    get length(){return data.size;},
    key:(index:number)=>[...data.keys()][index]??null,
    getItem:(key:string)=>data.get(key)??null,
    setItem:(key:string,value:string)=>data.set(key,value),
    removeItem:(key:string)=>data.delete(key),
  });
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it('preserves the registry when a temporary read failure occurs during an edit',()=>{
  createProfile('Second',1);
  const saved=data.get(registry);
  vi.spyOn(localStorage,'getItem').mockImplementation(()=>{throw Error('Storage unavailable');});
  expect(()=>createProfile('Third',2)).toThrow(/profile list/);
  expect(()=>renameProfile('default','Updated',3)).toThrow(/profile list/);
  expect(data.get(registry)).toBe(saved);
});
it('keeps saved data if removing a profile from the registry fails',()=>{
  const profile=createProfile('Second',1);
  const identity='hasimio:profile:'+profile.id+':sync:identity';
  data.set(identity,'linked');
  vi.spyOn(localStorage,'setItem').mockImplementation(()=>{throw Error('Storage unavailable');});
  expect(()=>removeProfile(profile.id)).toThrow();
  expect(data.get(identity)).toBe('linked');
  expect(profiles()).toContainEqual(profile);
});
it('only removes keys for the chosen profile and drops its sync identity before its library',()=>{
  const second=createProfile('Second',1),third=createProfile('Third',2);
  const prefix='hasimio:profile:'+second.id+':';
  for(const scope of ['hasimio:',prefix,'hasimio:profile:'+third.id+':']){
    data.set(scope+'library','[]');
    data.set(scope+'sync:identity','linked');
  }
  const remove=vi.spyOn(localStorage,'removeItem');
  removeProfile(second.id);
  expect(remove.mock.calls).toEqual([[prefix+'sync:identity'],[prefix+'library']]);
  expect(data.get('hasimio:library')).toBe('[]');
  removeProfile('default');
  expect(data.has('hasimio:library')).toBe(false);
  expect(data.get('hasimio:profile:'+third.id+':sync:identity')).toBe('linked');
  expect(profiles()).toEqual([third]);
  expect(()=>removeProfile(third.id)).toThrow(/at least one/);
});

it('on Samsung, removing the original profile keeps the device-wide account for remaining profiles',async()=>{
  vi.stubEnv('VITE_TIZEN_STANDALONE','true');vi.resetModules();
  try{
    const p=await import('./profile-storage'),d=await import('./debrid');
    const other=p.createProfile('Test profile',1),otherLibrary='hasimio:profile:'+other.id+':library';
    data.set('hasimio:library','original fixture library');data.set(otherLibrary,'other fixture library');
    expect(d.saveDebrid({provider:'torbox',key:'fictional-settings-only'})).toBe(true);
    p.removeProfile('default');
    expect(data.has('hasimio:library')).toBe(false);expect(data.get(otherLibrary)).toBe('other fixture library');
    expect(d.savedDebrid()?.provider).toBe('torbox');
    expect(d.saveDebrid(undefined)).toBe(true);expect(d.savedDebrid()).toBeUndefined();
  }finally{vi.unstubAllEnvs();vi.resetModules();}
});
