import {describe,expect,it} from 'vitest';
import {cardMenuPosition,finishedTag,posterActionStatus,peekLine,shortEpisode,timeLeft} from './Poster';

describe('poster card info line',()=>{
  it('says how long is left in words',()=>{
    expect(timeLeft(51*60+11)).toBe('51m left');
    expect(timeLeft(99*60+26)).toBe('1h 39m left');
    expect(timeLeft(120*60)).toBe('2h left');
    expect(timeLeft(20)).toBe('Almost done');
  });
  it('keeps the episode short enough for one line',()=>{
    expect(shortEpisode('S1 · E2/10')).toBe('S1 E2');
    expect(shortEpisode('S1 · E3')).toBe('S1 E3');
    expect(shortEpisode('Specials · E3/4')).toBe('Special E3');
    expect(shortEpisode(undefined)).toBeUndefined();
  });
  it('tags finished titles briefly',()=>{
    expect(finishedTag('Watched')).toBe('Watched');
    expect(finishedTag('Caught up')).toBe('Caught up');
    expect(finishedTag('Watched through S1 · E3/8')).toBe('Watched');
    expect(finishedTag('3/8 episodes watched')).toBe('3/8 watched');
  });
});

describe('poster peek',()=>{
  it('shows a one-decimal rating and at most two genres, and nothing it does not know',()=>{
    expect(peekLine({imdbRating:'8',genres:['Action','Adventure','Sci-Fi']})).toEqual({rating:'8.0',genres:['Action','Adventure']});
    expect(peekLine({imdbRating:'n/a'})).toEqual({rating:undefined,genres:[]});
    expect(peekLine({imdbRating:'0',genres:[]})).toEqual({rating:undefined,genres:[]});
  });
});

describe('card dropdown menu positioning',()=>{
  it('aligns to the trigger right edge below the button when room allows',()=>{
    expect(cardMenuPosition({top:100,bottom:132,right:500},{width:1280,height:800},208,96)).toEqual({top:138,left:292});
  });
  it('clamps inside the left edge for narrow cards near the screen edge',()=>{
    expect(cardMenuPosition({top:100,bottom:132,right:140},{width:1280,height:800},208,96)).toEqual({top:138,left:10});
  });
  it('flips above the trigger when near the bottom of the viewport',()=>{
    expect(cardMenuPosition({top:720,bottom:752,right:500},{width:1280,height:800},208,96)).toEqual({top:618,left:292});
  });
});


describe('poster status action',()=>{
  it('distinguishes Watch later from watched, with both independent states available',()=>{
    expect(posterActionStatus(true,false,true,true,true)).toBe('watch-later');
    expect(posterActionStatus(false,true,true,true,true)).toBe('watched');
    expect(posterActionStatus(true,true,true,true,true)).toBe('watch-later');
    expect(posterActionStatus(true,true,false,true,true)).toBe('watched');
    expect(posterActionStatus(false,false,true,true,true)).toBeUndefined();
    expect(posterActionStatus(true,true,true,false,true)).toBe('watched');
    expect(posterActionStatus(true,true,true,false,false)).toBeUndefined();
  });
});
