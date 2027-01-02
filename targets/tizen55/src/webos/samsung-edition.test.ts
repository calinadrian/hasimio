import {afterEach,describe,expect,it,vi} from 'vitest';
import {editionLabel,samsungUpdateNotice,samsungWidgetVersion} from './samsung-edition';
afterEach(()=>vi.unstubAllGlobals());
describe('Samsung edition status',()=>{
  it('uses the current widget record instead of the desktop release',()=>{
    vi.stubGlobal('window',{tizen:{application:{getCurrentApplication:()=>({appInfo:{id:'HasimioTV1.Hasimio',version:'1.0.54'}})}}});
    expect(samsungWidgetVersion()).toBe('1.0.54');
    expect(editionLabel(true,'1.0.8')).toBe('v1.0.54');
    expect(editionLabel(false,'1.0.8')).toBe('v1.0.8');
  });
  it('has a neutral Samsung fallback when installed metadata is unavailable',()=>{
    vi.stubGlobal('window',{});
    expect(samsungWidgetVersion()).toBeUndefined();
    expect(editionLabel(true,'1.0.8')).toBe('Samsung TV');
    expect(samsungUpdateNotice).toContain('matching Hasimio Player');
  });
  it('keeps working if the TV declines its application query',()=>{
    vi.stubGlobal('window',{tizen:{application:{getCurrentApplication(){throw Error('unavailable')}}}});
    expect(editionLabel(true,'1.0.8')).toBe('Samsung TV');
  });
});
