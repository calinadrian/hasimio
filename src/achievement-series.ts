import {releasedEpisodes,type Meta} from './media';
import {episodeOrder,isFinishedProgress,progressKey,titleProgress,type PlaybackProgress,type ProgressMap} from './playback-progress';
import {profileStorage} from './profile-storage';
import {runtimeSeconds} from './watch-time';

export type AchievementOrderMode='story'|'release';
export type AchievementLayout='timelines'|'compact';
export type AchievementStatus='locked'|'in-progress'|'unlocked';
export type AchievementMediaType='movie'|'series';

export type AchievementCrest=
  |'avengers'|'infinity'|'shield'|'arc'|'hammer'|'spider'|'guardians'|'ant'|'wakanda'|'mystic'|'defenders'|'cosmic'|'heroes'
  |'harry-potter'|'beasts'|'hogwarts-tv'
  |'star-wars'|'rebel'|'clone'|'mandalorian'|'sequel'
  |'lotr'|'hobbit'|'lore';

export type SeriesEntry={
  id:string;
  type:AchievementMediaType;
  title:string;
  shortTitle:string;
  year:number;
  /** Per-movie runtime or average per-episode runtime for a TV series (minutes). */
  runtimeMinutes:number;
  /** Total released episodes for a TV series (used as fallback before episode metadata loads). */
  episodes?:number;
  imdbRating:string;
  genres:string[];
  /** Used when a universe supports both chronological/story order and release order. */
  releaseOrder?:number;
  /** Subtle fallback tint hue (degrees) used only when poster artwork is unavailable. */
  tint:number;
};

export type SubAchievementDefinition={
  id:string;
  crest:AchievementCrest;
  title:string;
  achievementName:string;
  subtitle:string;
  /** Ordered IMDb IDs referencing entries inside the parent universe. */
  itemIds:string[];
};

export type MovieSeriesAchievement={
  id:string;
  crest:AchievementCrest;
  title:string;
  /** Grand Achievement name unlocked once every title in the universe is watched. */
  achievementName:string;
  subtitle:string;
  era:string;
  supportsOrderToggle?:boolean;
  orderLabels?:{story:string;release:string};
  items:SeriesEntry[];
  /** Milestone sub-achievements earned as you watch arcs, trilogies, and character series. */
  subAchievements:SubAchievementDefinition[];
};

export type AchievementEntryProgress={
  entry:SeriesEntry;
  meta:Meta;
  orderNumber:number;
  watched:boolean;
  watchedAt?:number;
  inProgressPercent?:number;
  episodesWatched?:number;
  episodesTotal?:number;
  isNext:boolean;
};

export type SubAchievementProgress={
  definition:SubAchievementDefinition;
  entries:AchievementEntryProgress[];
  watchedCount:number;
  totalCount:number;
  percent:number;
  status:AchievementStatus;
  unlocked:boolean;
  unlockedAt?:number;
  nextEntry?:AchievementEntryProgress;
  watchedSeconds:number;
  totalSeconds:number;
};

export type SeriesAchievementProgress={
  series:MovieSeriesAchievement;
  entries:AchievementEntryProgress[];
  subAchievements:SubAchievementProgress[];
  unlockedSubCount:number;
  totalSubCount:number;
  watchedCount:number;
  totalCount:number;
  percent:number;
  status:AchievementStatus;
  /** True when the Grand Achievement (100% of all universe titles) is unlocked. */
  unlocked:boolean;
  unlockedAt?:number;
  nextEntry?:AchievementEntryProgress;
  watchedSeconds:number;
  totalSeconds:number;
  /** Backdrop lead title: the next unwatched title, or the finale once unlocked. */
  backdropMeta:Meta;
};

export type AchievementsSummary={
  items:SeriesAchievementProgress[];
  /** Grand achievements unlocked (0..4). */
  unlockedCount:number;
  inProgressCount:number;
  lockedCount:number;
  totalSeries:number;
  /** Milestone sub-achievements unlocked across all universes. */
  unlockedMilestones:number;
  totalMilestones:number;
  /** Combined Grand + Milestone crests unlocked. */
  totalUnlockedCrests:number;
  totalCrests:number;
  watchedEntries:number;
  totalEntries:number;
  overallPercent:number;
  watchedSeconds:number;
  totalSeconds:number;
  lastWatched?:{entry:AchievementEntryProgress;series:MovieSeriesAchievement};
};

export type UnlockedAchievementNotice={
  id:string;
  title:string;
  achievementName:string;
  universeId:string;
  universeTitle:string;
  isGrand:boolean;
};

const movie=(
  id:string,
  title:string,
  shortTitle:string,
  year:number,
  runtimeMinutes:number,
  imdbRating:string,
  genres:string[],
  tint:number,
  releaseOrder?:number,
):SeriesEntry=>({id,type:'movie',title,shortTitle,year,runtimeMinutes,imdbRating,genres,tint,releaseOrder});

const tvSeries=(
  id:string,
  title:string,
  shortTitle:string,
  year:number,
  runtimeMinutes:number,
  episodes:number,
  imdbRating:string,
  genres:string[],
  tint:number,
  releaseOrder?:number,
):SeriesEntry=>({id,type:'series',title,shortTitle,year,runtimeMinutes,episodes,imdbRating,genres,tint,releaseOrder});

export const MOVIE_SERIES_ACHIEVEMENTS:MovieSeriesAchievement[]=[
  // ===========================================================================
  // 1. MARVEL CINEMATIC UNIVERSE (62 titles · 13 milestones + Grand Achievement)
  // ===========================================================================
  {
    id:'avengers',
    crest:'avengers',
    title:'Marvel Cinematic Universe',
    achievementName:'The Sacred Timeline',
    subtitle:'Complete every Marvel Studios film and series in chronological order',
    era:'2008 – 2026',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt13968252','Eyes of Wakanda','Eyes of Wakanda',2025,30,4,'6.2',['Action','Adventure','Animation'],265,59),
      movie('tt0458339','Captain America: The First Avenger','Captain America: First Avenger',2011,124,'6.9',['Action','Adventure','Science Fiction'],214,5),
      tvSeries('tt3475734','Agent Carter','Agent Carter',2015,45,18,'7.8',['Action','Adventure','Crime'],352,11),
      movie('tt4154664','Captain Marvel','Captain Marvel',2019,123,'6.7',['Action','Adventure','Science Fiction'],224,28),
      movie('tt0371746','Iron Man','Iron Man',2008,126,'7.9',['Action','Adventure','Science Fiction'],14,1),
      movie('tt1228705','Iron Man 2','Iron Man 2',2010,124,'6.9',['Action','Science Fiction'],8,3),
      movie('tt0800080','The Incredible Hulk','The Incredible Hulk',2008,112,'6.6',['Action','Science Fiction'],132,2),
      movie('tt0800369','Thor','Thor',2011,115,'7.0',['Action','Fantasy'],206,4),
      movie('tt0848228','The Avengers','The Avengers',2012,143,'8.0',['Action','Science Fiction'],212,6),
      movie('tt1981115','Thor: The Dark World','Thor: The Dark World',2013,112,'6.7',['Action','Adventure','Fantasy'],218,8),
      movie('tt1300854','Iron Man 3','Iron Man 3',2013,130,'7.1',['Action','Adventure'],18,7),
      movie('tt1843866','Captain America: The Winter Soldier','Winter Soldier',2014,136,'7.7',['Action','Adventure','Science Fiction'],210,9),
      movie('tt2015381','Guardians of the Galaxy','Guardians of the Galaxy',2014,121,'8.0',['Action','Adventure','Comedy'],292,10),
      movie('tt3896198','Guardians of the Galaxy: Vol. 2','Guardians Vol. 2',2017,136,'7.6',['Action','Adventure','Comedy'],308,20),
      tvSeries('tt13623148','I Am Groot','I Am Groot',2022,4,10,'6.7',['Action','Adventure','Animation'],118,44),
      tvSeries('tt3322312','Daredevil','Daredevil',2015,60,39,'8.6',['Action','Crime','Drama'],356,12),
      tvSeries('tt2357547','Jessica Jones','Jessica Jones',2015,56,39,'7.8',['Action','Crime','Drama'],276,15),
      movie('tt2395427','Avengers: Age of Ultron','Age of Ultron',2015,141,'7.3',['Action','Adventure','Science Fiction'],354,13),
      movie('tt0478970','Ant-Man','Ant-Man',2015,117,'7.2',['Action','Comedy','Science Fiction'],4,14),
      tvSeries('tt3322314','Luke Cage','Luke Cage',2016,60,26,'7.2',['Action','Crime','Drama'],40,17),
      tvSeries('tt3322310','Iron Fist','Iron Fist',2017,60,23,'6.4',['Action','Adventure','Crime'],142,19),
      tvSeries('tt4230076','The Defenders','The Defenders',2017,50,8,'7.2',['Action','Adventure','Crime'],228,22),
      movie('tt3498820','Captain America: Civil War','Civil War',2016,147,'7.8',['Action','Science Fiction'],216,16),
      movie('tt3480822','Black Widow','Black Widow',2021,134,'6.6',['Action','Adventure','Science Fiction'],0,34),
      movie('tt1825683','Black Panther','Black Panther',2018,134,'7.3',['Action','Adventure','Science Fiction'],268,25),
      movie('tt2250912','Spider-Man: Homecoming','Spider-Man: Homecoming',2017,133,'7.4',['Action','Adventure','Science Fiction'],358,21),
      tvSeries('tt5675620','The Punisher','The Punisher',2017,60,26,'8.4',['Action','Crime','Drama'],210,24),
      movie('tt1211837','Doctor Strange','Doctor Strange',2016,115,'7.5',['Action','Adventure','Fantasy'],28,18),
      movie('tt3501632','Thor: Ragnarok','Thor: Ragnarok',2017,130,'7.9',['Action','Adventure','Comedy'],196,23),
      movie('tt5095030','Ant-Man and the Wasp','Ant-Man and the Wasp',2018,118,'7.0',['Action','Adventure','Comedy'],34,27),
      movie('tt4154756','Avengers: Infinity War','Infinity War',2018,149,'8.4',['Action','Adventure','Science Fiction'],282,26),
      movie('tt4154796','Avengers: Endgame','Endgame',2019,181,'8.4',['Action','Adventure','Science Fiction'],254,29),
      tvSeries('tt9140554','Loki','Loki',2021,50,12,'8.2',['Action','Adventure','Fantasy'],148,33),
      tvSeries('tt10168312','What If...?','What If...?',2021,32,26,'7.3',['Action','Adventure','Animation'],248,35),
      tvSeries('tt9140560','WandaVision','WandaVision',2021,40,9,'7.9',['Action','Comedy','Drama'],344,31),
      tvSeries('tt9208876','The Falcon and the Winter Soldier','Falcon & Winter Soldier',2021,50,6,'7.1',['Action','Adventure','Drama'],214,32),
      movie('tt9376612','Shang-Chi and the Legend of the Ten Rings','Shang-Chi',2021,132,'7.3',['Action','Adventure','Fantasy'],18,36),
      movie('tt9032400','Eternals','Eternals',2021,156,'6.2',['Action','Adventure','Fantasy'],38,37),
      movie('tt6320628','Spider-Man: Far from Home','Spider-Man: Far from Home',2019,129,'7.3',['Action','Adventure','Comedy'],354,30),
      movie('tt10872600','Spider-Man: No Way Home','Spider-Man: No Way Home',2021,148,'8.1',['Action','Adventure','Fantasy'],286,39),
      movie('tt9419884','Doctor Strange in the Multiverse of Madness','Multiverse of Madness',2022,126,'6.8',['Action','Adventure','Fantasy'],352,41),
      tvSeries('tt10160804','Hawkeye','Hawkeye',2021,60,6,'7.4',['Action','Adventure','Crime'],278,38),
      tvSeries('tt10234724','Moon Knight','Moon Knight',2022,50,6,'7.3',['Action','Adventure','Fantasy'],214,40),
      movie('tt9114286','Black Panther: Wakanda Forever','Wakanda Forever',2022,161,'6.6',['Action','Adventure','Drama'],210,46),
      tvSeries('tt13623126','Ironheart','Ironheart',2025,50,6,'4.5',['Action','Adventure','Fantasy'],358,57),
      tvSeries('tt13966962','Echo','Echo',2023,45,5,'5.9',['Action','Adventure','Crime'],18,51),
      tvSeries('tt10857160','She-Hulk: Attorney at Law','She-Hulk',2022,35,9,'5.2',['Action','Adventure','Comedy'],136,45),
      tvSeries('tt10857164','Ms. Marvel','Ms. Marvel',2022,50,6,'6.2',['Action','Adventure','Comedy'],224,42),
      movie('tt10648342','Thor: Love and Thunder','Thor: Love and Thunder',2022,118,'6.1',['Action','Adventure','Comedy'],298,43),
      movie('tt10954600','Ant-Man and the Wasp: Quantumania','Quantumania',2023,124,'6.0',['Action','Adventure','Comedy'],284,47),
      movie('tt6791350','Guardians of the Galaxy Vol. 3','Guardians Vol. 3',2023,150,'7.9',['Action','Adventure','Comedy'],272,48),
      tvSeries('tt13157618','Secret Invasion','Secret Invasion',2023,45,6,'5.8',['Action','Adventure','Mystery'],158,49),
      movie('tt10676048','The Marvels','The Marvels',2023,105,'5.4',['Action','Adventure','Science Fiction'],238,50),
      movie('tt6263850','Deadpool & Wolverine','Deadpool & Wolverine',2024,128,'7.5',['Action','Adventure','Comedy'],356,52),
      tvSeries('tt15571732','Agatha All Along','Agatha All Along',2024,40,9,'7.2',['Action','Adventure','Comedy'],280,53),
      tvSeries('tt18923754','Daredevil: Born Again','Daredevil: Born Again',2025,60,18,'8.1',['Action','Crime','Drama'],356,55),
      movie('tt14513804','Captain America: Brave New World','Brave New World',2025,118,'5.6',['Action','Adventure','Science Fiction'],214,54),
      movie('tt20969586','Thunderbolts*','Thunderbolts*',2025,127,'7.1',['Action','Adventure','Crime'],204,56),
      movie('tt10676052','The Fantastic Four: First Steps','Fantastic Four: First Steps',2025,115,'6.8',['Action','Adventure','Science Fiction'],208,58),
      tvSeries('tt21066182','Wonder Man','Wonder Man',2026,30,8,'7.4',['Action','Adventure','Comedy'],354,60),
      movie('tt22084616','Spider-Man: Brand New Day','Spider-Man: Brand New Day',2026,145,'7.9',['Action','Adventure'],358,61),
      tvSeries('tt23112594','VisionQuest','VisionQuest',2026,50,8,'7.8',['Action','Adventure','Science Fiction'],186,62),
    ],
    subAchievements:[
      {
        id:'mcu-avengers',
        crest:'avengers',
        title:'The Avengers',
        achievementName:'Earth’s Mightiest',
        subtitle:'All 4 Avengers crossover films in order',
        itemIds:['tt0848228','tt2395427','tt4154756','tt4154796'],
      },
      {
        id:'mcu-infinity',
        crest:'infinity',
        title:'The Infinity Saga',
        achievementName:'Whatever It Takes',
        subtitle:'All 23 Phase 1–3 theatrical films in chronological order',
        itemIds:[
          'tt0458339','tt4154664','tt0371746','tt1228705','tt0800080','tt0800369','tt0848228',
          'tt1981115','tt1300854','tt1843866','tt2015381','tt3896198','tt2395427','tt0478970',
          'tt3498820','tt1825683','tt2250912','tt1211837','tt3501632','tt5095030','tt4154756',
          'tt4154796','tt6320628',
        ],
      },
      {
        id:'mcu-ironman',
        crest:'arc',
        title:'Iron Man',
        achievementName:'I Am Iron Man',
        subtitle:'The complete Tony Stark trilogy',
        itemIds:['tt0371746','tt1228705','tt1300854'],
      },
      {
        id:'mcu-cap',
        crest:'shield',
        title:'Captain America',
        achievementName:'I Can Do This All Day',
        subtitle:'From 1942 to the new shield bearer',
        itemIds:['tt0458339','tt3475734','tt1843866','tt3498820','tt9208876','tt14513804'],
      },
      {
        id:'mcu-thor',
        crest:'hammer',
        title:'Thor',
        achievementName:'Worthy of Mjölnir',
        subtitle:'All 4 God of Thunder adventures',
        itemIds:['tt0800369','tt1981115','tt3501632','tt10648342'],
      },
      {
        id:'mcu-spiderman',
        crest:'spider',
        title:'Spider-Man',
        achievementName:'Friendly Neighborhood',
        subtitle:'All 4 MCU Peter Parker films',
        itemIds:['tt2250912','tt6320628','tt10872600','tt22084616'],
      },
      {
        id:'mcu-guardians',
        crest:'guardians',
        title:'Guardians of the Galaxy',
        achievementName:'We Are Groot',
        subtitle:'All 3 Guardians films plus I Am Groot',
        itemIds:['tt2015381','tt3896198','tt13623148','tt6791350'],
      },
      {
        id:'mcu-antman',
        crest:'ant',
        title:'Ant-Man & The Wasp',
        achievementName:'Quantum Explorer',
        subtitle:'The Ant-Man trilogy from San Francisco to the Quantum Realm',
        itemIds:['tt0478970','tt5095030','tt10954600'],
      },
      {
        id:'mcu-wakanda',
        crest:'wakanda',
        title:'Black Panther & Wakanda',
        achievementName:'Wakanda Forever',
        subtitle:'Wakanda across history, film, and Ironheart',
        itemIds:['tt13968252','tt1825683','tt9114286','tt13623126'],
      },
      {
        id:'mcu-mystic',
        crest:'mystic',
        title:'Mystic & Chaos Magic',
        achievementName:'Master of the Mystic Arts',
        subtitle:'Doctor Strange, Scarlet Witch, Agatha, and Vision',
        itemIds:['tt1211837','tt9140560','tt9419884','tt15571732','tt23112594'],
      },
      {
        id:'mcu-defenders',
        crest:'defenders',
        title:'The Defenders Saga',
        achievementName:'Hell’s Kitchen & Beyond',
        subtitle:'All street-level Defenders series through Born Again',
        itemIds:['tt3322312','tt2357547','tt3322314','tt3322310','tt4230076','tt5675620','tt18923754'],
      },
      {
        id:'mcu-cosmic',
        crest:'cosmic',
        title:'Multiverse & Cosmic',
        achievementName:'Higher, Further, Faster',
        subtitle:'Loki, What If, Marvels, Deadpool & Wolverine, and Fantastic Four',
        itemIds:['tt4154664','tt9140554','tt10168312','tt9032400','tt10857164','tt13157618','tt10676048','tt6263850','tt10676052'],
      },
      {
        id:'mcu-heroes',
        crest:'heroes',
        title:'Earth’s New Heroes',
        achievementName:'Next Generation',
        subtitle:'Hulk, Black Widow, Shang-Chi, Hawkeye, Moon Knight, and Thunderbolts*',
        itemIds:['tt0800080','tt3480822','tt9376612','tt10160804','tt10234724','tt13966962','tt10857160','tt20969586','tt21066182'],
      },
    ],
  },

  // ===========================================================================
  // 2. WIZARDING WORLD (13 titles · 3 milestones + Grand Achievement)
  // ===========================================================================
  {
    id:'harry-potter',
    crest:'harry-potter',
    title:'Wizarding World',
    achievementName:'Master of Death',
    subtitle:'Fantastic Beasts, all 8 Harry Potter films, and Wizarding World series in order',
    era:'2001 – 2024',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt3183660','Fantastic Beasts and Where to Find Them','Fantastic Beasts',2016,132,'7.2',['Adventure','Family','Fantasy'],204,9),
      movie('tt4123430','Fantastic Beasts: The Crimes of Grindelwald','Crimes of Grindelwald',2018,134,'6.5',['Adventure','Family','Fantasy'],216,10),
      movie('tt4123432','Fantastic Beasts: The Secrets of Dumbledore','Secrets of Dumbledore',2022,142,'6.2',['Adventure','Fantasy'],28,12),
      movie('tt0241527','Harry Potter and the Sorcerer’s Stone','Sorcerer’s Stone',2001,152,'7.7',['Adventure','Fantasy'],12,1),
      movie('tt0295297','Harry Potter and the Chamber of Secrets','Chamber of Secrets',2002,161,'7.5',['Adventure','Fantasy'],156,2),
      movie('tt0304141','Harry Potter and the Prisoner of Azkaban','Prisoner of Azkaban',2004,142,'8.0',['Adventure','Fantasy'],220,3),
      movie('tt0330373','Harry Potter and the Goblet of Fire','Goblet of Fire',2005,157,'7.7',['Adventure','Fantasy'],226,4),
      movie('tt0373889','Harry Potter and the Order of the Phoenix','Order of the Phoenix',2007,138,'7.5',['Adventure','Fantasy'],332,5),
      movie('tt0417741','Harry Potter and the Half-Blood Prince','Half-Blood Prince',2009,153,'7.6',['Adventure','Fantasy'],170,6),
      movie('tt0926084','Harry Potter and the Deathly Hallows: Part 1','Deathly Hallows Pt. 1',2010,146,'7.7',['Adventure','Fantasy'],210,7),
      movie('tt1201607','Harry Potter and the Deathly Hallows: Part 2','Deathly Hallows Pt. 2',2011,130,'8.1',['Adventure','Fantasy'],26,8),
      tvSeries('tt15431326','Harry Potter: Hogwarts Tournament of Houses','Tournament of Houses',2021,45,4,'4.9',['Adventure','Game-Show'],28,11),
      tvSeries('tt32374361','Harry Potter: Wizards of Baking','Wizards of Baking',2024,45,13,'7.3',['Game-Show','Reality-TV'],34,13),
    ],
    subAchievements:[
      {
        id:'hp-core',
        crest:'harry-potter',
        title:'Harry Potter (Years 1–7)',
        achievementName:'Hogwarts Alumnus',
        subtitle:'All 8 original Harry Potter films in order',
        itemIds:['tt0241527','tt0295297','tt0304141','tt0330373','tt0373889','tt0417741','tt0926084','tt1201607'],
      },
      {
        id:'hp-beasts',
        crest:'beasts',
        title:'Fantastic Beasts',
        achievementName:'Magizoologist',
        subtitle:'All 3 prequel films following Newt Scamander and Dumbledore',
        itemIds:['tt3183660','tt4123430','tt4123432'],
      },
      {
        id:'hp-series',
        crest:'hogwarts-tv',
        title:'Wizarding World Series',
        achievementName:'House Cup Champion',
        subtitle:'Hogwarts Tournament of Houses & Wizards of Baking',
        itemIds:['tt15431326','tt32374361'],
      },
    ],
  },

  // ===========================================================================
  // 3. STAR WARS GALAXY (28 titles · 6 milestones + Grand Achievement)
  // ===========================================================================
  {
    id:'star-wars',
    crest:'star-wars',
    title:'Star Wars',
    achievementName:'One With The Force',
    subtitle:'Every canon Star Wars film and series from the High Republic to the Sequels',
    era:'1977 – 2026',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt12262202','The Acolyte','The Acolyte',2024,40,8,'4.3',['Action','Adventure','Fantasy'],28,24),
      tvSeries('tt20723374','Star Wars: Tales of the Jedi','Tales of the Jedi',2022,15,6,'8.1',['Action','Adventure','Animation'],212,21),
      movie('tt0120915','Star Wars: Episode I - The Phantom Menace','I · Phantom Menace',1999,136,'6.5',['Action','Science Fiction'],32,4),
      movie('tt0121765','Star Wars: Episode II - Attack of the Clones','II · Attack of the Clones',2002,142,'6.6',['Action','Science Fiction'],14,5),
      movie('tt1185834','Star Wars: The Clone Wars','The Clone Wars (Film)',2008,98,'6.0',['Action','Adventure','Animation'],30,7),
      tvSeries('tt0458290','Star Wars: The Clone Wars','The Clone Wars',2008,23,133,'8.5',['Action','Adventure','Animation'],214,8),
      movie('tt0121766','Star Wars: Episode III - Revenge of the Sith','III · Revenge of the Sith',2005,140,'7.6',['Action','Science Fiction'],2,6),
      tvSeries('tt32019314','Star Wars: Tales of the Empire','Tales of the Empire',2024,18,6,'7.0',['Action','Adventure','Animation'],356,23),
      tvSeries('tt12708542','Star Wars: The Bad Batch','The Bad Batch',2021,30,47,'7.8',['Action','Adventure','Animation'],352,17),
      tvSeries('tt36414431','Star Wars: Tales of the Underworld','Tales of the Underworld',2025,18,6,'7.1',['Action','Adventure','Animation'],24,26),
      tvSeries('tt36594331','Star Wars: Maul - Shadow Lord','Maul: Shadow Lord',2026,22,10,'8.5',['Action','Adventure','Animation'],358,27),
      movie('tt3778644','Solo: A Star Wars Story','Solo',2018,135,'6.9',['Action','Adventure','Science Fiction'],34,13),
      tvSeries('tt8466564','Obi-Wan Kenobi','Obi-Wan Kenobi',2022,45,6,'7.0',['Action','Adventure','Science Fiction'],24,19),
      tvSeries('tt9253284','Andor','Andor',2022,60,24,'8.6',['Adventure','Drama','Science Fiction'],208,20),
      tvSeries('tt2930604','Star Wars: Rebels','Star Wars: Rebels',2014,22,73,'8.1',['Action','Adventure','Animation'],26,9),
      movie('tt3748528','Rogue One: A Star Wars Story','Rogue One',2016,133,'7.8',['Action','Adventure','Science Fiction'],196,11),
      movie('tt0076759','Star Wars: Episode IV - A New Hope','IV · A New Hope',1977,121,'8.6',['Action','Science Fiction'],30,1),
      movie('tt0080684','Star Wars: Episode V - The Empire Strikes Back','V · Empire Strikes Back',1980,124,'8.7',['Action','Science Fiction'],214,2),
      movie('tt0086190','Star Wars: Episode VI - Return of the Jedi','VI · Return of the Jedi',1983,131,'8.3',['Action','Science Fiction'],148,3),
      tvSeries('tt8111088','The Mandalorian','The Mandalorian',2019,40,24,'8.6',['Action','Adventure','Fantasy'],26,15),
      tvSeries('tt13668894','The Book of Boba Fett','Book of Boba Fett',2021,50,7,'7.1',['Action','Adventure','Science Fiction'],32,18),
      tvSeries('tt13622776','Ahsoka','Ahsoka',2023,50,16,'7.4',['Action','Adventure','Fantasy'],212,22),
      tvSeries('tt20600980','Skeleton Crew','Skeleton Crew',2024,40,8,'7.0',['Action','Adventure','Science Fiction'],218,25),
      movie('tt30825738','Star Wars: The Mandalorian and Grogu','Mandalorian & Grogu',2026,132,'6.7',['Action','Adventure','Family'],30,28),
      tvSeries('tt8336340','Star Wars: Resistance','Star Wars: Resistance',2018,30,38,'5.3',['Action','Adventure','Animation'],20,14),
      movie('tt2488496','Star Wars: Episode VII - The Force Awakens','VII · Force Awakens',2015,138,'7.8',['Action','Science Fiction'],24,10),
      movie('tt2527336','Star Wars: Episode VIII - The Last Jedi','VIII · The Last Jedi',2017,152,'6.9',['Action','Science Fiction'],354,12),
      movie('tt2527338','Star Wars: Episode IX - The Rise of Skywalker','IX · Rise of Skywalker',2019,141,'6.4',['Action','Science Fiction'],228,16),
    ],
    subAchievements:[
      {
        id:'sw-skywalker',
        crest:'star-wars',
        title:'The Skywalker Saga',
        achievementName:'Jedi Master',
        subtitle:'All 9 Skywalker episodes (I–IX)',
        itemIds:['tt0120915','tt0121765','tt0121766','tt0076759','tt0080684','tt0086190','tt2488496','tt2527336','tt2527338'],
      },
      {
        id:'sw-original',
        crest:'rebel',
        title:'The Original Trilogy',
        achievementName:'Hero of the Rebellion',
        subtitle:'Episodes IV, V, and VI',
        itemIds:['tt0076759','tt0080684','tt0086190'],
      },
      {
        id:'sw-clone-wars',
        crest:'clone',
        title:'Fall of the Republic',
        achievementName:'General of the Republic',
        subtitle:'High Republic, Prequels, Clone Wars, Bad Batch, Tales & Maul',
        itemIds:['tt12262202','tt20723374','tt0120915','tt0121765','tt1185834','tt0458290','tt0121766','tt32019314','tt12708542','tt36414431','tt36594331'],
      },
      {
        id:'sw-rebellion',
        crest:'rebel',
        title:'Age of Rebellion',
        achievementName:'Spark of Hope',
        subtitle:'Solo, Obi-Wan Kenobi, Andor, Rebels & Rogue One',
        itemIds:['tt3778644','tt8466564','tt9253284','tt2930604','tt3748528'],
      },
      {
        id:'sw-mandoverse',
        crest:'mandalorian',
        title:'The Mandoverse',
        achievementName:'This Is The Way',
        subtitle:'The Mandalorian, Boba Fett, Ahsoka, Skeleton Crew & Grogu',
        itemIds:['tt8111088','tt13668894','tt13622776','tt20600980','tt30825738'],
      },
      {
        id:'sw-sequels',
        crest:'sequel',
        title:'The New Republic & Sequels',
        achievementName:'Legacy of the Force',
        subtitle:'Resistance and Episodes VII–IX',
        itemIds:['tt8336340','tt2488496','tt2527336','tt2527338'],
      },
    ],
  },

  // ===========================================================================
  // 4. MIDDLE-EARTH (8 titles · 3 milestones + Grand Achievement)
  // ===========================================================================
  {
    id:'lotr',
    crest:'lotr',
    title:'Middle-earth',
    achievementName:'Lord of Middle-earth',
    subtitle:'The Rings of Power, War of the Rohirrim, The Hobbit & The Lord of the Rings',
    era:'2001 – 2024',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt7631058','The Lord of the Rings: The Rings of Power','The Rings of Power',2022,60,25,'6.8',['Action','Adventure','Drama'],38,7),
      movie('tt14824600','The Lord of the Rings: The War of the Rohirrim','War of the Rohirrim',2024,134,'6.3',['Action','Adventure','Animation'],24,8),
      movie('tt0903624','The Hobbit: An Unexpected Journey','An Unexpected Journey',2012,169,'7.8',['Adventure','Fantasy'],142,4),
      movie('tt1170358','The Hobbit: The Desolation of Smaug','Desolation of Smaug',2013,161,'7.8',['Adventure','Fantasy'],28,5),
      movie('tt2310332','The Hobbit: The Battle of the Five Armies','Battle of Five Armies',2014,144,'7.4',['Adventure','Fantasy'],214,6),
      movie('tt0120737','The Lord of the Rings: The Fellowship of the Ring','Fellowship of the Ring',2001,178,'8.9',['Adventure','Fantasy'],148,1),
      movie('tt0167261','The Lord of the Rings: The Two Towers','The Two Towers',2002,179,'8.8',['Adventure','Fantasy'],214,2),
      movie('tt0167260','The Lord of the Rings: The Return of the King','Return of the King',2003,201,'9.0',['Adventure','Fantasy'],28,3),
    ],
    subAchievements:[
      {
        id:'lotr-trilogy',
        crest:'lotr',
        title:'The Lord of the Rings',
        achievementName:'Fellowship Complete',
        subtitle:'The complete War of the Ring trilogy',
        itemIds:['tt0120737','tt0167261','tt0167260'],
      },
      {
        id:'lotr-hobbit',
        crest:'hobbit',
        title:'The Hobbit',
        achievementName:'There and Back Again',
        subtitle:'Bilbo Baggins’ journey to the Lonely Mountain',
        itemIds:['tt0903624','tt1170358','tt2310332'],
      },
      {
        id:'lotr-ages',
        crest:'lore',
        title:'Ages of Middle-earth',
        achievementName:'Keeper of Lore',
        subtitle:'The Rings of Power series & The War of the Rohirrim',
        itemIds:['tt7631058','tt14824600'],
      },
    ],
  },
];

export function seriesEntryMeta(entry:SeriesEntry):Meta{
  return {
    id:entry.id,
    type:entry.type,
    name:entry.title,
    releaseInfo:String(entry.year),
    runtime:`${entry.runtimeMinutes} min`,
    imdbRating:entry.imdbRating,
    genres:entry.genres,
  };
}

/** Curated Meta seeds so marking any achievement title watched resolves immediately in Progress. */
export const achievementTitleMetas:Meta[]=MOVIE_SERIES_ACHIEVEMENTS.flatMap(series=>series.items.map(seriesEntryMeta));

export function orderedSeriesEntries(series:MovieSeriesAchievement,orderMode:AchievementOrderMode='story'):SeriesEntry[]{
  if(series.supportsOrderToggle&&orderMode==='release'){
    return [...series.items].sort((a,b)=>(a.releaseOrder??0)-(b.releaseOrder??0));
  }
  return series.items;
}

function entryHistoryRecords(history:ProgressMap,entry:SeriesEntry):[string,PlaybackProgress][]{
  const key=progressKey(entry.type,entry.id);
  const prefix=key+':';
  return Object.entries(history).filter(([entryKey,item])=>
    entryKey===key||item.titleKey===key||entryKey.startsWith(prefix)||item.videoId===entry.id
  );
}

function mergeEntryMeta(entry:SeriesEntry,known:Map<string,Meta>):Meta{
  const seed=seriesEntryMeta(entry);
  const live=known.get(progressKey(entry.type,entry.id));
  if(!live)return seed;
  return {
    ...seed,
    ...live,
    name:live.name||seed.name,
    releaseInfo:live.releaseInfo||seed.releaseInfo,
    runtime:live.runtime||seed.runtime,
    imdbRating:live.imdbRating||seed.imdbRating,
    genres:live.genres?.length?live.genres:seed.genres,
  };
}

function evaluateEntryProgress(
  entry:SeriesEntry,
  meta:Meta,
  history:ProgressMap,
):{
  watched:boolean;
  watchedAt?:number;
  inProgressPercent?:number;
  episodesWatched?:number;
  episodesTotal?:number;
  watchedSeconds:number;
  totalSeconds:number;
}{
  const records=entryHistoryRecords(history,entry);
  const perUnitSec=runtimeSeconds(meta.runtime)||entry.runtimeMinutes*60;

  if(entry.type==='movie'){
    const latest=records.sort((a,b)=>b[1].updatedAt-a[1].updatedAt)[0]?.[1];
    const watched=!!latest?.completed;
    const inProgressPercent=!watched&&latest&&latest.position>0&&latest.duration>0
      ?Math.min(99,Math.max(1,Math.round(latest.position/latest.duration*100)))
      :undefined;
    const watchedSeconds=watched
      ?((!latest.manual||latest.duration>1)?latest.duration:perUnitSec)
      :(!latest?.manual&&latest?.position?Math.min(latest.position,perUnitSec):0);
    return {
      watched,
      watchedAt:watched?latest?.updatedAt:undefined,
      inProgressPercent,
      watchedSeconds,
      totalSeconds:perUnitSec,
    };
  }

  // TV series: prefer full released-episode metadata when loaded, falling back to curated episode count.
  const allVideos=(meta.videos??[]).filter(v=>v.episode!=null).sort(episodeOrder);
  const regularVideos=allVideos.filter(v=>v.season!==0);
  const poolVideos=regularVideos.length?regularVideos:allVideos;
  const released=poolVideos.length?releasedEpisodes(poolVideos,Date.now(),meta.metadataPartial):[];
  const episodeTotal=released.length||entry.episodes||0;
  const totalSeconds=perUnitSec*Math.max(1,episodeTotal);

  const key=progressKey('series',entry.id);
  const completedRecords=records.filter(([,item])=>item.completed);
  const latestCompletedAt=completedRecords.reduce((max,[,item])=>Math.max(max,item.updatedAt),0);
  const titleLevelCompleted=completedRecords.some(([entryKey,item])=>entryKey===key&&(!item.videoId||item.videoId===entry.id));

  if(released.length){
    const card=titleProgress(meta,history);
    const watchedByVideo=released.filter(video=>!!history[progressKey('series',video.id)]?.completed);
    const watched=titleLevelCompleted||isFinishedProgress(card)||(watchedByVideo.length>=released.length);
    const episodesWatched=watched?released.length:watchedByVideo.length;
    const inProgressPercent=!watched&&episodesWatched>0
      ?Math.min(99,Math.max(1,Math.round(episodesWatched/released.length*100)))
      :(!watched&&card&&!card.completed&&card.position>0?Math.min(99,Math.max(1,card.percent)):undefined);
    const watchedSeconds=episodesWatched*perUnitSec;
    return {
      watched,
      watchedAt:watched&&latestCompletedAt>0?latestCompletedAt:undefined,
      inProgressPercent,
      episodesWatched,
      episodesTotal:released.length,
      watchedSeconds,
      totalSeconds,
    };
  }

  const distinctEpisodes=new Set(completedRecords.map(([entryKey,item])=>item.videoId||entryKey));
  const fallbackTotal=entry.episodes??0;
  const watched=titleLevelCompleted||(fallbackTotal>0&&distinctEpisodes.size>=fallbackTotal);
  const episodesWatched=watched&&fallbackTotal?fallbackTotal:distinctEpisodes.size;
  const inProgressPercent=!watched&&fallbackTotal>0&&episodesWatched>0
    ?Math.min(99,Math.max(1,Math.round(episodesWatched/fallbackTotal*100)))
    :undefined;
  const watchedSeconds=episodesWatched*perUnitSec;
  return {
    watched,
    watchedAt:watched&&latestCompletedAt>0?latestCompletedAt:undefined,
    inProgressPercent,
    episodesWatched:episodesWatched||undefined,
    episodesTotal:fallbackTotal||undefined,
    watchedSeconds,
    totalSeconds,
  };
}

export function achievementsSummary(
  history:ProgressMap,
  titles:Meta[]=[],
  orderModes:Partial<Record<string,AchievementOrderMode>>={},
):AchievementsSummary{
  const known=new Map<string,Meta>();
  for(const meta of titles){
    const key=progressKey(meta.type,meta.id);
    const existing=known.get(key);
    if(!existing||(meta.videos?.length??0)>(existing.videos?.length??0))known.set(key,meta);
  }

  let unlockedCount=0,inProgressCount=0,lockedCount=0;
  let unlockedMilestones=0,totalMilestones=0;
  let watchedEntries=0,totalEntries=0,watchedSeconds=0,totalSeconds=0;
  let lastWatched:{entry:AchievementEntryProgress;series:MovieSeriesAchievement}|undefined;

  const items:SeriesAchievementProgress[]=MOVIE_SERIES_ACHIEVEMENTS.map(series=>{
    const mode=orderModes[series.id]??'story';
    const ordered=orderedSeriesEntries(series,mode);
    let seriesWatchedSec=0,seriesTotalSec=0,latestWatch=0;

    // Evaluate every title once, keyed by ID so sub-achievements share exact progress & runtimes.
    const evaluatedById=new Map<string,{
      base:AchievementEntryProgress;
      watchedSeconds:number;
      totalSeconds:number;
    }>();

    const entries:AchievementEntryProgress[]=ordered.map((entry,index)=>{
      const meta=mergeEntryMeta(entry,known);
      const result=evaluateEntryProgress(entry,meta,history);
      seriesWatchedSec+=result.watchedSeconds;
      seriesTotalSec+=result.totalSeconds;
      const item:AchievementEntryProgress={
        entry,
        meta,
        orderNumber:index+1,
        watched:result.watched,
        watchedAt:result.watchedAt,
        inProgressPercent:result.inProgressPercent,
        episodesWatched:result.episodesWatched,
        episodesTotal:result.episodesTotal,
        isNext:false,
      };
      evaluatedById.set(entry.id,{base:item,watchedSeconds:result.watchedSeconds,totalSeconds:result.totalSeconds});
      if(result.watched){
        const ts=result.watchedAt??0;
        if(ts>latestWatch)latestWatch=ts;
        if(!lastWatched||ts>(lastWatched.entry.watchedAt??0))lastWatched={entry:item,series};
      }
      return item;
    });

    const nextIndex=entries.findIndex(item=>!item.watched);
    if(nextIndex>=0)entries[nextIndex].isNext=true;
    const nextEntry=nextIndex>=0?entries[nextIndex]:undefined;

    const subAchievements:SubAchievementProgress[]=series.subAchievements.map(definition=>{
      let subWatchedSec=0,subTotalSec=0,subLatestWatch=0;
      const rawSubEntries:AchievementEntryProgress[]=[];
      for(const id of definition.itemIds){
        const found=evaluatedById.get(id);
        if(!found)continue;
        subWatchedSec+=found.watchedSeconds;
        subTotalSec+=found.totalSeconds;
        if(found.base.watched){
          subLatestWatch=Math.max(subLatestWatch,found.base.watchedAt??0);
        }
        rawSubEntries.push({...found.base,isNext:false});
      }
      if(series.supportsOrderToggle&&mode==='release'){
        rawSubEntries.sort((a,b)=>(a.entry.releaseOrder??0)-(b.entry.releaseOrder??0));
      }
      const subEntries=rawSubEntries.map((item,idx)=>({...item,orderNumber:idx+1}));
      const subNextIndex=subEntries.findIndex(item=>!item.watched);
      if(subNextIndex>=0)subEntries[subNextIndex].isNext=true;
      const subWatched=subEntries.filter(item=>item.watched).length;
      const subTotal=subEntries.length;
      const subPercent=subTotal?Math.round(subWatched/subTotal*100):0;
      const subUnlocked=subTotal>0&&subWatched===subTotal;
      const subStatus:AchievementStatus=subUnlocked?'unlocked':subWatched>0?'in-progress':'locked';
      return {
        definition,
        entries:subEntries,
        watchedCount:subWatched,
        totalCount:subTotal,
        percent:subPercent,
        status:subStatus,
        unlocked:subUnlocked,
        unlockedAt:subUnlocked&&subLatestWatch>0?subLatestWatch:undefined,
        nextEntry:subNextIndex>=0?subEntries[subNextIndex]:undefined,
        watchedSeconds:subWatchedSec,
        totalSeconds:subTotalSec,
      };
    });

    const unlockedSubCount=subAchievements.filter(s=>s.unlocked).length;
    const totalSubCount=subAchievements.length;
    unlockedMilestones+=unlockedSubCount;
    totalMilestones+=totalSubCount;

    const watchedCount=entries.filter(item=>item.watched).length;
    const totalCount=entries.length;
    const percent=totalCount?Math.round(watchedCount/totalCount*100):0;
    const unlocked=totalCount>0&&watchedCount===totalCount;
    const status:AchievementStatus=unlocked?'unlocked':watchedCount>0?'in-progress':'locked';

    if(unlocked)unlockedCount++;
    else if(watchedCount>0)inProgressCount++;
    else lockedCount++;

    watchedEntries+=watchedCount;
    totalEntries+=totalCount;
    watchedSeconds+=seriesWatchedSec;
    totalSeconds+=seriesTotalSec;

    const backdropMeta=nextEntry?.meta??entries[entries.length-1].meta;

    return {
      series,
      entries,
      subAchievements,
      unlockedSubCount,
      totalSubCount,
      watchedCount,
      totalCount,
      percent,
      status,
      unlocked,
      unlockedAt:unlocked&&latestWatch>0?latestWatch:undefined,
      nextEntry,
      watchedSeconds:seriesWatchedSec,
      totalSeconds:seriesTotalSec,
      backdropMeta,
    };
  });

  const totalSeries=items.length;
  return {
    items,
    unlockedCount,
    inProgressCount,
    lockedCount,
    totalSeries,
    unlockedMilestones,
    totalMilestones,
    totalUnlockedCrests:unlockedCount+unlockedMilestones,
    totalCrests:totalSeries+totalMilestones,
    watchedEntries,
    totalEntries,
    overallPercent:totalEntries?Math.round(watchedEntries/totalEntries*100):0,
    watchedSeconds,
    totalSeconds,
    lastWatched,
  };
}

/**
 * Find any Grand or Milestone achievements that transition to unlocked after completing
 * the given title IDs. Grand achievements are returned first so celebrations prioritize them.
 */
export function newlyUnlockedAchievements(
  history:ProgressMap,
  addingTitleIds:string[],
  titles:Meta[]=[],
):UnlockedAchievementNotice[]{
  if(!addingTitleIds.length)return [];
  const added=new Set(addingTitleIds);
  const current=achievementsSummary(history,titles);
  const notices:UnlockedAchievementNotice[]=[];

  for(const universe of current.items){
    const grandUnlockedNow=!universe.unlocked&&universe.entries.every(entry=>entry.watched||added.has(entry.entry.id));
    if(grandUnlockedNow){
      notices.push({
        id:universe.series.id,
        title:universe.series.title,
        achievementName:universe.series.achievementName,
        universeId:universe.series.id,
        universeTitle:universe.series.title,
        isGrand:true,
      });
    }
    for(const sub of universe.subAchievements){
      if(!sub.unlocked&&sub.entries.every(entry=>entry.watched||added.has(entry.entry.id))){
        notices.push({
          id:sub.definition.id,
          title:sub.definition.title,
          achievementName:sub.definition.achievementName,
          universeId:universe.series.id,
          universeTitle:universe.series.title,
          isGrand:false,
        });
      }
    }
  }

  return notices.sort((a,b)=>Number(b.isGrand)-Number(a.isGrand));
}

const PREFS_KEY='hasimio:achievements-prefs:v1';
export type AchievementPrefs={layout:AchievementLayout;orderModes:Record<string,AchievementOrderMode>};

export function loadAchievementPrefs():AchievementPrefs{
  try{
    const parsed=JSON.parse(profileStorage.getItem(PREFS_KEY)??'null');
    const layout:AchievementLayout=parsed?.layout==='compact'?'compact':'timelines';
    const orderModes:Record<string,AchievementOrderMode>={};
    if(parsed?.orderModes&&typeof parsed.orderModes==='object'){
      for(const [id,mode] of Object.entries(parsed.orderModes)){
        if(mode==='story'||mode==='release')orderModes[id]=mode;
      }
    }
    return {layout,orderModes};
  }catch{
    return {layout:'timelines',orderModes:{}};
  }
}

export function saveAchievementPrefs(prefs:AchievementPrefs){
  try{
    profileStorage.setItem(PREFS_KEY,JSON.stringify(prefs));
  }catch{/* Storage blocked or full; in-memory state still updates. */}
}
