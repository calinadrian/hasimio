import {describe,expect,it} from 'vitest';
import {MOVIE_SERIES_ACHIEVEMENTS} from './achievement-series';
import {collectionSeekCrest,seekCrestOffset,seekCrestPercent} from './collection-seek';

describe('collection seek thumb',()=>{
  it('uses exact curated membership and prioritizes specific collections over a broad universe',()=>{
    expect(collectionSeekCrest('movie:tt0120903')).toBe('xmen');
    expect(collectionSeekCrest('movie:tt6263850')).toBe('deadpool');
    expect(collectionSeekCrest('movie:tt2250912')).toBe('spider');
    expect(collectionSeekCrest('movie:tt2911666')).toBeUndefined();
    expect(collectionSeekCrest('movie:tt0120737')).toBe('lotr');
    expect(collectionSeekCrest('movie:tt0903624')).toBe('lotr');
    expect(collectionSeekCrest('series:tt7631058','tt7631058:1:2')).toBe('lotr');
    expect(collectionSeekCrest('movie:tt0241527')).toBe('harry-potter');
    expect(collectionSeekCrest('movie:tt3183660')).toBe('harry-potter');
    expect(collectionSeekCrest('series:tt13918446','tt13918446:1:2')).toBe('harry-potter');
    expect(collectionSeekCrest(undefined,'tt13918446:1:2')).toBe('harry-potter');
    expect(collectionSeekCrest('series:tt43337681','tt43337681:1:2')).toBe('star-wars');
    expect(collectionSeekCrest('series:tt30460310','tt30460310:1:2')).toBe('spider');
    expect(collectionSeekCrest('movie:tt0076759')).toBe('star-wars');
    expect(collectionSeekCrest('series:tt8111088','tt8111088:1:2')).toBe('star-wars');
    expect(collectionSeekCrest('movie:tt0371746')).toBe('iron-man');
    expect(collectionSeekCrest(undefined,'tt16026746:1:2')).toBe('xmen');
    expect(collectionSeekCrest('movie:tt0000000','tt0000000')).toBeUndefined();
    expect(collectionSeekCrest('series:tt2911666')).toBeUndefined();
    expect(collectionSeekCrest('movie:X-Men')).toBeUndefined();
    const batmanKeys=['movie:tt0372784','movie:tt0468569','movie:tt1345836','movie:tt1877830','series:tt15435876'];
    for(const key of batmanKeys)expect(collectionSeekCrest(key)).toBe('bat');
    expect(collectionSeekCrest(undefined,'tt15435876:1:2')).toBe('bat');
    // Superman, Supergirl, Peacemaker, Creature Commandos, Lanterns and
    // newly added Clayface must not inherit Batman's artwork from DC.
    for(const key of ['movie:tt5950044','movie:tt8814476','series:tt13146488','series:tt26545355','series:tt26545992','movie:tt34890576'])expect(collectionSeekCrest(key)).toBeUndefined();
    const marvelKeys={
      'fantastic-four':['movie:tt10676052'],
      'captain-america':['movie:tt0458339','movie:tt1843866','movie:tt3498820','movie:tt14513804'],
      'iron-man':['movie:tt0371746','movie:tt1228705','movie:tt1300854'],
      punisher:['series:tt5675620'],
      avengers:['movie:tt0848228','movie:tt2395427','movie:tt4154756','movie:tt4154796','movie:tt21357150'],
      deadpool:['movie:tt1431045','movie:tt5463162','movie:tt6263850'],
      shield:['series:tt2364582'],
    };
    for(const [crest,keys] of Object.entries(marvelKeys))for(const key of keys)expect(collectionSeekCrest(key)).toBe(crest);
    expect(collectionSeekCrest(undefined,'tt5675620:1:2')).toBe('punisher');
    expect(collectionSeekCrest(undefined,'tt2364582:2:3')).toBe('shield');
    // Rejected artwork and all other unrelated MCU titles retain native dots.
    for(const key of ['movie:tt1825683','movie:tt9114286','series:tt3322312','series:tt18923754','movie:tt0800369','series:tt9140554','series:tt13968252','series:tt13623126'])expect(collectionSeekCrest(key)).toBeUndefined();
    expect(collectionSeekCrest('series:tt3322312','tt3322312:1:2')).toBeUndefined();
    expect(collectionSeekCrest('movie:Iron Man')).toBeUndefined();
    const selected=new Set(['xmen','spider','star-wars','lotr','harry-potter']);
    const approvedKeys=new Set(MOVIE_SERIES_ACHIEVEMENTS.filter(c=>selected.has(c.crest)).flatMap(c=>c.items.map(entry=>entry.type+':'+entry.id)));
    for(const key of batmanKeys)approvedKeys.add(key);
    for(const key of Object.values(marvelKeys).flat())approvedKeys.add(key);
    for(const collection of MOVIE_SERIES_ACHIEVEMENTS)for(const entry of collection.items){
      const key=entry.type+':'+entry.id;
      expect(Boolean(collectionSeekCrest(key))).toBe(approvedKeys.has(key));
    }
  });
  it('tracks native slider rounding instead of raw video-frame time',()=>{
    expect(seekCrestPercent(.028,30,.1)).toBe(0);
    expect(seekCrestPercent(14.98,30,.1)).toBe(50);
    expect(seekCrestPercent(14.8,30,10)).toBeCloseTo(100/3);
  });
  it('keeps the decorative marker centred on unchanged native range travel',()=>{
    for(const size of [13,14]){
      expect(seekCrestOffset(0,size)).toBe(size/2);
      expect(seekCrestOffset(50,size)).toBe(0);
      expect(seekCrestOffset(100,size)).toBe(-size/2);
      expect(seekCrestOffset(-1,size)).toBe(size/2);
      expect(seekCrestOffset(101,size)).toBe(-size/2);
    }
  });
});