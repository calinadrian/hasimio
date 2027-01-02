import {describe,it,expect} from 'vitest';
import {validColors,contrast,ink,normalizeHex,mediaTokens,hasColors,mediaAppearance,paletteColors,statusColors} from './custom-colors';
import {readFileSync} from 'node:fs';
const paletteCss=readFileSync(new URL('./semantic-palette.css',import.meta.url),'utf8');
import {validSetting,defaultSettings} from './preferences';
describe('profile custom colors',()=>{
 it('does not alter either built-in palette when absent or cleared',()=>{
  expect(defaultSettings.customColors).toBeUndefined();
  for(const p of ['graphite','mineral'] as const)for(const value of [undefined,{}]){
   expect(mediaTokens(value,p)).toEqual({});expect(mediaAppearance(value,p)).toBeUndefined();expect(hasColors(value)).toBeUndefined();
  }
 });
 it('allows only known six-digit color values at the storage boundary',()=>{
  for(const value of [null,7,[],'green',{other:'#000000'},{hover:'red'},{selection:'url(https://example.invalid)'},{surface:'#fff'}])expect(validSetting('customColors',value)).toBe(false);
  expect(validColors({selection:'#2088AA',surface:'#e1e4ff'})).toBe(true);
  expect(normalizeHex(' C0FFee ')).toBe('#c0ffee');expect(normalizeHex('#000')).toBeUndefined();
 });
 it('keeps roles independent and uses whichever base palette is chosen',()=>{
  for(const p of ['graphite','mineral'] as const){
   expect(mediaTokens({hover:'#820501'},p)['--media-quality-current']).toBeUndefined();
   expect(mediaTokens({selection:'#b0dc42'},p)['--media-row-hover']).toBeUndefined();
   expect(mediaTokens({selection:'#b0dc42'},p)['--media-sheet']).toBeUndefined();
   expect(mediaTokens({surface:'#f1e5c4'},p)['--media-quality-current']).toBe(paletteColors[p].selection);
  }
 });
 it('uses the approved semantic status inks and keeps them legible on custom media surfaces',()=>{
  for(const [role,color] of Object.entries(statusColors)){
   expect(paletteCss).toContain('--h-status-'+role+'-base:'+color);
   for(const surface of ['#000000','#787878','#ffffff','#00ff00','#ff0000','#0000ff','#e1b959']){
    const v=mediaTokens({surface},'graphite');
    expect(contrast(v['--h-status-'+role],v['--media-sheet'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v['--h-status-'+role],v['--media-canvas'])).toBeGreaterThanOrEqual(4.5);
   }
  }
 });
 it('automatically chooses AA text even at the black/white crossover',()=>{
  const vals=['#000000','#010203','#757575','#787878','#ffffff','#00ff00','#ff0000','#0000ff','#e1b959'];
  for(const c of vals){
   expect(contrast(c,ink(c))).toBeGreaterThanOrEqual(4.5);
   const v=mediaTokens({surface:c,selection:c,hover:c},'mineral');
   for(const [bg,fg] of [['--media-sheet','--media-muted'],['--media-sheet','--media-positive'],['--media-quality-current','--media-quality-ink'],['--media-row-hover','--custom-row-text'],['--media-row-hover','--media-row-muted'],['--media-sheet','--custom-sheet-ink']])expect(contrast(v[bg],v[fg])).toBeGreaterThanOrEqual(4.5);
   expect(contrast(v['--media-sheet'],v['--media-quality-border'])).toBeGreaterThanOrEqual(3);
  }
 });
});
