import {describe,expect,it} from 'vitest';
import {
  MOVIE_SERIES_ACHIEVEMENTS,
  achievementTitleMetas,
  achievementsSummary,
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

describe('universe, milestone, and grand achievements',()=>{
  it('defines all 4 complete universes (movies + series) with unique IMDb IDs and 100% milestone coverage',()=>{
    expect(MOVIE_SERIES_ACHIEVEMENTS.map(s=>s.id)).toEqual(['avengers','harry-potter','star-wars','lotr']);
    expect(MOVIE_SERIES_ACHIEVEMENTS.map(s=>s.items.length)).toEqual([62,13,28,8]);
    expect(achievementTitleMetas).toHaveLength(111);

    const ids=achievementTitleMetas.map(m=>m.id);
    expect(new Set(ids).size).toBe(111);
    for(const id of ids)expect(id).toMatch(/^tt\d+$/);

    // Every universe has both movies and series, unique sub-achievement IDs, valid references, and full coverage.
    const allSubIds=new Set<string>();
    for(const universe of MOVIE_SERIES_ACHIEVEMENTS){
      expect(universe.items.some(i=>i.type==='movie')).toBe(true);
      expect(universe.items.some(i=>i.type==='series')).toBe(true);
      const universeIds=new Set(universe.items.map(i=>i.id));
      const covered=new Set<string>();
      for(const sub of universe.subAchievements){
        expect(allSubIds.has(sub.id)).toBe(false);
        allSubIds.add(sub.id);
        expect(sub.itemIds.length).toBeGreaterThanOrEqual(2);
        for(const id of sub.itemIds){
          expect(universeIds.has(id)).toBe(true);
          covered.add(id);
        }
      }
      expect(covered.size).toBe(universeIds.size);
    }
    expect(allSubIds.size).toBe(25);
  });

  it('provides strict 1..N release ordering alongside chronological ordering for every universe',()=>{
    for(const universe of MOVIE_SERIES_ACHIEVEMENTS){
      expect(universe.supportsOrderToggle).toBe(true);
      const orders=universe.items.map(i=>i.releaseOrder).sort((a,b)=>(a??0)-(b??0));
      expect(orders).toEqual(Array.from({length:universe.items.length},(_,i)=>i+1));
    }

    const mcu=MOVIE_SERIES_ACHIEVEMENTS.find(s=>s.id==='avengers')!;
    expect(mcu.items.slice(0,5).map(i=>i.id)).toEqual(['tt13968252','tt0458339','tt3475734','tt4154664','tt0371746']);
    expect(orderedSeriesEntries(mcu,'release').slice(0,5).map(i=>i.id)).toEqual(['tt0371746','tt0800080','tt1228705','tt0800369','tt0458339']);

    const lotr=MOVIE_SERIES_ACHIEVEMENTS.find(s=>s.id==='lotr')!;
    expect(lotr.items.map(i=>i.id)).toEqual([
      'tt7631058', // Rings of Power
      'tt14824600', // War of the Rohirrim
      'tt0903624', // Hobbit 1
      'tt1170358', // Hobbit 2
      'tt2310332', // Hobbit 3
      'tt0120737', // LOTR 1
      'tt0167261', // LOTR 2
      'tt0167260', // LOTR 3
    ]);
    expect(orderedSeriesEntries(lotr,'release').slice(0,3).map(i=>i.id)).toEqual(['tt0120737','tt0167261','tt0167260']);

    const starWars=MOVIE_SERIES_ACHIEVEMENTS.find(s=>s.id==='star-wars')!;
    expect(orderedSeriesEntries(starWars,'release').slice(0,3).map(i=>i.id)).toEqual(['tt0076759','tt0080684','tt0086190']);
  });

  it('unlocks milestone sub-achievements independently before unlocking the universe Grand Achievement',()=>{
    const history:ProgressMap=Object.fromEntries([
      // All 4 MCU Spider-Man films watched -> unlocks Spider-Man milestone only (not Grand MCU)
      watchedMovie('tt2250912',100),
      watchedMovie('tt6320628',200),
      watchedMovie('tt10872600',300),
      watchedMovie('tt22084616',400),
      // All 3 LOTR films + all 3 Hobbit films watched -> 2 of 3 Middle-earth milestones unlocked
      watchedMovie('tt0120737',500),
      watchedMovie('tt0167261',510),
      watchedMovie('tt0167260',520),
      watchedMovie('tt0903624',530),
      watchedMovie('tt1170358',540),
      watchedMovie('tt2310332',550),
      // Rings of Power partially watched (10 of 25 episodes)
      ...Array.from({length:10},(_,i)=>watchedEpisode('tt7631058',1,i+1,600+i)),
    ]);

    const summary=achievementsSummary(history);
    expect(summary.unlockedCount).toBe(0); // No Grand Achievement unlocked yet
    expect(summary.unlockedMilestones).toBe(3); // Spider-Man + LOTR Trilogy + The Hobbit
    expect(summary.totalMilestones).toBe(25);
    expect(summary.totalUnlockedCrests).toBe(3);
    expect(summary.totalCrests).toBe(29);

    const mcu=summary.items.find(i=>i.series.id==='avengers')!;
    expect(mcu.unlocked).toBe(false);
    expect(mcu.unlockedSubCount).toBe(1);
    const spider=mcu.subAchievements.find(s=>s.definition.id==='mcu-spiderman')!;
    expect(spider.unlocked).toBe(true);
    expect(spider.unlockedAt).toBe(400);

    const middleEarth=summary.items.find(i=>i.series.id==='lotr')!;
    expect(middleEarth.unlocked).toBe(false);
    expect(middleEarth.unlockedSubCount).toBe(2);
    const rop=middleEarth.entries.find(e=>e.entry.id==='tt7631058')!;
    expect(rop.watched).toBe(false);
    expect(rop.episodesWatched).toBe(10);
    expect(rop.episodesTotal).toBe(25);
    expect(rop.inProgressPercent).toBe(40);
  });

  it('prioritizes Grand Achievement alongside Milestone unlock when completing the final title of a universe',()=>{
    const history:ProgressMap=Object.fromEntries([
      // 7 of 8 Middle-earth titles watched (missing only War of the Rohirrim)
      watchedMovie('tt0120737'),
      watchedMovie('tt0167261'),
      watchedMovie('tt0167260'),
      watchedMovie('tt0903624'),
      watchedMovie('tt1170358'),
      watchedMovie('tt2310332'),
      [progressKey('series','tt7631058'),{position:1,duration:1,updatedAt:900,completed:true,manual:true,titleKey:progressKey('series','tt7631058'),videoId:'tt7631058'}],
    ]);

    const unlocked=newlyUnlockedAchievements(history,['tt14824600']);
    expect(unlocked.map(u=>({id:u.id,isGrand:u.isGrand}))).toEqual([
      {id:'lotr',isGrand:true},
      {id:'lotr-ages',isGrand:false},
    ]);
  });
});
