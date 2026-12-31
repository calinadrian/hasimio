import {describe,expect,it} from 'vitest';
import {seriesCardWatchPlan} from './episode-watch';
import type {Meta,Video} from './media';

const now=Date.parse('2026-03-15T12:00:00Z');
const episode=(id:string,season:number,number:number,released?:string):Video=>({id,season,episode:number,released});
const show=(videos?:Video[],metadataPartial=false):Meta=>({id:'tt1234',name:'Fixture',type:'series',videos,metadataPartial});
describe('poster quick action: mark a series watched',()=>{
  it('does not make a future-only regular series or special watched',()=>{
    expect(seriesCardWatchPlan(show([episode('future1',1,1,'2099-01-01'),episode('future2',1,2,'2099-02-01')]),now)).toEqual({kind:'unreleased'});
    expect(seriesCardWatchPlan(show([episode('special',0,1,'2099-01-01')]),now)).toEqual({kind:'unreleased'});
    expect(seriesCardWatchPlan(show([episode('future1',1,1,'2099-01-01')],true),now)).toEqual({kind:'unreleased'});
  });
  it('uses the released regular episodes, not future episodes or separate specials',()=>{
    const available=episode('released',1,1,'2026-01-01'),future=episode('future',1,2,'2099-01-01'),special=episode('special',0,1,'2026-01-01');
    expect(seriesCardWatchPlan(show([future,special,available]),now)).toEqual({kind:'episodes',episodes:[available]});
    expect(seriesCardWatchPlan(show([special]),now)).toEqual({kind:'episodes',episodes:[special]});
  });
  it('preserves date-less sources, partial metadata and the no-episode title fallback',()=>{
    const noDate=episode('undated',1,1),available=episode('released',1,2,'2026-01-01');
    expect(seriesCardWatchPlan(show([available,noDate]),now)).toEqual({kind:'episodes',episodes:[noDate,available]});
    expect(seriesCardWatchPlan(show(undefined),now)).toEqual({kind:'title'});
    expect(seriesCardWatchPlan(show([]),now)).toEqual({kind:'title'});
  });
});
