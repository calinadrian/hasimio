import {describe,expect,it} from 'vitest';
import {
  MOVIE_SERIES_ACHIEVEMENTS,
  achievementTitleMetas,
  achievementsSummary,
  nextAchievement,
  newlyUnlockedAchievements,
  orderedSeriesEntries,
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

describe('universe, saga, milestone, and grand achievements',()=>{
  it('defines all 56 universes and film sagas with valid IMDb IDs, unique per-universe entries, and valid milestone references',()=>{
    expect(MOVIE_SERIES_ACHIEVEMENTS).toHaveLength(56);
    expect(MOVIE_SERIES_ACHIEVEMENTS.filter(s=>s.category==='universe')).toHaveLength(20);
    expect(MOVIE_SERIES_ACHIEVEMENTS.filter(s=>s.category==='saga')).toHaveLength(36);

    const universeIds=new Set<string>();
    const allSubIds=new Set<string>();

    for(const universe of MOVIE_SERIES_ACHIEVEMENTS){
      expect(universeIds.has(universe.id)).toBe(false);
      universeIds.add(universe.id);

      const entryIds=new Set<string>();
      for(const item of universe.items){
        expect(item.id).toMatch(/^tt\d+$/);
        expect(entryIds.has(item.id)).toBe(false);
        entryIds.add(item.id);
      }

      for(const sub of universe.subAchievements){
        expect(allSubIds.has(sub.id)).toBe(false);
        allSubIds.add(sub.id);
        expect(sub.itemIds.length).toBeGreaterThanOrEqual(1);
        for(const id of sub.itemIds)expect(entryIds.has(id)).toBe(true);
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

  it('deduplicates crossover titles in global totals while awarding milestone credit in both universes',()=>{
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
    expect(summary.unlockedMilestones).toBe(2); // mcu-spiderman + sm-mcu

    const mcu=summary.items.find(i=>i.series.id==='avengers')!;
    const spiderMulti=summary.items.find(i=>i.series.id==='spider-verse')!;
    expect(mcu.subAchievements.find(s=>s.definition.id==='mcu-spiderman')!.unlocked).toBe(true);
    expect(spiderMulti.subAchievements.find(s=>s.definition.id==='sm-mcu')!.unlocked).toBe(true);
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
      {id:'lotr-ages',isGrand:false},
    ]);
  });
});
