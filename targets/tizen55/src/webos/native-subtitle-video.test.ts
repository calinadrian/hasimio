import {describe,expect,it} from 'vitest';
import {nativeSubtitleVideo,nativeSubtitleLanguage} from './native-subtitle-video';
describe('Samsung native subtitle identity',()=>{
  it('only accepts the selected IMDb movie',()=>{
    expect(nativeSubtitleVideo('movie','tt1234567','tt1234567')).toBe('tt1234567');
    expect(nativeSubtitleVideo('movie','tt1234567','tt7654321')).toBeUndefined();
    expect(nativeSubtitleVideo('movie','tt1234567','tt1234567:1:2')).toBeUndefined();
    expect(nativeSubtitleVideo('movie','tt1234567','tt1234567/23')).toBeUndefined();
  });
  it('requires an exact selected series or anime episode, never just the series ID',()=>{
    expect(nativeSubtitleVideo('series','tt1234567','tt1234567:2:15')).toBe('tt1234567:2:15');
    expect(nativeSubtitleVideo('series','tt1234567','tt1234567:0:1')).toBe('tt1234567:0:1');
    expect(nativeSubtitleVideo('anime','tt1234567','tt1234567:4:2')).toBe('tt1234567:4:2');
    for(const input of ['tt1234567','tt7654321:1:2','tt1234567:1','tt1234567:1:100000','tt1234567:10000:1','tt1234567:1:2|eng','tt1234567:1:2\n','tt1234567:1:2/50'])expect(nativeSubtitleVideo('series','tt1234567',input)).toBeUndefined();
  });
  it('normalizes only valid preferred language tags and falls back without reading other settings',()=>{
    for(const [input,expected] of [['RON','ron'],['pt-BR','pt-br'],['eng','eng'],['','eng'],['Romanian','eng'],['en|secret','eng'],['en\n','eng'],[null,'eng']])expect(nativeSubtitleLanguage(input)).toBe(expected);
    expect(nativeSubtitleVideo('series','kitsu:123','tt1234567:1:2')).toBeUndefined();
    expect(nativeSubtitleVideo('series','tt1234567','kitsu:123:2')).toBeUndefined();
    expect(nativeSubtitleVideo('direct','tt1234567','tt1234567')).toBeUndefined();
  });
});
