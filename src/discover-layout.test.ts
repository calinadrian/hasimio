import {describe,expect,it} from 'vitest';
import {discoverLayout,genreAffinity,withoutRepeats,type DiscoverRow} from './discover-layout';
import type {Meta} from './media';

const meta = (id:string,genres?:string[]):Meta => ({id,type:'movie',name:id,genres});
const row = (key:string,ids:string[] = ['x']):DiscoverRow => ({key,title:key,items:ids.map(id => meta(id))});
const t = (type:string,id:string) => row(`org.hasimio.titles:${type}:${id}`);

describe('Discover layout',() => {
  it('puts personal rows first, then movies, then series, then anime',() => {
    const rows = [t('movie','popular'),t('series','popular'),t('series','new'),t('movie','action'),t('movie','comedy'),t('series','crime'),t('movie','gems'),t('series','top-rated'),
      row('org.hasimio.kitsu:anime:kitsu-anime-trending'),row('org.hasimio.kitsu:anime:kitsu-anime-airing'),row('because:movie:tt1'),row('because:series:tt2'),row('top-10'),row('watch-later'),row('continue'),row('other.addon:movie:top')];
    expect(discoverLayout(rows).map(r => r.key)).toEqual([
      'continue','watch-later',
      'top-10','because:movie:tt1','org.hasimio.titles:movie:popular','org.hasimio.titles:movie:action','org.hasimio.titles:movie:comedy','org.hasimio.titles:movie:gems',
      'because:series:tt2','org.hasimio.titles:series:popular','org.hasimio.titles:series:new','org.hasimio.titles:series:crime',
      'org.hasimio.kitsu:anime:kitsu-anime-trending','org.hasimio.kitsu:anime:kitsu-anime-airing',
      'org.hasimio.titles:series:top-rated','other.addon:movie:top',
    ]);
    expect(discoverLayout(rows).map(r => r.section)).toEqual([undefined,undefined,'movie','movie','movie','movie','movie','movie','series','series','series','series','anime','anime','more','more']);
  });
  it('shows only the favourite category rows of each section on the home',() => {
    const rows = ['action','comedy','thriller','scifi','horror','family'].map(id => t('movie',id));
    const affinity = genreAffinity([meta('a',['Horror'])]);
    expect(discoverLayout(rows,affinity,3).map(r => r.key)).toEqual(['horror','action','comedy'].map(id => `org.hasimio.titles:movie:${id}`));
  });
  it('leads the category rows with the genres watched most',() => {
    const rows = [t('movie','action'),t('series','crime'),t('movie','horror')];
    const affinity = genreAffinity([meta('a',['Horror']),meta('b',['Horror','Drama'])]);
    expect(discoverLayout(rows,affinity).map(r => r.key)).toEqual(['org.hasimio.titles:movie:horror','org.hasimio.titles:movie:action','org.hasimio.titles:series:crime']);
    // Within its section only: a favourite series genre never jumps ahead of the movies.
    expect(discoverLayout([t('movie','action'),t('series','crime')],genreAffinity([meta('c',['Crime'])])).map(r => r.key)).toEqual(['org.hasimio.titles:movie:action','org.hasimio.titles:series:crime']);
  });
  it('keeps every row, including ones it does not know, when no Hasimio rows are present',() => {
    const rows = [row('a'),row('b'),{title:'Starter picks',items:[meta('s')]}];
    expect(discoverLayout(rows)).toEqual(rows.map(r => ({...r,section:'more'})));
  });
});

describe('Repeated titles',() => {
  it('shows a title once, in the first row that has it near the start',() => {
    const rows = [row('continue',['a']),row('one',['a','b','c']),row('two',['b','d']),row('ranked',['b','e'])];
    const result = withoutRepeats(rows,{keep:r => r.key === 'ranked' || r.key === 'continue',window:2});
    expect(result.map(r => r.items.map(m => m.id))).toEqual([['a'],['b','c'],['d'],['b','e']]);
  });
  it('lets titles far down a row appear again near the start of a later one',() => {
    const result = withoutRepeats([row('one',['a','b','c']),row('two',['c','d'])],{window:2});
    expect(result[1].items.map(m => m.id)).toEqual(['c','d']);
  });
  it('lets ignored rows like Watch later coexist without removing cards from shelves below',() => {
    const result = withoutRepeats([row('watch-later',['a']),row('one',['a','b'])],{ignore:r => r.key === 'watch-later'});
    expect(result.map(r => r.items.map(m => m.id))).toEqual([['a'],['a','b']]);
  });
});
