import {describe,expect,it} from 'vitest';
import {contrast} from './custom-colors';
import {defaultSettings,validSetting} from './preferences';
import {paletteDefaults,paletteKeys,paletteTokens,themeColors,themeDefaults,selectedTheme} from './interface-palette';
import {collectionLayout} from './PagedCollection';

describe('Crimson theme',()=>{
  it('uses the five reference colors for the default controls',()=>{
    const tokens=paletteTokens(paletteDefaults);
    expect([tokens['--brand-accent'],tokens['--brand-bg'],tokens['--brand-text'],tokens['--brand-surface'],tokens['--brand-hover']])
      .toEqual(['#b5122a','#111111','#f5f0e6','#343434','#800020']);
    expect(tokens['--brand-on-accent']).toEqual('#f5f0e6');
  });
  it('derives vivid action hover colors per active theme and selects the strongest readable ink',()=>{
    const crimson=paletteTokens(paletteDefaults);
    expect(crimson['--brand-button-hover']).toBe('#e12642');
    expect(crimson['--brand-on-button-hover']).toBe('#ffffff');
    for(const theme of ['crimson','cinema','oled'] as const){
      const base=themeDefaults[theme];
      for(const palette of [base,...['#000000','#082016','#141414','#fefefe','#ffff80','#3a2e8c','#0da472'].map(accent=>({...base,accent})),{...base,hover:'#15408d'},{...base,hover:'#eefaff'}]){
        const t=paletteTokens(palette,theme),fill=t['--brand-button-hover'],fg=t['--brand-on-button-hover'];
        expect(t['--brand-accent']).toBe(palette.accent);
        expect(t['--brand-hover']).toBe(palette.hover);
        expect(fill.toLowerCase()).not.toBe(palette.accent.toLowerCase());
        expect(contrast(fill,fg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fill,fg)).toBeGreaterThanOrEqual(contrast(fill,fg==='#ffffff'?'#000000':'#ffffff'));
        expect(contrast(fill,'#141414')).toBeGreaterThanOrEqual(2.5);
      }
    }
    const cinema=paletteTokens(themeDefaults.cinema,'cinema');
    const oled=paletteTokens(themeDefaults.oled,'oled');
    expect(cinema['--brand-button-hover']).not.toBe(crimson['--brand-button-hover']);
    expect(oled['--brand-button-hover']).not.toBe(cinema['--brand-button-hover']);
    expect(paletteTokens({...paletteDefaults,accent:'#fffafa'})['--brand-on-button-hover']).toBe('#000000');
    expect(paletteTokens({...paletteDefaults,accent:'#060018'})['--brand-on-button-hover']).toBe('#ffffff');
  });
  it('only accepts complete profile palettes with valid hex colors',()=>{
    expect(validSetting('interfaceTheme','crimson')).toBe(true);
    expect(validSetting('interfaceTheme','classic')).toBe(true);
    expect(validSetting('interfaceTheme','blue')).toBe(false);
    expect(validSetting('interfacePalette',paletteDefaults)).toBe(true);
    for(const invalid of [null,{},[],{...paletteDefaults,extra:'#111111'},...paletteKeys.map(key=>({...paletteDefaults,[key]:'red'}))])
      expect(validSetting('interfacePalette',invalid)).toBe(false);
  });
  it('keeps Cinema, OLED and Crimson independent and imports previous custom selections',()=>{
    const settings={...defaultSettings,interfaceTheme:'classic' as const,appearance:'oled' as const,customColors:{selection:'#ab9900',surface:'#112211'},cinemaPalette:themeDefaults.cinema};
    expect(selectedTheme(settings)).toBe('oled');
    expect(themeColors(settings)).toMatchObject({accent:'#ab9900',surface:'#112211',background:'#000000'});
    expect(themeColors(settings,'cinema')).toEqual(themeDefaults.cinema);
    expect(themeColors(settings,'crimson')).toEqual(paletteDefaults);
    expect(validSetting('cinemaPalette',themeDefaults.cinema)).toBe(true);
    expect(validSetting('oledPalette',{...themeDefaults.oled,hover:'invalid'})).toBe(false);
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
  it('uses the entire compact poster row when captions are inside artwork',()=>{
    for(const [w,h] of [[288,154],[356,385],[720,422],[1085,470],[1600,790]]){
      const {columns,rows,gap,artHeight}=collectionLayout(w,h,'small',false,false);
      expect(columns).toBeGreaterThan(0);
      expect(rows*artHeight+(rows-1)*gap).toBeLessThanOrEqual(h);
    }
    const without=collectionLayout(1085,470,'small',false,false);
    const withCaption=collectionLayout(1085,470,'small',false,true);
    expect(without.artHeight*without.rows+without.gap*(without.rows-1)).toBeGreaterThan(withCaption.artHeight*withCaption.rows+withCaption.gap*(withCaption.rows-1));
  });
  it('uses more of a large library on the small poster setting',()=>{
    const capacity=(size:'large'|'small')=>{const {columns,rows}=collectionLayout(1085,470,size);return columns*rows;};
    expect(capacity('small')).toBeGreaterThan(capacity('large'));
  });
});