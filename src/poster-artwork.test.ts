import {describe,it,expect,vi} from 'vitest';
import {knownImage,posterSources,probeImage} from './poster-artwork';

describe('poster recovery',()=>{
  it('ignores a late result after timeout without replacing an in-flight retry',async()=>{
    const images:{onload?:()=>void;onerror?:()=>void}[]=[];
    vi.useFakeTimers();
    vi.stubGlobal('Image',class {
      onload?:()=>void;
      onerror?:()=>void;
      constructor(){images.push(this);}
    });
    try{
      const url='https://art.test/slow-cover.jpg';
      const original=probeImage(url);
      await vi.advanceTimersByTimeAsync(15001);
      expect(await original).toBe(false);
      const retry=probeImage(url);
      images[0].onerror?.();
      expect(knownImage([url]).settled).toBe(false);
      expect(probeImage(url)).toBe(retry);
      images[1].onload?.();
      expect(await retry).toBe(true);
    }finally{vi.unstubAllGlobals();vi.useRealTimers();}
  });
  const backup='https://images.metahub.space/poster/medium/tt31314751/img';
  it('offers a backup for missing covers, including old library entries',()=>{
    expect(posterSources({id:'tt31314751'})).toEqual([backup]);
  });
  it('keeps provider artwork first and offers an independent backup',()=>{
    expect(posterSources({id:'tt31314751',poster:'https://static.tvmaze.com/cover.jpg'})).toEqual(['https://static.tvmaze.com/cover.jpg',backup]);
  });
  it('does not retry the same failed URL or guess IMDb IDs for other providers',()=>{
    expect(posterSources({id:'tt31314751',poster:backup})).toEqual([backup]);
    expect(posterSources({id:'kitsu:123'})).toEqual([]);
    expect(posterSources({id:'tt1/other'})).toEqual([]);
  });
  it('discards unsafe provider URLs while retaining a usable backup',()=>{
    expect(posterSources({id:'tt31314751',poster:'javascript:alert(1)'})).toEqual([backup]);
  });
});
