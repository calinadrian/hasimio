import {describe,expect,it} from 'vitest';
import {animeMeta,kitsuMetadata} from '../shared/kitsu.mjs';
import {englishMeta,matchesTitle} from './english-meta';

describe('English titles',()=>{
  it('keeps original names searchable and respects official translations',()=>{
    const item=englishMeta({id:'tt1',type:'series',name:'La casa de papel'});
    expect(item.name).toBe('Money Heist');
    expect(matchesTitle(item,'casa de papel')).toBe(true);
    expect(matchesTitle(item,'heist')).toBe(true);
    const localized={...item,name:'Original',translations:[{locale:'en-GB',title:'English release'}]};
    expect(englishMeta(localized).name).toBe('English release');
    expect(englishMeta(item)).toBe(item);
  });
  it('uses the English base for a saved anime series and preserves identifiers',()=>{
    const item=englishMeta({id:'kitsu:1',name:'Shingeki no Kyojin Season 2',type:'series',seriesName:'Shingeki no Kyojin',seriesKeys:['shingekinokyojin']});
    expect(item).toMatchObject({id:'kitsu:1',name:'Attack on Titan Season 2',seriesName:'Attack on Titan',seriesKeys:['shingekinokyojin','attackontitan']});
  });
  it('accepts regional English titles and keeps romanization separate',()=>{
    const item=animeMeta({type:'anime',id:'34',attributes:{canonicalTitle:'Original',titles:{en_jp:'Romaji','en-US':'US release',en:'  '}}});
    expect(item).toMatchObject({name:'US release',originalName:'Original'});
    expect(item.aliases).toContain('Romaji');
    const original={id:'tt2',type:'series',name:'Original',aliases:['Unlabelled']};
    expect(englishMeta(original)).toBe(original);
  });
  it('uses localized episode titles when provided',async()=>{
    const replies=[{data:{type:'anime',id:'3',attributes:{canonicalTitle:'Dungeon Meshi',subtype:'TV'}}},
      {data:[{type:'episodes',attributes:{number:1,canonicalTitle:'冒険',titles:{en_us:'Adventure'}}}]}];
    const result=await kitsuMetadata('kitsu:3',undefined,async()=>Response.json(replies.shift()));
    expect(result.name).toBe('Delicious in Dungeon');
    expect(result.videos?.[0]).toMatchObject({id:'kitsu:3:1',title:'Adventure'});
  });
});
