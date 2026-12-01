import {describe,expect,it} from 'vitest';
import {
  MOVIE_SERIES_ACHIEVEMENTS,
  achievementMovieMetas,
  achievementsSummary,
  newlyUnlockedAchievements,
  orderedSeriesMovies,
} from './achievement-series';
import {progressKey,type PlaybackProgress,type ProgressMap} from './playback-progress';

const watched=(id:string,updatedAt=1000):[string,PlaybackProgress]=>[
  progressKey('movie',id),
  {position:1,duration:1,updatedAt,completed:true,manual:true,titleKey:progressKey('movie',id),videoId:id},
];

describe('movie series achievements',()=>{
  it('includes Avengers, Harry Potter, Star Wars, and Lord of the Rings in order with unique IMDb IDs',()=>{
    expect(MOVIE_SERIES_ACHIEVEMENTS.map(s=>s.id)).toEqual(['avengers','harry-potter','star-wars','lotr']);
    expect(MOVIE_SERIES_ACHIEVEMENTS.map(s=>s.movies.length)).toEqual([4,8,9,3]);
    expect(achievementMovieMetas).toHaveLength(24);
    const ids=achievementMovieMetas.map(m=>m.id);
    expect(new Set(ids).size).toBe(24);
    for(const id of ids)expect(id).toMatch(/^tt\d+$/);

    const avengers=MOVIE_SERIES_ACHIEVEMENTS[0];
    expect(avengers.movies.map(m=>m.shortTitle)).toEqual(['The Avengers','Age of Ultron','Infinity War','Endgame']);
    const lotr=MOVIE_SERIES_ACHIEVEMENTS[3];
    expect(lotr.movies.map(m=>m.year)).toEqual([2001,2002,2003]);
  });

  it('switches Star Wars between chronological story order (I–IX) and theatrical release order',()=>{
    const starWars=MOVIE_SERIES_ACHIEVEMENTS.find(s=>s.id==='star-wars')!;
    const story=orderedSeriesMovies(starWars,'story');
    const release=orderedSeriesMovies(starWars,'release');
    expect(story.map(m=>m.id).slice(0,4)).toEqual(['tt0120915','tt0121765','tt0121766','tt0076759']);
    expect(release.map(m=>m.id).slice(0,4)).toEqual(['tt0076759','tt0080684','tt0086190','tt0120915']);
  });

  it('tracks locked, in-progress, unlocked states and points isNext at the first unwatched film in order',()=>{
    const history:ProgressMap=Object.fromEntries([
      // LOTR: all 3 watched -> unlocked
      watched('tt0120737',100),
      watched('tt0167261',200),
      watched('tt0167260',500),
      // Avengers: watched #1 and #3 (skipped #2) -> #2 isNext!
      watched('tt0848228',300),
      watched('tt4154756',600),
      // Age of Ultron partially watched (50%)
      [progressKey('movie','tt2395427'),{position:3600,duration:7200,updatedAt:650,completed:false,titleKey:progressKey('movie','tt2395427'),videoId:'tt2395427'}],
    ]);

    const summary=achievementsSummary(history);
    expect(summary.unlockedCount).toBe(1);
    expect(summary.inProgressCount).toBe(1);
    expect(summary.lockedCount).toBe(2);
    expect(summary.watchedFilms).toBe(5);
    expect(summary.totalFilms).toBe(24);
    expect(summary.lastWatched?.movie.movie.id).toBe('tt4154756');

    const lotr=summary.items.find(i=>i.series.id==='lotr')!;
    expect(lotr.unlocked).toBe(true);
    expect(lotr.status).toBe('unlocked');
    expect(lotr.unlockedAt).toBe(500);
    expect(lotr.nextMovie).toBeUndefined();

    const avengers=summary.items.find(i=>i.series.id==='avengers')!;
    expect(avengers.status).toBe('in-progress');
    expect(avengers.watchedCount).toBe(2);
    expect(avengers.percent).toBe(50);
    expect(avengers.nextMovie?.movie.id).toBe('tt2395427');
    expect(avengers.nextMovie?.orderNumber).toBe(2);
    expect(avengers.nextMovie?.inProgressPercent).toBe(50);
  });

  it('detects newly unlocked achievements on final film or batch catch-up',()=>{
    const history:ProgressMap=Object.fromEntries([
      watched('tt0848228'),
      watched('tt2395427'),
      watched('tt4154756'),
      // LOTR already unlocked
      watched('tt0120737'),
      watched('tt0167261'),
      watched('tt0167260'),
    ]);

    expect(newlyUnlockedAchievements(history,['tt4154796']).map(s=>s.id)).toEqual(['avengers']);
    // Already unlocked LOTR does not fire again
    expect(newlyUnlockedAchievements(history,['tt0167260'])).toEqual([]);
    // Incomplete batch does not unlock Harry Potter
    expect(newlyUnlockedAchievements(history,['tt0241527','tt0295297'])).toEqual([]);
    // Full catch-up of all 8 Harry Potter films unlocks Harry Potter
    const allHp=MOVIE_SERIES_ACHIEVEMENTS.find(s=>s.id==='harry-potter')!.movies.map(m=>m.id);
    expect(newlyUnlockedAchievements(history,allHp).map(s=>s.id)).toEqual(['harry-potter']);
  });
});
