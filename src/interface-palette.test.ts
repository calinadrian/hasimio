import {describe,expect,it} from 'vitest';
import {contrast} from './custom-colors';
import {validSetting} from './preferences';
import {paletteDefaults,paletteKeys,paletteTokens} from './interface-palette';
import {collectionLayout} from './PagedCollection';

describe('Crimson theme',()=>{
  it('uses the five reference colors for the default controls',()=>{
    const tokens=paletteTokens(paletteDefaults);
    expect([tokens['--brand-accent'],tokens['--brand-bg'],tokens['--brand-text'],tokens['--brand-surface'],tokens['--brand-hover']])
      .toEqual(['#b5122a','#111111','#f5f0e6','#343434','#800020']);
    expect(tokens['--brand-on-accent']).toEqual('#f5f0e6');
  });
  it('only accepts complete profile palettes with valid hex colors',()=>{
    expect(validSetting('interfaceTheme','crimson')).toBe(true);
    expect(validSetting('interfaceTheme','classic')).toBe(true);
    expect(validSetting('interfaceTheme','blue')).toBe(false);
    expect(validSetting('interfacePalette',paletteDefaults)).toBe(true);
    for(const invalid of [null,{},[],{...paletteDefaults,extra:'#111111'},...paletteKeys.map(key=>({...paletteDefaults,[key]:'red'}))])
      expect(validSetting('interfacePalette',invalid)).toBe(false);
  });
  it('keeps foreground and muted text readable on custom controls and panels',()=>{
    for(const color of ['#111111','#ffffff','#787878','#f3ac12','#800020','#a45fba']){
      const t=paletteTokens({accent:color,background:color,text:color,surface:'#343434',hover:'#ffffff'});
      for(const bg of [t['--brand-bg'],t['--brand-panel'],t['--brand-raised'],t['--brand-soft']]){
        expect(contrast(bg,t['--brand-text'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(bg,t['--brand-muted'])).toBeGreaterThanOrEqual(4.5);
      }
      for(const role of ['accent','surface','hover'] as const)
        expect(contrast(t[`--brand-${role}`],t[`--brand-on-${role}`])).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('single-screen title grids',()=>{
  it('budgets space for every row, caption and gutter',()=>{
    for(const [w,h] of [[288,154],[356,385],[660,186],[720,422],[1085,470],[1600,790]]){
      for(const size of ['small','medium','large'] as const)for(const wide of [false,true]){
        const {columns,rows,gap,artHeight}=collectionLayout(w,h,size,wide);
        expect(columns).toBeGreaterThan(0);
        expect(artHeight).toBeGreaterThan(0);
        expect(rows*(artHeight+(wide?0:52))+(rows-1)*gap).toBeLessThanOrEqual(h);
      }
    }
  });
  it('uses more of a large library on the small poster setting',()=>{
    const capacity=(size:'large'|'small')=>{const {columns,rows}=collectionLayout(1085,470,size);return columns*rows;};
    expect(capacity('small')).toBeGreaterThan(capacity('large'));
  });
});