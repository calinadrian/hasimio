import {describe,expect,it,vi} from 'vitest';
import type {Meta} from './media';
import {
  MOVIE_SERIES_ACHIEVEMENTS,
  achievementTitleMetas,
  achievementsSummary,
  nextAchievement,
  newlyUnlockedAchievements,
  orderedSeriesEntries,
  loadAchievementPrefs,
  saveAchievementPrefs,
} from './achievement-series';
import {progressKey,type PlaybackProgress,type ProgressMap} from './playback-progress';

const watchedMovie=(id:string,updatedAt=1000):[string,PlaybackProgress]=>[
  progressKey('movie',id),
  {position:1,duration:1,updatedAt,completed:true,manual:true,titleKey:progressKey('movie',id),videoId:id},
];

const watchedEpisode=(seriesId:string,season:number,episode:number,updatedAt=1000):[string,PlaybackProgress]=>[
  progressKey('series',`${seriesId}:${season}:${episode}`),
  {
    position:1,
    duration:1,
    updatedAt,
    completed:true,
    manual:true,
    titleKey:progressKey('series',seriesId),
    videoId:`${seriesId}:${season}:${episode}`,
  },
];

describe('collection achievements',()=>{
  it('defines all 56 universes and film sagas with valid IMDb IDs, and unique per-universe entries',()=>{
    expect(MOVIE_SERIES_ACHIEVEMENTS).toHaveLength(56);
    expect(MOVIE_SERIES_ACHIEVEMENTS.filter(s=>s.category==='universe')).toHaveLength(20);
    expect(MOVIE_SERIES_ACHIEVEMENTS.filter(s=>s.category==='saga')).toHaveLength(36);

    const universeIds=new Set<string>();

    for(const universe of MOVIE_SERIES_ACHIEVEMENTS){
      expect(universeIds.has(universe.id)).toBe(false);
      universeIds.add(universe.id);

      const entryIds=new Set<string>();
      for(const item of universe.items){
        expect(item.id).toMatch(/^tt\d+$/);
        expect(entryIds.has(item.id)).toBe(false);
        entryIds.add(item.id);
      }

    }

    // achievementTitleMetas is deduplicated across crossover universes (e.g. MCU Spider-Man & Spider-Man Multiverse).
    const metaKeys=achievementTitleMetas.map(m=>`${m.type}:${m.id}`);
    expect(new Set(metaKeys).size).toBe(achievementTitleMetas.length);
    expect(achievementTitleMetas.length).toBeGreaterThan(390);
    expect(MOVIE_SERIES_ACHIEVEMENTS.some(s=>s.id==='hunger-games')).toBe(true);
    expect(MOVIE_SERIES_ACHIEVEMENTS.some(s=>s.id==='divergent')).toBe(true);
  });

  it('provides strict 1..N release ordering for every universe with an order toggle',()=>{
    const toggleable=MOVIE_SERIES_ACHIEVEMENTS.filter(u=>u.supportsOrderToggle);
    expect(toggleable.length).toBeGreaterThanOrEqual(24);

    for(const universe of toggleable){
      const orders=universe.items.map(i=>i.releaseOrder).sort((a,b)=>(a??0)-(b??0));
      expect(orders,`${universe.id} releaseOrder`).toEqual(Array.from({length:universe.items.length},(_,i)=>i+1));
    }

    const fast=MOVIE_SERIES_ACHIEVEMENTS.find(s=>s.id==='fast-furious')!;
    expect(fast.items[5].id).toBe('tt0463985'); // Tokyo Drift chronologically after Fast & Furious 6
    expect(orderedSeriesEntries(fast,'release')[2].id).toBe('tt0463985'); // Released 3rd (2006)

    const hunger=MOVIE_SERIES_ACHIEVEMENTS.find(s=>s.id==='hunger-games')!;
    expect(hunger.items[0].id).toBe('tt10545296'); // Ballad of Songbirds & Snakes first chronologically
    expect(orderedSeriesEntries(hunger,'release')[0].id).toBe('tt1392170'); // The Hunger Games (2012) first by release

    const conjuring=MOVIE_SERIES_ACHIEVEMENTS.find(s=>s.id==='conjuring')!;
    expect(conjuring.items[0].id).toBe('tt5814060'); // The Nun (1952) first chronologically
    expect(orderedSeriesEntries(conjuring,'release')[0].id).toBe('tt1457767'); // The Conjuring (2013) first by release
  });

  it('deduplicates crossover titles in global totals while tracking collection progress in both universes',()=>{
    const history:ProgressMap=Object.fromEntries([
      // All 5 MCU Spider-Man titles -> unlocks mcu-spiderman AND sm-mcu simultaneously!
      watchedMovie('tt2250912',100),
      watchedMovie('tt6320628',200),
      watchedMovie('tt10872600',300),
      watchedMovie('tt22084616',400),
      [progressKey('series','tt16027074'),{position:1,duration:1,updatedAt:450,completed:true,manual:true,titleKey:progressKey('series','tt16027074'),videoId:'tt16027074'}],
      // Partial Rings of Power progress
      ...Array.from({length:10},(_,i)=>watchedEpisode('tt7631058',1,i+1,500+i)),
    ]);

    const summary=achievementsSummary(history);
    // Counted ONCE globally despite appearing in both MCU and Spider-Man Multiverse
    expect(summary.watchedEntries).toBe(5);
    expect(summary.totalEntries).toBe(achievementTitleMetas.length);
    expect(summary.unlockedCount).toBe(0);

    const mcu=summary.items.find(i=>i.series.id==='avengers')!;
    const spiderMulti=summary.items.find(i=>i.series.id==='spider-verse')!;
    expect(mcu.watchedCount).toBeGreaterThanOrEqual(3);
    expect(spiderMulti.watchedCount).toBeGreaterThanOrEqual(3);
  });

  it('offers the closest active goal, then retires it when the last film is watched',()=>{
    const history=Object.fromEntries([watchedMovie('tt0068646'),watchedMovie('tt0071562')]);
    const goal=nextAchievement(achievementsSummary(history).items);
    expect(goal).toMatchObject({active:true,remaining:1,next:{entry:{id:'tt0099674'}}});
    const all=achievementsSummary({...history,...Object.fromEntries([watchedMovie('tt0099674')])});
    expect(nextAchievement(all.items.filter(item=>item.series.id==='godfather'))).toBeUndefined();
  });

  it('counts an unfinished title as started, without granting its crest',()=>{
    const history={'movie:tt0068646':{position:125,duration:400,updatedAt:15,completed:false}};
    const item=achievementsSummary(history).items.find(item=>item.series.id==='godfather');
    expect(item).toMatchObject({status:'in-progress',unlocked:false,watchedCount:0});
  });

  it('keeps legacy episodes and never unlocks a series from a partial episode list',()=>{
    const [key,record]=watchedEpisode('tt7631058',1,1);
    delete record.titleKey;
    const history={[key]:record};
    const titles=[{id:'tt7631058',type:'series',name:'The Rings of Power',metadataPartial:true,
      videos:[{id:record.videoId!,episode:1,season:1,released:'2024-01-01'}]}];
    const summary=achievementsSummary(history,titles);
    expect(summary.items.find(i=>i.series.id==='lotr')?.entries.find(e=>e.entry.id==='tt7631058')).toMatchObject({watched:false,episodesWatched:1});
  });

  it('prioritizes Grand Achievement alongside Milestone unlock when completing a universe',()=>{
    const history:ProgressMap=Object.fromEntries([
      watchedMovie('tt0068646'),
      watchedMovie('tt0071562'),
      // 7 of 8 Middle-earth titles watched (missing only War of the Rohirrim)
      watchedMovie('tt0120737'),
      watchedMovie('tt0167261'),
      watchedMovie('tt0167260'),
      watchedMovie('tt0903624'),
      watchedMovie('tt1170358'),
      watchedMovie('tt2310332'),
      [progressKey('series','tt7631058'),{position:1,duration:1,updatedAt:900,completed:true,manual:true,titleKey:progressKey('series','tt7631058'),videoId:'tt7631058'}],
    ]);

    expect(newlyUnlockedAchievements(history,['tt0099674']).map(u=>({id:u.id,isGrand:u.isGrand}))).toEqual([
      {id:'godfather',isGrand:true},
    ]);
    expect(newlyUnlockedAchievements(history,['tt14824600']).map(u=>({id:u.id,isGrand:u.isGrand}))).toEqual([
      {id:'lotr',isGrand:true},
    ]);
  });
});
// Dec 31, 2026 franchise refresh: added titles are stable IMDb parent/title IDs,
// cross-collection watch history is not migrated or rewritten.
describe('released franchise catalogue refresh',()=>{
  it('places each new title in its intended collection and release/story ordering',()=>{
    const expected:Record<string,string[]>={avengers:['tt16027014','tt21357150'],'harry-potter':['tt13918446'],'star-wars':['tt43337681'],'dc-batman':['tt34890576'],'spider-verse':['tt30460310'],dune:['tt31378509'],'walking-dead':['tt15669534'],yellowstone:['tt36849871','tt34991493'],'hunger-games':['tt32558705']};
    for(const [collectionId,ids] of Object.entries(expected)){
      const collection=MOVIE_SERIES_ACHIEVEMENTS.find(u=>u.id===collectionId)!;
      for(const id of ids){
        expect(collection.items.some(entry=>entry.id===id)).toBe(true);
        expect(achievementTitleMetas.filter(meta=>meta.id===id)).toHaveLength(1);
      }
    }
    const hunger=MOVIE_SERIES_ACHIEVEMENTS.find(u=>u.id==='hunger-games')!;
    expect(hunger.items.slice(0,3).map(e=>e.id)).toEqual(['tt10545296','tt32558705','tt1392170']);
    expect(orderedSeriesEntries(hunger,'release').at(-1)?.id).toBe('tt32558705');
    const dune=MOVIE_SERIES_ACHIEVEMENTS.find(u=>u.id==='dune')!;
    expect(orderedSeriesEntries(dune,'release').map(e=>e.id)).toEqual(['tt1160419','tt15239678','tt10466872','tt31378509']);
    expect(dune.items[0].episodes).toBe(6);
    const star=MOVIE_SERIES_ACHIEVEMENTS.find(u=>u.id==='star-wars')!;
    expect(star.items.find(e=>e.id==='tt13622776')?.episodes).toBe(8);
  });
  it('retains the watched Dune entries and reopens only the new-film completion requirement',()=>{
    const history=Object.fromEntries([watchedMovie('tt1160419'),watchedMovie('tt15239678'),...Array.from({length:6},(_,i)=>watchedEpisode('tt10466872',1,i+1))]);
    const before=JSON.stringify(history);
    const summary=achievementsSummary(history).items.find(u=>u.series.id==='dune')!;
    expect(summary).toMatchObject({watchedCount:3,totalCount:4,unlocked:false,status:'in-progress',nextEntry:{entry:{id:'tt31378509'}}});
    expect(JSON.stringify(history)).toBe(before);
    expect(achievementsSummary({...history,...Object.fromEntries([watchedMovie('tt31378509')])}).items.find(u=>u.series.id==='dune')).toMatchObject({watchedCount:4,totalCount:4,unlocked:true});
    expect(newlyUnlockedAchievements(history,['tt31378509']).some(n=>n.id==='dune'&&n.isGrand)).toBe(true);
  });
  it('counts only the two HBO Harry Potter episodes released at the cutoff, then follows updated episode dates rather than locking to two',()=>{
    vi.useFakeTimers();
    try{
      const history=Object.fromEntries([watchedEpisode('tt13918446',1,1),watchedEpisode('tt13918446',1,2)]);
      const meta={id:'tt13918446',type:'series',name:'Harry Potter',videos:[
        {id:'tt13918446:1:1',season:1,episode:1,released:'2026-12-25'},
        {id:'tt13918446:1:2',season:1,episode:2,released:'2026-12-25'},
        {id:'tt13918446:1:3',season:1,episode:3,released:'2027-01-03'}
      ]};
      const entry=(titles:Meta[]=[])=>achievementsSummary(history,titles).items.find(u=>u.series.id==='harry-potter')!.entries.find(e=>e.entry.id==='tt13918446');
      vi.setSystemTime(new Date('2026-12-31T12:00:00Z'));
      expect(entry()).toMatchObject({watched:true,episodesWatched:2,episodesTotal:2});
      expect(entry([meta])).toMatchObject({watched:true,episodesWatched:2,episodesTotal:2});
      vi.setSystemTime(new Date('2027-01-04T12:00:00Z'));
      expect(entry([meta])).toMatchObject({watched:false,episodesWatched:2,episodesTotal:3});
    }finally{vi.useRealTimers();}
  });
});


describe('achievement layout preference',()=>{
  it('defaults to timelines only when unset or invalid, and preserves explicitly saved Cards and order modes',()=>{
    const store=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>store.get(key)??null,setItem:(key:string,value:string)=>store.set(key,value)});
    try{
      expect(loadAchievementPrefs()).toEqual({layout:'timelines',orderModes:{}});
      saveAchievementPrefs({layout:'compact',orderModes:{'star-wars':'release'}});
      expect(loadAchievementPrefs()).toEqual({layout:'compact',orderModes:{'star-wars':'release'}});
      store.set('hasimio:achievements-prefs:v1',JSON.stringify({orderModes:{'star-wars':'story'}}));
      expect(loadAchievementPrefs()).toEqual({layout:'timelines',orderModes:{'star-wars':'story'}});
      store.set('hasimio:achievements-prefs:v1','{invalid');expect(loadAchievementPrefs()).toEqual({layout:'timelines',orderModes:{}});
    }finally{vi.unstubAllGlobals();}
  });
});
