import {releasedEpisodes,type Meta} from './media';
import {episodeOrder,progressKey,type PlaybackProgress,type ProgressMap} from './playback-progress';
import {profileStorage} from './profile-storage';
import {runtimeSeconds} from './watch-time';

export type AchievementOrderMode='story'|'release';
export type AchievementLayout='timelines'|'compact';
export type AchievementStatus='locked'|'in-progress'|'unlocked';
export type AchievementMediaType='movie'|'series';
export type AchievementCategory='universe'|'saga';

export type AchievementCrest=
  |'avengers'|'infinity'|'shield'|'arc'|'hammer'|'spider'|'guardians'|'ant'|'wakanda'|'mystic'|'defenders'|'cosmic'|'heroes'
  |'harry-potter'|'beasts'|'hogwarts-tv'
  |'star-wars'|'rebel'|'clone'|'mandalorian'|'sequel'|'visions'
  |'lotr'|'hobbit'|'lore'
  |'throne'|'dragon'|'flask'|'bat'|'superman'|'xmen'|'claws'|'wick'|'dino'|'alien'|'dune'
  |'kaiju'|'conjuring'|'zombie'|'boys'|'ranch'|'terminator'|'predator'
  |'mockingjay'|'faction'|'maze'|'fang'|'narnia'|'pandora'
  |'bond'|'mission'|'matrix'|'pirate'|'wheel'|'rose'|'toystory'|'ghibli'
  |'fedora'|'delorean'|'autobot'|'apes'|'wasteland'|'boxing'|'crosshair'|'tower'|'diamond'|'magnifying'|'silent'|'scream'
  |'ogre'|'toothless'|'panda'|'minion'|'acorn'|'sunglasses'|'scarab'|'cards'|'umbrella'|'wolfpack';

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
  category:AchievementCategory;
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
  /** Grand achievements unlocked across all universes and sagas. */
  unlockedCount:number;
  inProgressCount:number;
  lockedCount:number;
  totalSeries:number;
  /** Milestone sub-achievements unlocked across all universes and sagas. */
  unlockedMilestones:number;
  totalMilestones:number;
  /** Combined Grand + Milestone crests unlocked. */
  totalUnlockedCrests:number;
  totalCrests:number;
  /** Unique movies & series watched / total across all achievements. */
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
  // 1. MARVEL CINEMATIC UNIVERSE (64 titles · 13 milestones + Grand)
  // ===========================================================================
  {
    id:'avengers',
    category:'universe',
    crest:'avengers',
    title:'Marvel Cinematic Universe',
    achievementName:'The Sacred Timeline',
    subtitle:'Complete every Marvel Studios film and series in chronological order',
    era:'2008 – 2026',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt13968252','Eyes of Wakanda','Eyes of Wakanda',2025,30,4,'6.2',['Action','Adventure','Animation'],265,61),
      movie('tt0458339','Captain America: The First Avenger','Captain America: First Avenger',2011,124,'6.9',['Action','Adventure','Science Fiction'],214,5),
      tvSeries('tt3475734','Agent Carter','Agent Carter',2015,45,18,'7.8',['Action','Adventure','Crime'],352,12),
      movie('tt4154664','Captain Marvel','Captain Marvel',2019,123,'6.7',['Action','Adventure','Science Fiction'],224,29),
      movie('tt0371746','Iron Man','Iron Man',2008,126,'7.9',['Action','Adventure','Science Fiction'],14,1),
      movie('tt1228705','Iron Man 2','Iron Man 2',2010,124,'6.9',['Action','Science Fiction'],8,3),
      movie('tt0800080','The Incredible Hulk','The Incredible Hulk',2008,112,'6.6',['Action','Science Fiction'],132,2),
      movie('tt0800369','Thor','Thor',2011,115,'7.0',['Action','Fantasy'],206,4),
      movie('tt0848228','The Avengers','The Avengers',2012,143,'8.0',['Action','Science Fiction'],212,6),
      tvSeries('tt2364582','Agents of S.H.I.E.L.D.','Agents of S.H.I.E.L.D.',2013,45,136,'7.5',['Action','Adventure','Science Fiction'],208,8),
      movie('tt1981115','Thor: The Dark World','Thor: The Dark World',2013,112,'6.7',['Action','Adventure','Fantasy'],218,9),
      movie('tt1300854','Iron Man 3','Iron Man 3',2013,130,'7.1',['Action','Adventure'],18,7),
      movie('tt1843866','Captain America: The Winter Soldier','Winter Soldier',2014,136,'7.7',['Action','Adventure','Science Fiction'],210,10),
      movie('tt2015381','Guardians of the Galaxy','Guardians of the Galaxy',2014,121,'8.0',['Action','Adventure','Comedy'],292,11),
      movie('tt3896198','Guardians of the Galaxy: Vol. 2','Guardians Vol. 2',2017,136,'7.6',['Action','Adventure','Comedy'],308,21),
      tvSeries('tt13623148','I Am Groot','I Am Groot',2022,4,10,'6.7',['Action','Adventure','Animation'],118,45),
      tvSeries('tt3322312','Daredevil','Daredevil',2015,60,39,'8.6',['Action','Crime','Drama'],356,13),
      tvSeries('tt2357547','Jessica Jones','Jessica Jones',2015,56,39,'7.8',['Action','Crime','Drama'],276,16),
      movie('tt2395427','Avengers: Age of Ultron','Age of Ultron',2015,141,'7.3',['Action','Adventure','Science Fiction'],354,14),
      movie('tt0478970','Ant-Man','Ant-Man',2015,117,'7.2',['Action','Comedy','Science Fiction'],4,15),
      tvSeries('tt3322314','Luke Cage','Luke Cage',2016,60,26,'7.2',['Action','Crime','Drama'],40,18),
      tvSeries('tt3322310','Iron Fist','Iron Fist',2017,60,23,'6.4',['Action','Adventure','Crime'],142,20),
      tvSeries('tt4230076','The Defenders','The Defenders',2017,50,8,'7.2',['Action','Adventure','Crime'],228,23),
      movie('tt3498820','Captain America: Civil War','Civil War',2016,147,'7.8',['Action','Science Fiction'],216,17),
      movie('tt3480822','Black Widow','Black Widow',2021,134,'6.6',['Action','Adventure','Science Fiction'],0,35),
      movie('tt1825683','Black Panther','Black Panther',2018,134,'7.3',['Action','Adventure','Science Fiction'],268,26),
      movie('tt2250912','Spider-Man: Homecoming','Spider-Man: Homecoming',2017,133,'7.4',['Action','Adventure','Science Fiction'],358,22),
      tvSeries('tt5675620','The Punisher','The Punisher',2017,60,26,'8.4',['Action','Crime','Drama'],210,25),
      movie('tt1211837','Doctor Strange','Doctor Strange',2016,115,'7.5',['Action','Adventure','Fantasy'],28,19),
      movie('tt3501632','Thor: Ragnarok','Thor: Ragnarok',2017,130,'7.9',['Action','Adventure','Comedy'],196,24),
      movie('tt5095030','Ant-Man and the Wasp','Ant-Man and the Wasp',2018,118,'7.0',['Action','Adventure','Comedy'],34,28),
      movie('tt4154756','Avengers: Infinity War','Infinity War',2018,149,'8.4',['Action','Adventure','Science Fiction'],282,27),
      movie('tt4154796','Avengers: Endgame','Endgame',2019,181,'8.4',['Action','Adventure','Science Fiction'],254,30),
      tvSeries('tt9140554','Loki','Loki',2021,50,12,'8.2',['Action','Adventure','Fantasy'],148,34),
      tvSeries('tt10168312','What If...?','What If...?',2021,32,26,'7.3',['Action','Adventure','Animation'],248,36),
      tvSeries('tt16027074','Your Friendly Neighborhood Spider-Man','Friendly Neighborhood Spider-Man',2025,33,13,'7.5',['Action','Adventure','Animation'],356,55),
      tvSeries('tt9140560','WandaVision','WandaVision',2021,40,9,'7.9',['Action','Comedy','Drama'],344,32),
      tvSeries('tt9208876','The Falcon and the Winter Soldier','Falcon & Winter Soldier',2021,50,6,'7.1',['Action','Adventure','Drama'],214,33),
      movie('tt9376612','Shang-Chi and the Legend of the Ten Rings','Shang-Chi',2021,132,'7.3',['Action','Adventure','Fantasy'],18,37),
      movie('tt9032400','Eternals','Eternals',2021,156,'6.2',['Action','Adventure','Fantasy'],38,38),
      movie('tt6320628','Spider-Man: Far from Home','Spider-Man: Far from Home',2019,129,'7.3',['Action','Adventure','Comedy'],354,31),
      movie('tt10872600','Spider-Man: No Way Home','Spider-Man: No Way Home',2021,148,'8.1',['Action','Adventure','Fantasy'],286,40),
      movie('tt9419884','Doctor Strange in the Multiverse of Madness','Multiverse of Madness',2022,126,'6.8',['Action','Adventure','Fantasy'],352,42),
      tvSeries('tt10160804','Hawkeye','Hawkeye',2021,60,6,'7.4',['Action','Adventure','Crime'],278,39),
      tvSeries('tt10234724','Moon Knight','Moon Knight',2022,50,6,'7.3',['Action','Adventure','Fantasy'],214,41),
      movie('tt9114286','Black Panther: Wakanda Forever','Wakanda Forever',2022,161,'6.6',['Action','Adventure','Drama'],210,47),
      tvSeries('tt13623126','Ironheart','Ironheart',2025,50,6,'4.5',['Action','Adventure','Fantasy'],358,59),
      tvSeries('tt13966962','Echo','Echo',2023,45,5,'5.9',['Action','Adventure','Crime'],18,52),
      tvSeries('tt10857160','She-Hulk: Attorney at Law','She-Hulk',2022,35,9,'5.2',['Action','Adventure','Comedy'],136,46),
      tvSeries('tt10857164','Ms. Marvel','Ms. Marvel',2022,50,6,'6.2',['Action','Adventure','Comedy'],224,43),
      movie('tt10648342','Thor: Love and Thunder','Thor: Love and Thunder',2022,118,'6.1',['Action','Adventure','Comedy'],298,44),
      movie('tt10954600','Ant-Man and the Wasp: Quantumania','Quantumania',2023,124,'6.0',['Action','Adventure','Comedy'],284,48),
      movie('tt6791350','Guardians of the Galaxy Vol. 3','Guardians Vol. 3',2023,150,'7.9',['Action','Adventure','Comedy'],272,49),
      tvSeries('tt13157618','Secret Invasion','Secret Invasion',2023,45,6,'5.8',['Action','Adventure','Mystery'],158,50),
      movie('tt10676048','The Marvels','The Marvels',2023,105,'5.4',['Action','Adventure','Science Fiction'],238,51),
      movie('tt6263850','Deadpool & Wolverine','Deadpool & Wolverine',2024,128,'7.5',['Action','Adventure','Comedy'],356,53),
      tvSeries('tt15571732','Agatha All Along','Agatha All Along',2024,40,9,'7.2',['Action','Adventure','Comedy'],280,54),
      tvSeries('tt18923754','Daredevil: Born Again','Daredevil: Born Again',2025,60,18,'8.1',['Action','Crime','Drama'],356,57),
      movie('tt14513804','Captain America: Brave New World','Brave New World',2025,118,'5.6',['Action','Adventure','Science Fiction'],214,56),
      movie('tt20969586','Thunderbolts*','Thunderbolts*',2025,127,'7.1',['Action','Adventure','Crime'],204,58),
      movie('tt10676052','The Fantastic Four: First Steps','Fantastic Four: First Steps',2025,115,'6.8',['Action','Adventure','Science Fiction'],208,60),
      tvSeries('tt21066182','Wonder Man','Wonder Man',2026,30,8,'7.4',['Action','Adventure','Comedy'],354,62),
      movie('tt22084616','Spider-Man: Brand New Day','Spider-Man: Brand New Day',2026,145,'7.9',['Action','Adventure'],358,63),
      tvSeries('tt23112594','VisionQuest','VisionQuest',2026,50,8,'7.8',['Action','Adventure','Science Fiction'],186,64),
    ],
    subAchievements:[
      {
        id:'mcu-avengers',crest:'avengers',title:'The Avengers',achievementName:'Earth’s Mightiest',
        subtitle:'All 4 Avengers crossover films in order',
        itemIds:['tt0848228','tt2395427','tt4154756','tt4154796'],
      },
      {
        id:'mcu-infinity',crest:'infinity',title:'The Infinity Saga',achievementName:'Whatever It Takes',
        subtitle:'All 23 Phase 1–3 theatrical films in chronological order',
        itemIds:[
          'tt0458339','tt4154664','tt0371746','tt1228705','tt0800080','tt0800369','tt0848228',
          'tt1981115','tt1300854','tt1843866','tt2015381','tt3896198','tt2395427','tt0478970',
          'tt3498820','tt1825683','tt2250912','tt1211837','tt3501632','tt5095030','tt4154756',
          'tt4154796','tt6320628',
        ],
      },
      {
        id:'mcu-ironman',crest:'arc',title:'Iron Man',achievementName:'I Am Iron Man',
        subtitle:'The complete Tony Stark trilogy',
        itemIds:['tt0371746','tt1228705','tt1300854'],
      },
      {
        id:'mcu-cap',crest:'shield',title:'Captain America & S.H.I.E.L.D.',achievementName:'I Can Do This All Day',
        subtitle:'From 1942 through Agent Carter, S.H.I.E.L.D., and Brave New World',
        itemIds:['tt0458339','tt3475734','tt2364582','tt1843866','tt3498820','tt9208876','tt14513804'],
      },
      {
        id:'mcu-thor',crest:'hammer',title:'Thor',achievementName:'Worthy of Mjölnir',
        subtitle:'All 4 God of Thunder adventures',
        itemIds:['tt0800369','tt1981115','tt3501632','tt10648342'],
      },
      {
        id:'mcu-spiderman',crest:'spider',title:'Spider-Man (MCU)',achievementName:'Friendly Neighborhood',
        subtitle:'All 4 MCU Spider-Man films plus Friendly Neighborhood series',
        itemIds:['tt2250912','tt16027074','tt6320628','tt10872600','tt22084616'],
      },
      {
        id:'mcu-guardians',crest:'guardians',title:'Guardians of the Galaxy',achievementName:'We Are Groot',
        subtitle:'All 3 Guardians films plus I Am Groot',
        itemIds:['tt2015381','tt3896198','tt13623148','tt6791350'],
      },
      {
        id:'mcu-antman',crest:'ant',title:'Ant-Man & The Wasp',achievementName:'Quantum Explorer',
        subtitle:'The Ant-Man trilogy from San Francisco to the Quantum Realm',
        itemIds:['tt0478970','tt5095030','tt10954600'],
      },
      {
        id:'mcu-wakanda',crest:'wakanda',title:'Black Panther & Wakanda',achievementName:'Wakanda Forever',
        subtitle:'Wakanda across history, film, and Ironheart',
        itemIds:['tt13968252','tt1825683','tt9114286','tt13623126'],
      },
      {
        id:'mcu-mystic',crest:'mystic',title:'Mystic & Chaos Magic',achievementName:'Master of the Mystic Arts',
        subtitle:'Doctor Strange, Scarlet Witch, Agatha, and Vision',
        itemIds:['tt1211837','tt9140560','tt9419884','tt15571732','tt23112594'],
      },
      {
        id:'mcu-defenders',crest:'defenders',title:'The Defenders Saga',achievementName:'Hell’s Kitchen & Beyond',
        subtitle:'All street-level Defenders series through Born Again',
        itemIds:['tt3322312','tt2357547','tt3322314','tt3322310','tt4230076','tt5675620','tt18923754'],
      },
      {
        id:'mcu-cosmic',crest:'cosmic',title:'Multiverse & Cosmic',achievementName:'Higher, Further, Faster',
        subtitle:'Loki, What If, Marvels, Deadpool & Wolverine, and Fantastic Four',
        itemIds:['tt4154664','tt9140554','tt10168312','tt9032400','tt10857164','tt13157618','tt10676048','tt6263850','tt10676052'],
      },
      {
        id:'mcu-heroes',crest:'heroes',title:'Earth’s New Heroes',achievementName:'Next Generation',
        subtitle:'Hulk, Black Widow, Shang-Chi, Hawkeye, Moon Knight, and Thunderbolts*',
        itemIds:['tt0800080','tt3480822','tt9376612','tt10160804','tt10234724','tt13966962','tt10857160','tt20969586','tt21066182'],
      },
    ],
  },

  // ===========================================================================
  // 2. WIZARDING WORLD (13 titles · 3 milestones + Grand)
  // ===========================================================================
  {
    id:'harry-potter',
    category:'universe',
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
        id:'hp-core',crest:'harry-potter',title:'Harry Potter (Years 1–7)',achievementName:'Hogwarts Alumnus',
        subtitle:'All 8 original Harry Potter films in order',
        itemIds:['tt0241527','tt0295297','tt0304141','tt0330373','tt0373889','tt0417741','tt0926084','tt1201607'],
      },
      {
        id:'hp-beasts',crest:'beasts',title:'Fantastic Beasts',achievementName:'Magizoologist',
        subtitle:'All 3 prequel films following Newt Scamander and Dumbledore',
        itemIds:['tt3183660','tt4123430','tt4123432'],
      },
      {
        id:'hp-series',crest:'hogwarts-tv',title:'Wizarding World Series',achievementName:'House Cup Champion',
        subtitle:'Hogwarts Tournament of Houses & Wizards of Baking',
        itemIds:['tt15431326','tt32374361'],
      },
    ],
  },

  // ===========================================================================
  // 3. STAR WARS (29 titles · 7 milestones + Grand)
  // ===========================================================================
  {
    id:'star-wars',
    category:'universe',
    crest:'star-wars',
    title:'Star Wars',
    achievementName:'One With The Force',
    subtitle:'Every Star Wars film and series from the High Republic to the Sequels & Visions',
    era:'1977 – 2026',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt12262202','The Acolyte','The Acolyte',2024,40,8,'4.3',['Action','Adventure','Fantasy'],28,25),
      tvSeries('tt20723374','Star Wars: Tales of the Jedi','Tales of the Jedi',2022,15,6,'8.1',['Action','Adventure','Animation'],212,22),
      movie('tt0120915','Star Wars: Episode I - The Phantom Menace','I · Phantom Menace',1999,136,'6.5',['Action','Science Fiction'],32,4),
      movie('tt0121765','Star Wars: Episode II - Attack of the Clones','II · Attack of the Clones',2002,142,'6.6',['Action','Science Fiction'],14,5),
      movie('tt1185834','Star Wars: The Clone Wars','The Clone Wars (Film)',2008,98,'6.0',['Action','Adventure','Animation'],30,7),
      tvSeries('tt0458290','Star Wars: The Clone Wars','The Clone Wars',2008,23,133,'8.5',['Action','Adventure','Animation'],214,8),
      movie('tt0121766','Star Wars: Episode III - Revenge of the Sith','III · Revenge of the Sith',2005,140,'7.6',['Action','Science Fiction'],2,6),
      tvSeries('tt32019314','Star Wars: Tales of the Empire','Tales of the Empire',2024,18,6,'7.0',['Action','Adventure','Animation'],356,24),
      tvSeries('tt12708542','Star Wars: The Bad Batch','The Bad Batch',2021,30,47,'7.8',['Action','Adventure','Animation'],352,17),
      tvSeries('tt36414431','Star Wars: Tales of the Underworld','Tales of the Underworld',2025,18,6,'7.1',['Action','Adventure','Animation'],24,27),
      tvSeries('tt36594331','Star Wars: Maul - Shadow Lord','Maul: Shadow Lord',2026,22,10,'8.5',['Action','Adventure','Animation'],358,28),
      movie('tt3778644','Solo: A Star Wars Story','Solo',2018,135,'6.9',['Action','Adventure','Science Fiction'],34,13),
      tvSeries('tt8466564','Obi-Wan Kenobi','Obi-Wan Kenobi',2022,45,6,'7.0',['Action','Adventure','Science Fiction'],24,20),
      tvSeries('tt9253284','Andor','Andor',2022,60,24,'8.6',['Adventure','Drama','Science Fiction'],208,21),
      tvSeries('tt2930604','Star Wars: Rebels','Star Wars: Rebels',2014,22,73,'8.1',['Action','Adventure','Animation'],26,9),
      movie('tt3748528','Rogue One: A Star Wars Story','Rogue One',2016,133,'7.8',['Action','Adventure','Science Fiction'],196,11),
      movie('tt0076759','Star Wars: Episode IV - A New Hope','IV · A New Hope',1977,121,'8.6',['Action','Science Fiction'],30,1),
      movie('tt0080684','Star Wars: Episode V - The Empire Strikes Back','V · Empire Strikes Back',1980,124,'8.7',['Action','Science Fiction'],214,2),
      movie('tt0086190','Star Wars: Episode VI - Return of the Jedi','VI · Return of the Jedi',1983,131,'8.3',['Action','Science Fiction'],148,3),
      tvSeries('tt8111088','The Mandalorian','The Mandalorian',2019,40,24,'8.6',['Action','Adventure','Fantasy'],26,15),
      tvSeries('tt13668894','The Book of Boba Fett','Book of Boba Fett',2021,50,7,'7.1',['Action','Adventure','Science Fiction'],32,19),
      tvSeries('tt13622776','Ahsoka','Ahsoka',2023,50,16,'7.4',['Action','Adventure','Fantasy'],212,23),
      tvSeries('tt20600980','Skeleton Crew','Skeleton Crew',2024,40,8,'7.0',['Action','Adventure','Science Fiction'],218,26),
      movie('tt30825738','Star Wars: The Mandalorian and Grogu','Mandalorian & Grogu',2026,132,'6.7',['Action','Adventure','Family'],30,29),
      tvSeries('tt8336340','Star Wars: Resistance','Star Wars: Resistance',2018,30,38,'5.3',['Action','Adventure','Animation'],20,14),
      movie('tt2488496','Star Wars: Episode VII - The Force Awakens','VII · Force Awakens',2015,138,'7.8',['Action','Science Fiction'],24,10),
      movie('tt2527336','Star Wars: Episode VIII - The Last Jedi','VIII · The Last Jedi',2017,152,'6.9',['Action','Science Fiction'],354,12),
      movie('tt2527338','Star Wars: Episode IX - The Rise of Skywalker','IX · Rise of Skywalker',2019,141,'6.4',['Action','Science Fiction'],228,16),
      tvSeries('tt13622982','Star Wars: Visions','Star Wars: Visions',2021,22,27,'7.0',['Action','Adventure','Animation'],356,18),
    ],
    subAchievements:[
      {
        id:'sw-skywalker',crest:'star-wars',title:'The Skywalker Saga',achievementName:'Jedi Master',
        subtitle:'All 9 Skywalker episodes (I–IX)',
        itemIds:['tt0120915','tt0121765','tt0121766','tt0076759','tt0080684','tt0086190','tt2488496','tt2527336','tt2527338'],
      },
      {
        id:'sw-original',crest:'rebel',title:'The Original Trilogy',achievementName:'Hero of the Rebellion',
        subtitle:'Episodes IV, V, and VI',
        itemIds:['tt0076759','tt0080684','tt0086190'],
      },
      {
        id:'sw-clone-wars',crest:'clone',title:'Fall of the Republic',achievementName:'General of the Republic',
        subtitle:'High Republic, Prequels, Clone Wars, Bad Batch, Tales & Maul',
        itemIds:['tt12262202','tt20723374','tt0120915','tt0121765','tt1185834','tt0458290','tt0121766','tt32019314','tt12708542','tt36414431','tt36594331'],
      },
      {
        id:'sw-rebellion',crest:'rebel',title:'Age of Rebellion',achievementName:'Spark of Hope',
        subtitle:'Solo, Obi-Wan Kenobi, Andor, Rebels & Rogue One',
        itemIds:['tt3778644','tt8466564','tt9253284','tt2930604','tt3748528'],
      },
      {
        id:'sw-mandoverse',crest:'mandalorian',title:'The Mandoverse',achievementName:'This Is The Way',
        subtitle:'The Mandalorian, Boba Fett, Ahsoka, Skeleton Crew & Grogu',
        itemIds:['tt8111088','tt13668894','tt13622776','tt20600980','tt30825738'],
      },
      {
        id:'sw-sequels',crest:'sequel',title:'The Sequel Era',achievementName:'Legacy of the Force',
        subtitle:'Resistance and Episodes VII–IX',
        itemIds:['tt8336340','tt2488496','tt2527336','tt2527338'],
      },
      {
        id:'sw-visions',crest:'visions',title:'Anthologies & Visions',achievementName:'Force Visionary',
        subtitle:'Tales of the Jedi, Empire, Underworld & Star Wars: Visions',
        itemIds:['tt20723374','tt32019314','tt36414431','tt13622982'],
      },
    ],
  },

  // ===========================================================================
  // 4. MIDDLE-EARTH (8 titles · 3 milestones + Grand)
  // ===========================================================================
  {
    id:'lotr',
    category:'universe',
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
        id:'lotr-trilogy',crest:'lotr',title:'The Lord of the Rings',achievementName:'Fellowship Complete',
        subtitle:'The complete War of the Ring trilogy',
        itemIds:['tt0120737','tt0167261','tt0167260'],
      },
      {
        id:'lotr-hobbit',crest:'hobbit',title:'The Hobbit',achievementName:'There and Back Again',
        subtitle:'Bilbo Baggins’ journey to the Lonely Mountain',
        itemIds:['tt0903624','tt1170358','tt2310332'],
      },
      {
        id:'lotr-ages',crest:'lore',title:'Ages of Middle-earth',achievementName:'Keeper of Lore',
        subtitle:'The Rings of Power series & The War of the Rohirrim',
        itemIds:['tt7631058','tt14824600'],
      },
    ],
  },

  // ===========================================================================
  // 5. GAME OF THRONES / WESTEROS (3 series · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'westeros',
    category:'universe',
    crest:'throne',
    title:'Game of Thrones: Westeros',
    achievementName:'Ruler of the Seven Kingdoms',
    subtitle:'Two centuries of Westeros history from the Dance of Dragons to the Iron Throne',
    era:'2011 – 2026',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt11198330','House of the Dragon','House of the Dragon',2022,60,27,'8.2',['Action','Adventure','Drama'],354,2),
      tvSeries('tt27497448','A Knight of the Seven Kingdoms','Knight of the Seven Kingdoms',2026,60,12,'8.6',['Adventure','Drama','Fantasy'],34,3),
      tvSeries('tt0944947','Game of Thrones','Game of Thrones',2011,60,74,'9.2',['Drama','Fantasy'],214,1),
    ],
    subAchievements:[
      {
        id:'got-targaryen',crest:'dragon',title:'Targaryen Chronicles',achievementName:'Fire and Blood',
        subtitle:'House of the Dragon & A Knight of the Seven Kingdoms',
        itemIds:['tt11198330','tt27497448'],
      },
      {
        id:'got-main',crest:'throne',title:'A Song of Ice & Fire',achievementName:'Winter Is Coming',
        subtitle:'All 8 seasons of Game of Thrones',
        itemIds:['tt0944947'],
      },
    ],
  },

  // ===========================================================================
  // 6. BREAKING BAD UNIVERSE (3 titles · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'breaking-bad',
    category:'universe',
    crest:'flask',
    title:'Breaking Bad Universe',
    achievementName:'Say My Name',
    subtitle:'Better Call Saul, Breaking Bad, and El Camino in chronological order',
    era:'2008 – 2022',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt3032476','Better Call Saul','Better Call Saul',2015,45,63,'9.0',['Crime','Drama'],36,2),
      tvSeries('tt0903747','Breaking Bad','Breaking Bad',2008,48,62,'9.5',['Crime','Drama','Thriller'],142,1),
      movie('tt9243946','El Camino','El Camino',2019,122,'7.3',['Crime','Drama','Thriller'],210,3),
    ],
    subAchievements:[
      {
        id:'bb-heisenberg',crest:'flask',title:'Heisenberg & Jesse',achievementName:'The One Who Knocks',
        subtitle:'Breaking Bad & El Camino',
        itemIds:['tt0903747','tt9243946'],
      },
      {
        id:'bb-saul',crest:'heroes',title:'Saul Goodman',achievementName:'Slippin’ Jimmy',
        subtitle:'All 6 seasons of Better Call Saul',
        itemIds:['tt3032476'],
      },
    ],
  },

  // ===========================================================================
  // 7. BATMAN & DC UNIVERSE (10 titles · 3 milestones + Grand)
  // ===========================================================================
  {
    id:'dc-batman',
    category:'universe',
    crest:'bat',
    title:'Batman & DC',
    achievementName:'Guardian of Gotham & Earth',
    subtitle:'The Dark Knight Trilogy, Matt Reeves’ Gotham, and the new DC Universe',
    era:'2005 – 2026',
    supportsOrderToggle:true,
    orderLabels:{story:'By Saga',release:'Release order'},
    items:[
      movie('tt0372784','Batman Begins','Batman Begins',2005,140,'8.2',['Action','Crime'],28,1),
      movie('tt0468569','The Dark Knight','The Dark Knight',2008,152,'9.1',['Action','Crime','Thriller'],216,2),
      movie('tt1345836','The Dark Knight Rises','Dark Knight Rises',2012,164,'8.4',['Action','Crime','Thriller'],210,3),
      movie('tt1877830','The Batman','The Batman',2022,176,'7.8',['Action','Crime','Mystery'],356,5),
      tvSeries('tt15435876','The Penguin','The Penguin',2024,60,8,'8.6',['Crime','Drama'],276,6),
      tvSeries('tt26545355','Creature Commandos','Creature Commandos',2024,23,17,'7.8',['Action','Adventure','Animation'],140,7),
      movie('tt5950044','Superman','Superman',2025,129,'7.0',['Action','Adventure','Science Fiction'],214,8),
      tvSeries('tt13146488','Peacemaker','Peacemaker',2022,40,16,'8.2',['Action','Adventure','Comedy'],354,4),
      movie('tt8814476','Supergirl','Supergirl',2026,108,'5.8',['Action','Adventure','Science Fiction'],224,9),
      tvSeries('tt26545992','Lanterns','Lanterns',2026,60,8,'7.7',['Action','Crime','Drama'],144,10),
    ],
    subAchievements:[
      {
        id:'dc-nolan',crest:'bat',title:'The Dark Knight Trilogy',achievementName:'The Dark Knight',
        subtitle:'Christopher Nolan’s complete Batman trilogy',
        itemIds:['tt0372784','tt0468569','tt1345836'],
      },
      {
        id:'dc-reeves',crest:'defenders',title:'The Batman & Penguin',achievementName:'Vengeance of Gotham',
        subtitle:'The Batman & The Penguin series',
        itemIds:['tt1877830','tt15435876'],
      },
      {
        id:'dc-dcu',crest:'superman',title:'DC Universe (DCU)',achievementName:'Gods and Monsters',
        subtitle:'Creature Commandos, Superman, Peacemaker, Supergirl & Lanterns',
        itemIds:['tt26545355','tt5950044','tt13146488','tt8814476','tt26545992'],
      },
    ],
  },

  // ===========================================================================
  // 8. SPIDER-MAN MULTIVERSE (12 titles · 4 milestones + Grand)
  // ===========================================================================
  {
    id:'spider-verse',
    category:'universe',
    crest:'spider',
    title:'Spider-Man Multiverse',
    achievementName:'Web of Destiny',
    subtitle:'Raimi, Amazing Spider-Man, Spider-Verse, and MCU Spider-Man together',
    era:'2002 – 2026',
    supportsOrderToggle:true,
    orderLabels:{story:'By Universe',release:'Release order'},
    items:[
      movie('tt0145487','Spider-Man','Spider-Man (2002)',2002,121,'7.5',['Action','Adventure','Science Fiction'],356,1),
      movie('tt0316654','Spider-Man 2','Spider-Man 2',2004,127,'7.5',['Action','Adventure','Science Fiction'],354,2),
      movie('tt0413300','Spider-Man 3','Spider-Man 3',2007,139,'6.3',['Action','Adventure','Science Fiction'],222,3),
      movie('tt0948470','The Amazing Spider-Man','Amazing Spider-Man',2012,136,'7.0',['Action','Science Fiction'],214,4),
      movie('tt1872181','The Amazing Spider-Man 2','Amazing Spider-Man 2',2014,142,'6.6',['Action','Adventure','Science Fiction'],208,5),
      movie('tt4633694','Spider-Man: Into the Spider-Verse','Into the Spider-Verse',2018,117,'8.4',['Action','Adventure','Animation'],336,7),
      movie('tt9362722','Spider-Man: Across the Spider-Verse','Across the Spider-Verse',2023,140,'8.5',['Action','Adventure','Animation'],344,10),
      movie('tt2250912','Spider-Man: Homecoming','Homecoming',2017,133,'7.4',['Action','Adventure','Science Fiction'],358,6),
      tvSeries('tt16027074','Your Friendly Neighborhood Spider-Man','Friendly Neighborhood',2025,33,13,'7.5',['Action','Adventure','Animation'],356,11),
      movie('tt6320628','Spider-Man: Far from Home','Far from Home',2019,129,'7.3',['Action','Adventure','Comedy'],354,8),
      movie('tt10872600','Spider-Man: No Way Home','No Way Home',2021,148,'8.1',['Action','Adventure','Fantasy'],286,9),
      movie('tt22084616','Spider-Man: Brand New Day','Brand New Day',2026,145,'7.9',['Action','Adventure'],358,12),
    ],
    subAchievements:[
      {
        id:'sm-raimi',crest:'spider',title:'Sam Raimi Trilogy',achievementName:'With Great Power',
        subtitle:'Tobey Maguire’s original Spider-Man trilogy',
        itemIds:['tt0145487','tt0316654','tt0413300'],
      },
      {
        id:'sm-amazing',crest:'spider',title:'The Amazing Spider-Man',achievementName:'Amazing Peter',
        subtitle:'Andrew Garfield’s duology',
        itemIds:['tt0948470','tt1872181'],
      },
      {
        id:'sm-verse',crest:'cosmic',title:'Spider-Verse',achievementName:'Leap of Faith',
        subtitle:'Into the Spider-Verse & Across the Spider-Verse',
        itemIds:['tt4633694','tt9362722'],
      },
      {
        id:'sm-mcu',crest:'avengers',title:'Tom Holland & MCU',achievementName:'Homecoming Hero',
        subtitle:'Homecoming, Friendly Neighborhood, Far from Home, No Way Home & Brand New Day',
        itemIds:['tt2250912','tt16027074','tt6320628','tt10872600','tt22084616'],
      },
    ],
  },

  // ===========================================================================
  // 9. X-MEN UNIVERSE (14 titles · 4 milestones + Grand)
  // ===========================================================================
  {
    id:'x-men',
    category:'universe',
    crest:'xmen',
    title:'X-Men Universe',
    achievementName:'Mutant and Proud',
    subtitle:'First Class, Original X-Men, Wolverine, Deadpool & X-Men ’97 in order',
    era:'2000 – 2024',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt1270798','X-Men: First Class','First Class',2011,131,'7.7',['Action','Science Fiction'],42,5),
      movie('tt1877832','X-Men: Days of Future Past','Days of Future Past',2014,132,'7.9',['Action','Adventure','Science Fiction'],214,7),
      movie('tt0458525','X-Men Origins: Wolverine','Origins: Wolverine',2009,107,'6.5',['Action','Science Fiction'],28,4),
      movie('tt3385516','X-Men: Apocalypse','Apocalypse',2016,144,'6.8',['Action','Adventure','Science Fiction'],224,9),
      movie('tt6565702','X-Men: Dark Phoenix','Dark Phoenix',2019,113,'5.7',['Action','Adventure','Science Fiction'],14,12),
      movie('tt0120903','X-Men','X-Men',2000,104,'7.3',['Action','Adventure','Science Fiction'],210,1),
      movie('tt0290334','X2: X-Men United','X2: X-Men United',2003,134,'7.4',['Action','Science Fiction','Thriller'],216,2),
      movie('tt0376994','X-Men: The Last Stand','The Last Stand',2006,104,'6.6',['Action','Adventure','Science Fiction'],356,3),
      movie('tt1430132','The Wolverine','The Wolverine',2013,126,'6.7',['Action','Science Fiction','Thriller'],22,6),
      movie('tt1431045','Deadpool','Deadpool',2016,108,'8.0',['Action','Comedy','Science Fiction'],354,8),
      movie('tt5463162','Deadpool 2','Deadpool 2',2018,119,'7.6',['Action','Adventure','Comedy'],356,11),
      movie('tt3315342','Logan','Logan',2017,137,'8.1',['Action','Drama','Science Fiction'],30,10),
      movie('tt6263850','Deadpool & Wolverine','Deadpool & Wolverine',2024,128,'7.5',['Action','Adventure','Comedy'],44,14),
      tvSeries('tt16026746','X-Men ’97','X-Men ’97',2024,22,21,'8.7',['Action','Adventure','Animation'],46,13),
    ],
    subAchievements:[
      {
        id:'xm-original',crest:'xmen',title:'Original X-Men Trilogy',achievementName:'Xavier’s Gifted',
        subtitle:'X-Men, X2 & The Last Stand',
        itemIds:['tt0120903','tt0290334','tt0376994'],
      },
      {
        id:'xm-firstclass',crest:'xmen',title:'First Class Saga',achievementName:'Days of Future Past',
        subtitle:'First Class, Days of Future Past, Apocalypse & Dark Phoenix',
        itemIds:['tt1270798','tt1877832','tt3385516','tt6565702'],
      },
      {
        id:'xm-wolverine',crest:'claws',title:'The Wolverine Trilogy',achievementName:'Adamantium',
        subtitle:'Origins, The Wolverine & Logan',
        itemIds:['tt0458525','tt1430132','tt3315342'],
      },
      {
        id:'xm-deadpool',crest:'heroes',title:'Deadpool & X-Men ’97',achievementName:'Merc With a Mouth',
        subtitle:'Deadpool 1–2, Deadpool & Wolverine & X-Men ’97',
        itemIds:['tt1431045','tt5463162','tt6263850','tt16026746'],
      },
    ],
  },

  // ===========================================================================
  // 10. JOHN WICK (6 titles · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'john-wick',
    category:'universe',
    crest:'wick',
    title:'John Wick',
    achievementName:'Baba Yaga',
    subtitle:'The Continental, John Wick Chapters 1–4, and Ballerina in order',
    era:'2014 – 2025',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt6486762','The Continental','The Continental',2023,90,3,'7.1',['Action','Crime','Thriller'],36,5),
      movie('tt2911666','John Wick','John Wick',2014,101,'7.5',['Action','Crime','Thriller'],224,1),
      movie('tt4425200','John Wick: Chapter 2','Chapter 2',2017,122,'7.4',['Action','Crime','Thriller'],268,2),
      movie('tt6146586','John Wick: Chapter 3 - Parabellum','Chapter 3',2019,130,'7.4',['Action','Crime','Thriller'],292,3),
      movie('tt7181546','Ballerina','Ballerina',2025,124,'6.8',['Action','Adventure','Crime'],352,6),
      movie('tt10366206','John Wick: Chapter 4','Chapter 4',2023,169,'7.6',['Action','Crime','Thriller'],24,4),
    ],
    subAchievements:[
      {
        id:'jw-main',crest:'wick',title:'John Wick Chapters 1–4',achievementName:'Excommunicado',
        subtitle:'All 4 main John Wick films',
        itemIds:['tt2911666','tt4425200','tt6146586','tt10366206'],
      },
      {
        id:'jw-world',crest:'heroes',title:'World of the High Table',achievementName:'Gold Coin Holder',
        subtitle:'The Continental series & Ballerina',
        itemIds:['tt6486762','tt7181546'],
      },
    ],
  },

  // ===========================================================================
  // 11. JURASSIC PARK & WORLD (9 titles · 3 milestones + Grand)
  // ===========================================================================
  {
    id:'jurassic',
    category:'universe',
    crest:'dino',
    title:'Jurassic Park & World',
    achievementName:'Life Finds a Way',
    subtitle:'From Isla Nublar 1993 through Jurassic World, Camp Cretaceous & Rebirth',
    era:'1993 – 2025',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt0107290','Jurassic Park','Jurassic Park',1993,127,'8.2',['Adventure','Science Fiction'],36,1),
      movie('tt0119567','The Lost World: Jurassic Park','The Lost World',1997,129,'6.6',['Action','Adventure','Science Fiction'],142,2),
      movie('tt0163025','Jurassic Park III','Jurassic Park III',2001,92,'6.0',['Action','Adventure','Science Fiction'],14,3),
      movie('tt0369610','Jurassic World','Jurassic World',2015,124,'6.9',['Action','Adventure','Science Fiction'],208,4),
      tvSeries('tt10436228','Jurassic World: Camp Cretaceous','Camp Cretaceous',2020,24,49,'7.5',['Action','Adventure','Animation'],156,6),
      movie('tt4881806','Jurassic World: Fallen Kingdom','Fallen Kingdom',2018,128,'6.2',['Action','Adventure','Science Fiction'],20,5),
      tvSeries('tt29899148','Jurassic World: Chaos Theory','Chaos Theory',2024,24,39,'7.6',['Action','Adventure','Animation'],30,8),
      movie('tt8041270','Jurassic World: Dominion','Dominion',2022,147,'5.6',['Action','Adventure','Science Fiction'],38,7),
      movie('tt31036941','Jurassic World: Rebirth','Rebirth',2025,133,'5.8',['Action','Adventure','Science Fiction'],148,9),
    ],
    subAchievements:[
      {
        id:'jp-classic',crest:'dino',title:'Jurassic Park Trilogy',achievementName:'Welcome to Jurassic Park',
        subtitle:'The original 1993–2001 trilogy',
        itemIds:['tt0107290','tt0119567','tt0163025'],
      },
      {
        id:'jp-world',crest:'dino',title:'Jurassic World Saga',achievementName:'Apex Predator',
        subtitle:'Jurassic World, Fallen Kingdom, Dominion & Rebirth',
        itemIds:['tt0369610','tt4881806','tt8041270','tt31036941'],
      },
      {
        id:'jp-animated',crest:'lore',title:'Nublar Six Series',achievementName:'Camp Survivor',
        subtitle:'Camp Cretaceous & Chaos Theory',
        itemIds:['tt10436228','tt29899148'],
      },
    ],
  },

  // ===========================================================================
  // 12. ALIEN UNIVERSE (8 titles · 3 milestones + Grand)
  // ===========================================================================
  {
    id:'alien',
    category:'universe',
    crest:'alien',
    title:'Alien Universe',
    achievementName:'Perfect Organism',
    subtitle:'Prometheus, Covenant, Alien: Earth, Romulus & the complete Ripley saga',
    era:'1979 – 2025',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt1446714','Prometheus','Prometheus',2012,124,'7.0',['Adventure','Science Fiction'],196,5),
      movie('tt2316204','Alien: Covenant','Alien: Covenant',2017,122,'6.4',['Horror','Science Fiction','Thriller'],176,6),
      tvSeries('tt13623632','Alien: Earth','Alien: Earth',2025,55,16,'7.1',['Drama','Horror','Science Fiction'],148,8),
      movie('tt0078748','Alien','Alien',1979,117,'8.4',['Horror','Science Fiction'],156,1),
      movie('tt18412256','Alien: Romulus','Alien: Romulus',2024,119,'7.1',['Horror','Science Fiction','Thriller'],358,7),
      movie('tt0090605','Aliens','Aliens',1986,137,'8.4',['Action','Adventure','Horror'],212,2),
      movie('tt0103644','Alien³','Alien³',1992,114,'6.4',['Action','Horror','Science Fiction'],28,3),
      movie('tt0118583','Alien: Resurrection','Resurrection',1997,109,'6.2',['Action','Horror','Science Fiction'],34,4),
    ],
    subAchievements:[
      {
        id:'alien-ripley',crest:'alien',title:'The Ripley Quadrilogy',achievementName:'Nostromo Survivor',
        subtitle:'Alien, Aliens, Alien³ & Resurrection',
        itemIds:['tt0078748','tt0090605','tt0103644','tt0118583'],
      },
      {
        id:'alien-prequels',crest:'cosmic',title:'Engineers & Origins',achievementName:'Weyland-Yutani',
        subtitle:'Prometheus & Alien: Covenant',
        itemIds:['tt1446714','tt2316204'],
      },
      {
        id:'alien-modern',crest:'alien',title:'New Horrors',achievementName:'In Space, No One Hears',
        subtitle:'Alien: Earth series & Alien: Romulus',
        itemIds:['tt13623632','tt18412256'],
      },
    ],
  },

  // ===========================================================================
  // 13. DUNE (3 titles · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'dune',
    category:'universe',
    crest:'dune',
    title:'Dune',
    achievementName:'Lisan al Gaib',
    subtitle:'Dune: Prophecy and Denis Villeneuve’s Arrakis epic in chronological order',
    era:'2021 – 2024',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt10466872','Dune: Prophecy','Dune: Prophecy',2024,60,14,'7.3',['Action','Adventure','Drama'],32,3),
      movie('tt1160419','Dune','Dune: Part One',2021,155,'8.0',['Action','Adventure','Drama'],34,1),
      movie('tt15239678','Dune: Part Two','Dune: Part Two',2024,166,'8.4',['Action','Adventure','Drama'],26,2),
    ],
    subAchievements:[
      {
        id:'dune-films',crest:'dune',title:'Arrakis Duology',achievementName:'Kwisatz Haderach',
        subtitle:'Dune: Part One & Dune: Part Two',
        itemIds:['tt1160419','tt15239678'],
      },
      {
        id:'dune-prophecy',crest:'lore',title:'Bene Gesserit Origins',achievementName:'Sisterhood',
        subtitle:'Dune: Prophecy series',
        itemIds:['tt10466872'],
      },
    ],
  },

  // ===========================================================================
  // 14. MONSTERVERSE: GODZILLA & KONG (6 titles · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'monsterverse',
    category:'universe',
    crest:'kaiju',
    title:'MonsterVerse (Godzilla & Kong)',
    achievementName:'King of the Monsters',
    subtitle:'Kong: Skull Island, Godzilla, Monarch: Legacy of Monsters & Hollow Earth battles',
    era:'2014 – 2024',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt3731562','Kong: Skull Island','Kong: Skull Island',2017,118,'6.7',['Action','Adventure','Fantasy'],28,2),
      movie('tt0831387','Godzilla','Godzilla (2014)',2014,123,'6.4',['Action','Adventure','Science Fiction'],214,1),
      tvSeries('tt17220216','Monarch: Legacy of Monsters','Monarch: Legacy of Monsters',2023,46,20,'7.0',['Action','Adventure','Science Fiction'],196,5),
      movie('tt3741700','Godzilla: King of the Monsters','King of the Monsters',2019,132,'6.0',['Action','Adventure','Fantasy'],208,3),
      movie('tt5034838','Godzilla vs. Kong','Godzilla vs. Kong',2021,113,'6.3',['Action','Science Fiction','Thriller'],292,4),
      movie('tt14539740','Godzilla x Kong: The New Empire','The New Empire',2024,115,'6.0',['Action','Adventure','Fantasy'],326,6),
    ],
    subAchievements:[
      {
        id:'mv-rise',crest:'kaiju',title:'Titans Rise',achievementName:'Long Live the King',
        subtitle:'Kong: Skull Island, Godzilla & King of the Monsters',
        itemIds:['tt3731562','tt0831387','tt3741700'],
      },
      {
        id:'mv-hollow',crest:'kaiju',title:'Monarch & Hollow Earth',achievementName:'Apex Titan',
        subtitle:'Monarch: Legacy of Monsters, Godzilla vs. Kong & The New Empire',
        itemIds:['tt17220216','tt5034838','tt14539740'],
      },
    ],
  },

  // ===========================================================================
  // 15. THE CONJURING UNIVERSE (10 films · 3 milestones + Grand)
  // ===========================================================================
  {
    id:'conjuring',
    category:'universe',
    crest:'conjuring',
    title:'The Conjuring Universe',
    achievementName:'Demonologist',
    subtitle:'The Nun, Annabelle & Ed and Lorraine Warren’s complete supernatural timeline',
    era:'2013 – 2025',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt5814060','The Nun','The Nun',2018,96,'5.4',['Horror','Mystery','Thriller'],220,5),
      movie('tt5140878','Annabelle: Creation','Annabelle: Creation',2017,109,'6.5',['Horror','Mystery','Thriller'],26,4),
      movie('tt10160976','The Nun II','The Nun II',2023,110,'5.6',['Horror','Mystery','Thriller'],216,9),
      movie('tt3322940','Annabelle','Annabelle',2014,99,'5.5',['Horror','Mystery','Thriller'],14,2),
      movie('tt1457767','The Conjuring','The Conjuring',2013,112,'7.5',['Horror','Mystery','Thriller'],208,1),
      movie('tt8350360','Annabelle Comes Home','Annabelle Comes Home',2019,106,'5.9',['Horror','Mystery','Thriller'],32,6),
      movie('tt4913966','The Curse of La Llorona','Curse of La Llorona',2019,93,'5.3',['Horror','Mystery','Thriller'],202,7),
      movie('tt3065204','The Conjuring 2','The Conjuring 2',2016,134,'7.3',['Horror','Mystery','Thriller'],214,3),
      movie('tt7069210','The Conjuring: The Devil Made Me Do It','Devil Made Me Do It',2021,112,'6.2',['Horror','Mystery','Thriller'],352,8),
      movie('tt22898462','The Conjuring: Last Rites','Last Rites',2025,135,'6.2',['Horror','Mystery','Thriller'],358,10),
    ],
    subAchievements:[
      {
        id:'conj-warrens',crest:'conjuring',title:'The Warren Case Files',achievementName:'Artifact Room Keeper',
        subtitle:'All 4 main Conjuring films',
        itemIds:['tt1457767','tt3065204','tt7069210','tt22898462'],
      },
      {
        id:'conj-annabelle',crest:'conjuring',title:'Annabelle Trilogy',achievementName:'Miss Me?',
        subtitle:'Annabelle: Creation, Annabelle & Annabelle Comes Home',
        itemIds:['tt5140878','tt3322940','tt8350360'],
      },
      {
        id:'conj-spirits',crest:'conjuring',title:'Valak & Dark Spirits',achievementName:'Saint Carta',
        subtitle:'The Nun, The Nun II & The Curse of La Llorona',
        itemIds:['tt5814060','tt10160976','tt4913966'],
      },
    ],
  },

  // ===========================================================================
  // 16. THE WALKING DEAD UNIVERSE (6 series · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'walking-dead',
    category:'universe',
    crest:'zombie',
    title:'The Walking Dead Universe',
    achievementName:'We Are the Walking Dead',
    subtitle:'The complete apocalypse saga from Atlanta to Dead City, Daryl Dixon & Rick’s return',
    era:'2010 – 2026',
    items:[
      tvSeries('tt1520211','The Walking Dead','The Walking Dead',2010,45,177,'8.1',['Drama','Horror','Thriller'],34),
      tvSeries('tt3743822','Fear the Walking Dead','Fear the Walking Dead',2015,44,113,'6.7',['Drama','Horror','Science Fiction'],24),
      tvSeries('tt10148174','The Walking Dead: World Beyond','World Beyond',2020,45,20,'4.6',['Drama','Horror'],168),
      tvSeries('tt18546730','The Walking Dead: Dead City','Dead City',2023,46,22,'7.0',['Action','Adventure','Drama'],212),
      tvSeries('tt13062500','The Walking Dead: Daryl Dixon','Daryl Dixon',2023,47,27,'7.5',['Drama','Horror'],206),
      tvSeries('tt9859436','The Walking Dead: The Ones Who Live','The Ones Who Live',2024,60,6,'7.7',['Drama','Horror','Thriller'],356),
    ],
    subAchievements:[
      {
        id:'twd-original',crest:'zombie',title:'The Survivors Era',achievementName:'Alexandria Defender',
        subtitle:'The Walking Dead, Fear the Walking Dead & World Beyond',
        itemIds:['tt1520211','tt3743822','tt10148174'],
      },
      {
        id:'twd-spinoffs',crest:'zombie',title:'New Frontiers',achievementName:'The Ones Who Live',
        subtitle:'Dead City, Daryl Dixon & The Ones Who Live',
        itemIds:['tt18546730','tt13062500','tt9859436'],
      },
    ],
  },

  // ===========================================================================
  // 17. THE BOYS UNIVERSE (3 series · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'the-boys',
    category:'universe',
    crest:'boys',
    title:'The Boys Universe',
    achievementName:'Diabolical',
    subtitle:'The Boys, Diabolical & Gen V — every corrupt Supe showdown in order',
    era:'2019 – 2026',
    items:[
      tvSeries('tt1190634','The Boys','The Boys',2019,60,40,'8.5',['Action','Comedy','Crime'],354),
      tvSeries('tt16350094','The Boys Presents: Diabolical','Diabolical',2022,14,8,'6.8',['Action','Adventure','Animation'],38),
      tvSeries('tt13159924','Gen V','Gen V',2023,50,16,'7.6',['Action','Adventure','Comedy'],214),
    ],
    subAchievements:[
      {
        id:'boys-main',crest:'boys',title:'Vought & The Seven',achievementName:'Compound V',
        subtitle:'The Boys main series',
        itemIds:['tt1190634'],
      },
      {
        id:'boys-campus',crest:'boys',title:'Godolkin & Diabolical',achievementName:'Top of the Class',
        subtitle:'Diabolical & Gen V',
        itemIds:['tt16350094','tt13159924'],
      },
    ],
  },

  // ===========================================================================
  // 18. YELLOWSTONE UNIVERSE (3 series · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'yellowstone',
    category:'universe',
    crest:'ranch',
    title:'Yellowstone Universe',
    achievementName:'Dutton Ranch',
    subtitle:'Generations of the Dutton family from the 1883 trail through 1923 and modern Montana',
    era:'2018 – 2025',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      tvSeries('tt13991232','1883','1883',2021,60,10,'8.6',['Drama','Western'],34,2),
      tvSeries('tt18335752','1923','1923',2022,60,15,'8.3',['Drama','Western'],28,3),
      tvSeries('tt4236770','Yellowstone','Yellowstone',2018,60,53,'8.6',['Drama','Western'],40,1),
    ],
    subAchievements:[
      {
        id:'ys-origins',crest:'ranch',title:'Dutton Origins',achievementName:'Frontier Pioneer',
        subtitle:'1883 & 1923',
        itemIds:['tt13991232','tt18335752'],
      },
      {
        id:'ys-modern',crest:'ranch',title:'Modern Montana',achievementName:'Branded for Life',
        subtitle:'All 5 seasons of Yellowstone',
        itemIds:['tt4236770'],
      },
    ],
  },

  // ===========================================================================
  // 19. TERMINATOR (7 titles · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'terminator',
    category:'universe',
    crest:'terminator',
    title:'Terminator',
    achievementName:'No Fate',
    subtitle:'From Skynet’s 1984 arrival through Judgment Day, Dark Fate & Terminator Zero',
    era:'1984 – 2024',
    items:[
      movie('tt0088247','The Terminator','The Terminator',1984,107,'8.1',['Action','Adventure','Science Fiction'],214),
      movie('tt0103064','Terminator 2: Judgment Day','Terminator 2',1991,137,'8.6',['Action','Adventure','Science Fiction'],206),
      movie('tt0181852','Terminator 3: Rise of the Machines','Rise of the Machines',2003,109,'6.3',['Action','Science Fiction'],24),
      movie('tt0438488','Terminator Salvation','Salvation',2009,115,'6.5',['Action','Adventure','Science Fiction'],32),
      movie('tt1340138','Terminator Genisys','Genisys',2015,126,'6.3',['Action','Adventure','Science Fiction'],218),
      movie('tt6450804','Terminator: Dark Fate','Dark Fate',2019,128,'6.2',['Action','Adventure','Science Fiction'],16),
      tvSeries('tt14153236','Terminator Zero','Terminator Zero',2024,28,8,'6.9',['Action','Adventure','Animation'],356),
    ],
    subAchievements:[
      {
        id:'term-cameron',crest:'terminator',title:'Cameron Classics (1–2)',achievementName:'I’ll Be Back',
        subtitle:'The Terminator & Terminator 2: Judgment Day',
        itemIds:['tt0088247','tt0103064'],
      },
      {
        id:'term-future',crest:'terminator',title:'Resistance & Future Wars',achievementName:'Judgment Day Survivor',
        subtitle:'T3, Salvation, Genisys, Dark Fate & Terminator Zero',
        itemIds:['tt0181852','tt0438488','tt1340138','tt6450804','tt14153236'],
      },
    ],
  },

  // ===========================================================================
  // 20. PREDATOR (7 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'predator',
    category:'universe',
    crest:'predator',
    title:'Predator',
    achievementName:'Apex Hunter',
    subtitle:'Prey, Killer of Killers, Predator 1–4 & Badlands across three centuries of the hunt',
    era:'1987 – 2025',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt11866324','Prey','Prey',2022,100,'7.1',['Action','Adventure','Horror'],152,5),
      movie('tt36463894','Predator: Killer of Killers','Killer of Killers',2025,85,'7.4',['Action','Adventure','Animation'],18,6),
      movie('tt0093773','Predator','Predator',1987,107,'7.8',['Action','Adventure','Horror'],142,1),
      movie('tt0100403','Predator 2','Predator 2',1990,108,'6.3',['Action','Horror','Science Fiction'],26,2),
      movie('tt1424381','Predators','Predators',2010,107,'6.4',['Action','Adventure','Science Fiction'],148,3),
      movie('tt3829266','The Predator','The Predator',2018,107,'5.3',['Action','Adventure','Science Fiction'],208,4),
      movie('tt31227572','Predator: Badlands','Badlands',2025,107,'7.2',['Action','Adventure','Science Fiction'],32,7),
    ],
    subAchievements:[
      {
        id:'pred-classic',crest:'predator',title:'The Classic Hunt',achievementName:'Get to the Choppa',
        subtitle:'Predator, Predator 2, Predators & The Predator',
        itemIds:['tt0093773','tt0100403','tt1424381','tt3829266'],
      },
      {
        id:'pred-modern',crest:'predator',title:'New Yautja Era',achievementName:'Blooded Warrior',
        subtitle:'Prey, Predator: Killer of Killers & Predator: Badlands',
        itemIds:['tt11866324','tt36463894','tt31227572'],
      },
    ],
  },

  // ===========================================================================
  // 21. THE HUNGER GAMES (5 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'hunger-games',
    category:'saga',
    crest:'mockingjay',
    title:'The Hunger Games',
    achievementName:'The Mockingjay',
    subtitle:'The Ballad of Songbirds & Snakes and Katniss Everdeen’s complete Panem rebellion',
    era:'2012 – 2023',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt10545296','The Hunger Games: The Ballad of Songbirds & Snakes','Songbirds & Snakes',2023,157,'6.6',['Action','Adventure','Science Fiction'],42,5),
      movie('tt1392170','The Hunger Games','The Hunger Games',2012,142,'7.2',['Action','Adventure','Science Fiction'],28,1),
      movie('tt1951264','The Hunger Games: Catching Fire','Catching Fire',2013,146,'7.5',['Action','Adventure','Romance'],20,2),
      movie('tt1951265','The Hunger Games: Mockingjay - Part 1','Mockingjay Part 1',2014,123,'6.6',['Action','Adventure','Science Fiction'],14,3),
      movie('tt1951266','The Hunger Games: Mockingjay - Part 2','Mockingjay Part 2',2015,137,'6.6',['Action','Adventure','Science Fiction'],358,4),
    ],
    subAchievements:[
      {
        id:'hg-katniss',crest:'mockingjay',title:'Katniss Everdeen Saga (1–4)',achievementName:'Girl on Fire',
        subtitle:'The Hunger Games, Catching Fire & Mockingjay Parts 1–2',
        itemIds:['tt1392170','tt1951264','tt1951265','tt1951266'],
      },
    ],
  },

  // ===========================================================================
  // 22. DIVERGENT (3 films · Grand)
  // ===========================================================================
  {
    id:'divergent',
    category:'saga',
    crest:'faction',
    title:'Divergent',
    achievementName:'Dauntless',
    subtitle:'Tris Prior’s complete faction trilogy: Divergent, Insurgent & Allegiant',
    era:'2014 – 2016',
    items:[
      movie('tt1840309','Divergent','Divergent',2014,139,'6.6',['Action','Adventure','Drama'],214),
      movie('tt2908446','The Divergent Series: Insurgent','Insurgent',2015,119,'6.2',['Action','Adventure','Romance'],206),
      movie('tt3410834','The Divergent Series: Allegiant','Allegiant',2016,120,'5.7',['Action','Adventure','Fantasy'],24),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 23. THE MAZE RUNNER (3 films · Grand)
  // ===========================================================================
  {
    id:'maze-runner',
    category:'saga',
    crest:'maze',
    title:'The Maze Runner',
    achievementName:'Glader Runner',
    subtitle:'Escape the Glade, survive the Scorch, and face WCKD in order',
    era:'2014 – 2018',
    items:[
      movie('tt1790864','The Maze Runner','The Maze Runner',2014,113,'6.8',['Action','Mystery','Science Fiction'],148),
      movie('tt4046784','Maze Runner: The Scorch Trials','The Scorch Trials',2015,131,'6.3',['Action','Adventure','Science Fiction'],32),
      movie('tt4500922','Maze Runner: The Death Cure','The Death Cure',2018,143,'6.3',['Action','Adventure','Science Fiction'],208),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 24. THE TWILIGHT SAGA (5 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'twilight',
    category:'saga',
    crest:'fang',
    title:'The Twilight Saga',
    achievementName:'Forever Eternal',
    subtitle:'All 5 chapters of Bella, Edward & Forks from Twilight through Breaking Dawn',
    era:'2008 – 2012',
    items:[
      movie('tt1099212','Twilight','Twilight',2008,122,'5.4',['Drama','Fantasy','Romance'],204),
      movie('tt1259571','The Twilight Saga: New Moon','New Moon',2009,130,'4.8',['Adventure','Drama','Fantasy'],32),
      movie('tt1325004','The Twilight Saga: Eclipse','Eclipse',2010,124,'5.1',['Action','Adventure','Drama'],216),
      movie('tt1324999','The Twilight Saga: Breaking Dawn - Part 1','Breaking Dawn Pt. 1',2011,117,'5.0',['Adventure','Drama','Fantasy'],28),
      movie('tt1673434','The Twilight Saga: Breaking Dawn - Part 2','Breaking Dawn Pt. 2',2012,115,'5.6',['Adventure','Drama','Fantasy'],352),
    ],
    subAchievements:[
      {
        id:'twi-forks',crest:'fang',title:'The Forks Trilogy',achievementName:'Cullen Coven',
        subtitle:'Twilight, New Moon & Eclipse',
        itemIds:['tt1099212','tt1259571','tt1325004'],
      },
      {
        id:'twi-dawn',crest:'fang',title:'Breaking Dawn Finale',achievementName:'Volturi Stand',
        subtitle:'Breaking Dawn Parts 1 & 2',
        itemIds:['tt1324999','tt1673434'],
      },
    ],
  },

  // ===========================================================================
  // 25. THE CHRONICLES OF NARNIA (3 films · Grand)
  // ===========================================================================
  {
    id:'narnia',
    category:'saga',
    crest:'narnia',
    title:'The Chronicles of Narnia',
    achievementName:'Monarch of Narnia',
    subtitle:'Step through the wardrobe across all 3 Pevensie adventures in order',
    era:'2005 – 2010',
    items:[
      movie('tt0363771','The Chronicles of Narnia: The Lion, the Witch and the Wardrobe','Lion, Witch & Wardrobe',2005,143,'6.9',['Adventure','Family','Fantasy'],212),
      movie('tt0499448','The Chronicles of Narnia: Prince Caspian','Prince Caspian',2008,150,'6.5',['Action','Adventure','Family'],36),
      movie('tt0980970','The Chronicles of Narnia: The Voyage of the Dawn Treader','Dawn Treader',2010,113,'6.3',['Adventure','Family','Fantasy'],202),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 26. AVATAR (3 films · Grand)
  // ===========================================================================
  {
    id:'avatar',
    category:'saga',
    crest:'pandora',
    title:'Avatar',
    achievementName:'Toruk Makto',
    subtitle:'James Cameron’s Pandora epic from the Omatikaya forest to the seas and ash',
    era:'2009 – 2025',
    items:[
      movie('tt0499549','Avatar','Avatar',2009,162,'7.9',['Action','Adventure','Fantasy'],200),
      movie('tt1630029','Avatar: The Way of Water','The Way of Water',2022,192,'7.5',['Action','Adventure','Fantasy'],194),
      movie('tt1757678','Avatar: Fire and Ash','Fire and Ash',2025,197,'7.2',['Action','Adventure','Drama'],14),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 27. JAMES BOND 007 (25 films · 5 era milestones + Grand)
  // ===========================================================================
  {
    id:'james-bond',
    category:'saga',
    crest:'bond',
    title:'James Bond (007)',
    achievementName:'Licensed to Kill',
    subtitle:'All 25 official James Bond films across every era from Dr. No to No Time to Die',
    era:'1962 – 2021',
    items:[
      movie('tt0055928','Dr. No','Dr. No',1962,110,'7.2',['Action','Adventure','Thriller'],208),
      movie('tt0057076','From Russia with Love','From Russia with Love',1963,115,'7.3',['Action','Adventure','Thriller'],356),
      movie('tt0058150','Goldfinger','Goldfinger',1964,110,'7.7',['Action','Adventure','Thriller'],44),
      movie('tt0059800','Thunderball','Thunderball',1965,130,'6.9',['Action','Adventure','Thriller'],202),
      movie('tt0062512','You Only Live Twice','You Only Live Twice',1967,117,'6.8',['Action','Adventure','Thriller'],24),
      movie('tt0064757','On Her Majesty’s Secret Service','On Her Majesty’s Secret Service',1969,142,'6.7',['Action','Adventure','Thriller'],216),
      movie('tt0066995','Diamonds Are Forever','Diamonds Are Forever',1971,120,'6.5',['Action','Adventure','Thriller'],276),
      movie('tt0070328','Live and Let Die','Live and Let Die',1973,121,'6.7',['Action','Adventure','Thriller'],28),
      movie('tt0071807','The Man with the Golden Gun','Man with the Golden Gun',1974,125,'6.7',['Action','Adventure','Thriller'],42),
      movie('tt0076752','The Spy Who Loved Me','The Spy Who Loved Me',1977,125,'7.0',['Action','Adventure','Thriller'],214),
      movie('tt0079574','Moonraker','Moonraker',1979,126,'6.3',['Action','Adventure','Science Fiction'],224),
      movie('tt0082398','For Your Eyes Only','For Your Eyes Only',1981,127,'6.7',['Action','Adventure','Thriller'],204),
      movie('tt0086034','Octopussy','Octopussy',1983,131,'6.5',['Action','Adventure','Thriller'],352),
      movie('tt0090264','A View to a Kill','A View to a Kill',1985,131,'6.3',['Action','Adventure','Thriller'],218),
      movie('tt0093428','The Living Daylights','The Living Daylights',1987,130,'6.7',['Action','Adventure','Thriller'],212),
      movie('tt0097742','Licence to Kill','Licence to Kill',1989,133,'6.7',['Action','Adventure','Thriller'],14),
      movie('tt0113189','GoldenEye','GoldenEye',1995,130,'7.2',['Action','Adventure','Thriller'],40),
      movie('tt0120347','Tomorrow Never Dies','Tomorrow Never Dies',1997,119,'6.5',['Action','Adventure','Thriller'],206),
      movie('tt0143145','The World Is Not Enough','The World Is Not Enough',1999,128,'6.4',['Action','Adventure','Thriller'],20),
      movie('tt0246460','Die Another Day','Die Another Day',2002,133,'6.1',['Action','Adventure','Thriller'],200),
      movie('tt0381061','Casino Royale','Casino Royale',2006,144,'8.0',['Action','Adventure','Thriller'],214),
      movie('tt0830515','Quantum of Solace','Quantum of Solace',2008,106,'6.5',['Action','Adventure','Mystery'],30),
      movie('tt1074638','Skyfall','Skyfall',2012,143,'7.8',['Action','Adventure','Thriller'],212),
      movie('tt2379713','Spectre','Spectre',2015,148,'6.8',['Action','Adventure','Thriller'],24),
      movie('tt2382320','No Time to Die','No Time to Die',2021,163,'7.3',['Action','Adventure','Thriller'],206),
    ],
    subAchievements:[
      {
        id:'bond-connery',crest:'bond',title:'Connery & Lazenby Era',achievementName:'Shaken, Not Stirred',
        subtitle:'Dr. No through Diamonds Are Forever (1962–1971)',
        itemIds:['tt0055928','tt0057076','tt0058150','tt0059800','tt0062512','tt0064757','tt0066995'],
      },
      {
        id:'bond-moore',crest:'bond',title:'Roger Moore Era',achievementName:'The Spy Who Loved Me',
        subtitle:'Live and Let Die through A View to a Kill (1973–1985)',
        itemIds:['tt0070328','tt0071807','tt0076752','tt0079574','tt0082398','tt0086034','tt0090264'],
      },
      {
        id:'bond-dalton',crest:'bond',title:'Timothy Dalton Era',achievementName:'Living Daylights',
        subtitle:'The Living Daylights & Licence to Kill (1987–1989)',
        itemIds:['tt0093428','tt0097742'],
      },
      {
        id:'bond-brosnan',crest:'bond',title:'Pierce Brosnan Era',achievementName:'GoldenEye',
        subtitle:'GoldenEye through Die Another Day (1995–2002)',
        itemIds:['tt0113189','tt0120347','tt0143145','tt0246460'],
      },
      {
        id:'bond-craig',crest:'bond',title:'Daniel Craig Saga',achievementName:'Double-O Status',
        subtitle:'Casino Royale through No Time to Die (2006–2021)',
        itemIds:['tt0381061','tt0830515','tt1074638','tt2379713','tt2382320'],
      },
    ],
  },

  // ===========================================================================
  // 15. MISSION: IMPOSSIBLE (8 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'mission-impossible',
    category:'saga',
    crest:'mission',
    title:'Mission: Impossible',
    achievementName:'Mission Accomplished',
    subtitle:'All 8 Ethan Hunt IMF missions from 1996 through The Final Reckoning',
    era:'1996 – 2025',
    items:[
      movie('tt0117060','Mission: Impossible','Mission: Impossible',1996,110,'7.2',['Action','Adventure','Thriller'],212),
      movie('tt0120755','Mission: Impossible II','M:I-2',2000,123,'6.1',['Action','Adventure','Thriller'],16),
      movie('tt0317919','Mission: Impossible III','M:I-3',2006,126,'6.9',['Action','Adventure','Thriller'],24),
      movie('tt1229238','Mission: Impossible - Ghost Protocol','Ghost Protocol',2011,132,'7.4',['Action','Adventure','Thriller'],32),
      movie('tt2381249','Mission: Impossible - Rogue Nation','Rogue Nation',2015,131,'7.4',['Action','Adventure','Thriller'],208),
      movie('tt4912910','Mission: Impossible - Fallout','Fallout',2018,147,'7.7',['Action','Adventure','Thriller'],216),
      movie('tt9603212','Mission: Impossible - Dead Reckoning Part One','Dead Reckoning',2023,163,'7.6',['Action','Adventure','Thriller'],356),
      movie('tt9603208','Mission: Impossible - The Final Reckoning','The Final Reckoning',2025,169,'7.1',['Action','Adventure','Thriller'],210),
    ],
    subAchievements:[
      {
        id:'mi-classic',crest:'mission',title:'Classic IMF Missions (1–4)',achievementName:'Ghost Protocol',
        subtitle:'Mission: Impossible 1 through Ghost Protocol',
        itemIds:['tt0117060','tt0120755','tt0317919','tt1229238'],
      },
      {
        id:'mi-modern',crest:'mission',title:'Syndicate & Entity Arc (5–8)',achievementName:'Should You Choose to Accept',
        subtitle:'Rogue Nation, Fallout, Dead Reckoning & Final Reckoning',
        itemIds:['tt2381249','tt4912910','tt9603212','tt9603208'],
      },
    ],
  },

  // ===========================================================================
  // 16. FAST & FURIOUS (11 films · 3 milestones + Grand)
  // ===========================================================================
  {
    id:'fast-furious',
    category:'saga',
    crest:'wheel',
    title:'Fast & Furious',
    achievementName:'Family First',
    subtitle:'All 10 Fast Saga films plus Hobbs & Shaw (with Tokyo Drift in chronological order)',
    era:'2001 – 2023',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt0232500','The Fast and the Furious','The Fast and the Furious',2001,106,'6.8',['Action','Crime','Thriller'],24,1),
      movie('tt0322259','2 Fast 2 Furious','2 Fast 2 Furious',2003,107,'6.0',['Action','Crime','Thriller'],204,2),
      movie('tt1013752','Fast & Furious','Fast & Furious',2009,107,'6.5',['Action','Thriller'],32,4),
      movie('tt1596343','Fast Five','Fast Five',2011,130,'7.3',['Action','Crime','Thriller'],36,5),
      movie('tt1905041','Fast & Furious 6','Fast & Furious 6',2013,130,'7.0',['Action','Thriller'],212,6),
      movie('tt0463985','The Fast and the Furious: Tokyo Drift','Tokyo Drift',2006,104,'6.1',['Action','Crime','Thriller'],20,3),
      movie('tt2820852','Furious 7','Furious 7',2015,137,'7.1',['Action','Adventure','Thriller'],38,7),
      movie('tt4630562','The Fate of the Furious','Fate of the Furious',2017,136,'6.6',['Action','Crime','Thriller'],210,8),
      movie('tt6806448','Fast & Furious Presents: Hobbs & Shaw','Hobbs & Shaw',2019,137,'6.4',['Action','Adventure','Comedy'],206,9),
      movie('tt5433138','F9: The Fast Saga','F9: The Fast Saga',2021,143,'5.2',['Action','Crime','Thriller'],28,10),
      movie('tt5433140','Fast X','Fast X',2023,141,'5.7',['Action','Adventure','Crime'],16,11),
    ],
    subAchievements:[
      {
        id:'ff-street',crest:'wheel',title:'Street Racing Roots',achievementName:'Quarter Mile at a Time',
        subtitle:'Fast 1, 2 Fast 2 Furious & Tokyo Drift',
        itemIds:['tt0232500','tt0322259','tt0463985'],
      },
      {
        id:'ff-heist',crest:'wheel',title:'The Heist Era',achievementName:'Rio Vault',
        subtitle:'Fast & Furious, Fast Five, Fast 6 & Furious 7',
        itemIds:['tt1013752','tt1596343','tt1905041','tt2820852'],
      },
      {
        id:'ff-global',crest:'wheel',title:'Global Fast Saga',achievementName:'Ride or Die',
        subtitle:'Fate of the Furious, Hobbs & Shaw, F9 & Fast X',
        itemIds:['tt4630562','tt6806448','tt5433138','tt5433140'],
      },
    ],
  },

  // ===========================================================================
  // 17. PIRATES OF THE CARIBBEAN (5 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'pirates',
    category:'saga',
    crest:'pirate',
    title:'Pirates of the Caribbean',
    achievementName:'Captain Jack Sparrow',
    subtitle:'All 5 high-seas voyages of the Black Pearl in order',
    era:'2003 – 2017',
    items:[
      movie('tt0325980','Pirates of the Caribbean: The Curse of the Black Pearl','Curse of the Black Pearl',2003,143,'8.1',['Action','Adventure','Fantasy'],28),
      movie('tt0383574','Pirates of the Caribbean: Dead Man’s Chest','Dead Man’s Chest',2006,151,'7.4',['Action','Adventure','Fantasy'],202),
      movie('tt0449088','Pirates of the Caribbean: At World’s End','At World’s End',2007,169,'7.2',['Action','Adventure','Fantasy'],214),
      movie('tt1298650','Pirates of the Caribbean: On Stranger Tides','On Stranger Tides',2011,136,'6.6',['Action','Adventure','Fantasy'],34),
      movie('tt1790809','Pirates of the Caribbean: Dead Men Tell No Tales','Dead Men Tell No Tales',2017,129,'6.5',['Action','Adventure','Fantasy'],206),
    ],
    subAchievements:[
      {
        id:'potc-trilogy',crest:'pirate',title:'The Black Pearl Trilogy',achievementName:'Savvy?',
        subtitle:'Black Pearl, Dead Man’s Chest & At World’s End',
        itemIds:['tt0325980','tt0383574','tt0449088'],
      },
      {
        id:'potc-later',crest:'pirate',title:'New Voyages',achievementName:'Dead Men Tell No Tales',
        subtitle:'On Stranger Tides & Dead Men Tell No Tales',
        itemIds:['tt1298650','tt1790809'],
      },
    ],
  },

  // ===========================================================================
  // 18. THE MATRIX (4 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'matrix',
    category:'saga',
    crest:'matrix',
    title:'The Matrix',
    achievementName:'The One',
    subtitle:'Take the red pill through all 4 Matrix films in order',
    era:'1999 – 2021',
    items:[
      movie('tt0133093','The Matrix','The Matrix',1999,136,'8.7',['Action','Science Fiction'],142),
      movie('tt0234215','The Matrix Reloaded','Reloaded',2003,138,'7.2',['Action','Science Fiction'],146),
      movie('tt0242653','The Matrix Revolutions','Revolutions',2003,129,'6.8',['Action','Science Fiction'],140),
      movie('tt10838180','The Matrix Resurrections','Resurrections',2021,148,'5.6',['Action','Science Fiction'],150),
    ],
    subAchievements:[
      {
        id:'matrix-trilogy',crest:'matrix',title:'The Original Trilogy',achievementName:'Follow the White Rabbit',
        subtitle:'The Matrix, Reloaded & Revolutions',
        itemIds:['tt0133093','tt0234215','tt0242653'],
      },
    ],
  },

  // ===========================================================================
  // 19. THE GODFATHER (3 films · Grand)
  // ===========================================================================
  {
    id:'godfather',
    category:'saga',
    crest:'rose',
    title:'The Godfather',
    achievementName:'The Don',
    subtitle:'Francis Ford Coppola’s complete Corleone family trilogy',
    era:'1972 – 1990',
    items:[
      movie('tt0068646','The Godfather','The Godfather',1972,175,'9.2',['Crime','Drama'],26),
      movie('tt0071562','The Godfather Part II','Part II',1974,202,'9.0',['Crime','Drama'],32),
      movie('tt0099674','The Godfather Part III','Part III',1990,162,'7.5',['Crime','Drama'],18),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 20. TOY STORY (5 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'toy-story',
    category:'saga',
    crest:'toystory',
    title:'Toy Story',
    achievementName:'To Infinity and Beyond',
    subtitle:'Every Pixar Toy Story adventure from Andy’s room to Toy Story 5',
    era:'1995 – 2026',
    items:[
      movie('tt0114709','Toy Story','Toy Story',1995,81,'8.3',['Adventure','Animation','Comedy'],206),
      movie('tt0120363','Toy Story 2','Toy Story 2',1999,92,'7.9',['Adventure','Animation','Comedy'],34),
      movie('tt0435761','Toy Story 3','Toy Story 3',2010,103,'8.3',['Adventure','Animation','Comedy'],14),
      movie('tt1979376','Toy Story 4','Toy Story 4',2019,100,'7.6',['Adventure','Animation','Comedy'],214),
      movie('tt29355505','Toy Story 5','Toy Story 5',2026,102,'7.3',['Adventure','Animation','Comedy'],202),
    ],
    subAchievements:[
      {
        id:'ts-trilogy',crest:'toystory',title:'Andy’s Room Trilogy (1–3)',achievementName:'You’ve Got a Friend in Me',
        subtitle:'Toy Story 1, 2 & 3',
        itemIds:['tt0114709','tt0120363','tt0435761'],
      },
      {
        id:'ts-new',crest:'toystory',title:'New Adventures (4–5)',achievementName:'Bonnie’s Toys',
        subtitle:'Toy Story 4 & Toy Story 5',
        itemIds:['tt1979376','tt29355505'],
      },
    ],
  },

  // ===========================================================================
  // 21. STUDIO GHIBLI — HAYAO MIYAZAKI (11 films · 3 milestones + Grand)
  // ===========================================================================
  {
    id:'ghibli',
    category:'saga',
    crest:'ghibli',
    title:'Studio Ghibli (Miyazaki)',
    achievementName:'Master of Animation',
    subtitle:'All 11 Studio Ghibli feature films directed by Hayao Miyazaki in order',
    era:'1984 – 2023',
    items:[
      movie('tt0087544','Nausicaä of the Valley of the Wind','Nausicaä',1984,117,'8.0',['Adventure','Animation','Science Fiction'],204),
      movie('tt0092067','Castle in the Sky','Castle in the Sky',1986,124,'8.0',['Adventure','Animation','Family'],208),
      movie('tt0096283','My Neighbor Totoro','My Neighbor Totoro',1988,86,'8.1',['Adventure','Animation','Comedy'],142),
      movie('tt0097814','Kiki’s Delivery Service','Kiki’s Delivery Service',1989,103,'7.8',['Animation','Family','Fantasy'],214),
      movie('tt0104652','Porco Rosso','Porco Rosso',1992,94,'7.7',['Adventure','Animation','Comedy'],356),
      movie('tt0119698','Princess Mononoke','Princess Mononoke',1997,133,'8.3',['Adventure','Animation','Fantasy'],152),
      movie('tt0245429','Spirited Away','Spirited Away',2001,124,'8.6',['Adventure','Animation','Family'],350),
      movie('tt0347149','Howl’s Moving Castle','Howl’s Moving Castle',2004,119,'8.2',['Adventure','Animation','Family'],216),
      movie('tt0876563','Ponyo','Ponyo',2008,101,'7.6',['Adventure','Animation','Comedy'],200),
      movie('tt2013293','The Wind Rises','The Wind Rises',2013,126,'7.8',['Animation','Biography','Drama'],206),
      movie('tt6587046','The Boy and the Heron','The Boy and the Heron',2023,124,'7.3',['Adventure','Animation','Drama'],218),
    ],
    subAchievements:[
      {
        id:'ghibli-early',crest:'ghibli',title:'Early Flights (1984–1992)',achievementName:'Skyward Dreamer',
        subtitle:'Nausicaä, Castle in the Sky, Totoro, Kiki & Porco Rosso',
        itemIds:['tt0087544','tt0092067','tt0096283','tt0097814','tt0104652'],
      },
      {
        id:'ghibli-golden',crest:'ghibli',title:'Golden Age Masterpieces',achievementName:'Spirit Realm',
        subtitle:'Princess Mononoke, Spirited Away & Howl’s Moving Castle',
        itemIds:['tt0119698','tt0245429','tt0347149'],
      },
      {
        id:'ghibli-late',crest:'ghibli',title:'Late Reflections (2008–2023)',achievementName:'How Do You Live?',
        subtitle:'Ponyo, The Wind Rises & The Boy and the Heron',
        itemIds:['tt0876563','tt2013293','tt6587046'],
      },
    ],
  },

  // ===========================================================================
  // 35. INDIANA JONES (5 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'indiana-jones',
    category:'saga',
    crest:'fedora',
    title:'Indiana Jones',
    achievementName:'Fortune and Glory',
    subtitle:'All 5 globetrotting Indy expeditions from Temple of Doom through Dial of Destiny',
    era:'1981 – 2023',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt0087469','Indiana Jones and the Temple of Doom','Temple of Doom',1984,118,'7.5',['Action','Adventure'],22,2),
      movie('tt0082971','Raiders of the Lost Ark','Raiders of the Lost Ark',1981,115,'8.4',['Adventure'],34,1),
      movie('tt0097576','Indiana Jones and the Last Crusade','The Last Crusade',1989,127,'8.2',['Adventure'],38,3),
      movie('tt0367882','Indiana Jones and the Kingdom of the Crystal Skull','Crystal Skull',2008,122,'6.2',['Action','Adventure'],30,4),
      movie('tt1462764','Indiana Jones and the Dial of Destiny','Dial of Destiny',2023,154,'6.5',['Action','Adventure','Science Fiction'],212,5),
    ],
    subAchievements:[
      {
        id:'indy-classic',crest:'fedora',title:'The Classic Trilogy',achievementName:'It Belongs in a Museum',
        subtitle:'Raiders, Temple of Doom & The Last Crusade',
        itemIds:['tt0087469','tt0082971','tt0097576'],
      },
      {
        id:'indy-later',crest:'fedora',title:'Later Expeditions',achievementName:'Archaeologist’s Legacy',
        subtitle:'Kingdom of the Crystal Skull & Dial of Destiny',
        itemIds:['tt0367882','tt1462764'],
      },
    ],
  },

  // ===========================================================================
  // 36. BACK TO THE FUTURE (3 films · Grand)
  // ===========================================================================
  {
    id:'back-to-the-future',
    category:'saga',
    crest:'delorean',
    title:'Back to the Future',
    achievementName:'1.21 Gigawatts',
    subtitle:'Marty McFly & Doc Brown’s complete DeLorean time-travel trilogy',
    era:'1985 – 1990',
    items:[
      movie('tt0088763','Back to the Future','Back to the Future',1985,116,'8.5',['Adventure','Comedy','Science Fiction'],204),
      movie('tt0096874','Back to the Future Part II','Part II',1989,108,'7.8',['Adventure','Comedy','Science Fiction'],32),
      movie('tt0099088','Back to the Future Part III','Part III',1990,118,'7.5',['Adventure','Comedy','Science Fiction'],24),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 37. TRANSFORMERS (8 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'transformers',
    category:'saga',
    crest:'autobot',
    title:'Transformers',
    achievementName:'Autobots, Roll Out',
    subtitle:'From Transformers One on Cybertron through Bumblebee and the Earth Wars',
    era:'2007 – 2024',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt8864596','Transformers One','Transformers One',2024,104,'7.6',['Action','Adventure','Animation'],38,8),
      movie('tt4701182','Bumblebee','Bumblebee',2018,114,'6.7',['Action','Adventure','Science Fiction'],46,6),
      movie('tt5090568','Transformers: Rise of the Beasts','Rise of the Beasts',2023,127,'6.0',['Action','Adventure','Science Fiction'],26,7),
      movie('tt0418279','Transformers','Transformers',2007,144,'7.1',['Action','Adventure','Science Fiction'],214,1),
      movie('tt1055369','Transformers: Revenge of the Fallen','Revenge of the Fallen',2009,149,'6.0',['Action','Adventure','Science Fiction'],22,2),
      movie('tt1399103','Transformers: Dark of the Moon','Dark of the Moon',2011,154,'6.2',['Action','Adventure','Comedy'],208,3),
      movie('tt2109248','Transformers: Age of Extinction','Age of Extinction',2014,165,'5.6',['Action','Adventure','Comedy'],200,4),
      movie('tt3371366','Transformers: The Last Knight','The Last Knight',2017,154,'5.2',['Action','Adventure','Comedy'],224,5),
    ],
    subAchievements:[
      {
        id:'tf-cybertron',crest:'autobot',title:'Cybertron & Reboot Era',achievementName:'Till All Are One',
        subtitle:'Transformers One, Bumblebee & Rise of the Beasts',
        itemIds:['tt8864596','tt4701182','tt5090568'],
      },
      {
        id:'tf-bay',crest:'autobot',title:'Earth War Quintology (1–5)',achievementName:'More Than Meets the Eye',
        subtitle:'Transformers through The Last Knight',
        itemIds:['tt0418279','tt1055369','tt1399103','tt2109248','tt3371366'],
      },
    ],
  },

  // ===========================================================================
  // 38. PLANET OF THE APES (4 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'planet-of-the-apes',
    category:'saga',
    crest:'apes',
    title:'Planet of the Apes',
    achievementName:'Apes Together Strong',
    subtitle:'Caesar’s rise and the Kingdom centuries later in chronological order',
    era:'2011 – 2024',
    items:[
      movie('tt1318514','Rise of the Planet of the Apes','Rise',2011,105,'7.6',['Action','Drama','Science Fiction'],210),
      movie('tt2103281','Dawn of the Planet of the Apes','Dawn',2014,130,'7.6',['Action','Adventure','Drama'],152),
      movie('tt3450958','War for the Planet of the Apes','War',2017,140,'7.4',['Action','Adventure','Drama'],204),
      movie('tt11389872','Kingdom of the Planet of the Apes','Kingdom',2024,145,'6.8',['Action','Adventure','Drama'],142),
    ],
    subAchievements:[
      {
        id:'apes-caesar',crest:'apes',title:'Caesar’s Trilogy',achievementName:'Caesar Is Home',
        subtitle:'Rise, Dawn & War for the Planet of the Apes',
        itemIds:['tt1318514','tt2103281','tt3450958'],
      },
    ],
  },

  // ===========================================================================
  // 39. MAD MAX (5 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'mad-max',
    category:'saga',
    crest:'wasteland',
    title:'Mad Max',
    achievementName:'Road Warrior',
    subtitle:'George Miller’s Wasteland anthology from 1979 through Furiosa & Fury Road',
    era:'1979 – 2024',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt0079501','Mad Max','Mad Max',1979,88,'6.8',['Action','Adventure','Science Fiction'],26,1),
      movie('tt0082694','The Road Warrior','The Road Warrior',1981,96,'7.6',['Action','Adventure','Science Fiction'],32,2),
      movie('tt0089530','Mad Max: Beyond Thunderdome','Beyond Thunderdome',1985,107,'6.2',['Action','Adventure','Science Fiction'],28,3),
      movie('tt12037194','Furiosa: A Mad Max Saga','Furiosa',2024,148,'7.4',['Action','Adventure','Science Fiction'],20,5),
      movie('tt1392190','Mad Max: Fury Road','Fury Road',2015,120,'8.1',['Action','Adventure','Science Fiction'],18,4),
    ],
    subAchievements:[
      {
        id:'mm-original',crest:'wasteland',title:'Classic Wasteland Trilogy',achievementName:'Interceptor Driver',
        subtitle:'Mad Max, The Road Warrior & Beyond Thunderdome',
        itemIds:['tt0079501','tt0082694','tt0089530'],
      },
      {
        id:'mm-fury',crest:'wasteland',title:'Furiosa & Fury Road',achievementName:'Witness Me',
        subtitle:'Furiosa: A Mad Max Saga & Mad Max: Fury Road',
        itemIds:['tt12037194','tt1392190'],
      },
    ],
  },

  // ===========================================================================
  // 40. ROCKY & CREED (9 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'rocky-creed',
    category:'saga',
    crest:'boxing',
    title:'Rocky & Creed',
    achievementName:'Eye of the Tiger',
    subtitle:'Every heavyweight bout from Philadelphia 1976 through Adonis Creed’s trilogy',
    era:'1976 – 2023',
    items:[
      movie('tt0075148','Rocky','Rocky',1976,120,'8.1',['Drama','Sport'],24),
      movie('tt0079817','Rocky II','Rocky II',1979,119,'7.3',['Drama','Sport'],30),
      movie('tt0084602','Rocky III','Rocky III',1982,99,'6.9',['Drama','Sport'],36),
      movie('tt0089927','Rocky IV','Rocky IV',1985,91,'6.9',['Drama','Sport'],354),
      movie('tt0100507','Rocky V','Rocky V',1990,104,'5.4',['Drama','Sport'],216),
      movie('tt0479143','Rocky Balboa','Rocky Balboa',2006,102,'7.1',['Drama','Sport'],28),
      movie('tt3076658','Creed','Creed',2015,133,'7.6',['Action','Drama','Sport'],34),
      movie('tt6343314','Creed II','Creed II',2018,130,'7.1',['Action','Drama','Sport'],20),
      movie('tt11145118','Creed III','Creed III',2023,116,'6.7',['Action','Drama','Sport'],358),
    ],
    subAchievements:[
      {
        id:'rc-rocky',crest:'boxing',title:'The Rocky Saga (1–6)',achievementName:'Italian Stallion',
        subtitle:'Rocky through Rocky Balboa',
        itemIds:['tt0075148','tt0079817','tt0084602','tt0089927','tt0100507','tt0479143'],
      },
      {
        id:'rc-creed',crest:'boxing',title:'The Creed Trilogy',achievementName:'Heavyweight Legacy',
        subtitle:'Creed, Creed II & Creed III',
        itemIds:['tt3076658','tt6343314','tt11145118'],
      },
    ],
  },

  // ===========================================================================
  // 41. JASON BOURNE (5 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'bourne',
    category:'saga',
    crest:'crosshair',
    title:'Jason Bourne',
    achievementName:'Treadstone Asset',
    subtitle:'Identity, Supremacy, Ultimatum, Legacy & Jason Bourne in order',
    era:'2002 – 2016',
    items:[
      movie('tt0258463','The Bourne Identity','The Bourne Identity',2002,119,'7.8',['Action','Mystery','Thriller'],212),
      movie('tt0372183','The Bourne Supremacy','The Bourne Supremacy',2004,108,'7.7',['Action','Mystery','Thriller'],216),
      movie('tt0440963','The Bourne Ultimatum','The Bourne Ultimatum',2007,115,'8.0',['Action','Mystery','Thriller'],208),
      movie('tt1194173','The Bourne Legacy','The Bourne Legacy',2012,135,'6.6',['Action','Adventure','Thriller'],202),
      movie('tt4196776','Jason Bourne','Jason Bourne',2016,123,'6.6',['Action','Thriller'],220),
    ],
    subAchievements:[
      {
        id:'bourne-trilogy',crest:'crosshair',title:'Original Bourne Trilogy',achievementName:'Jesus Christ, It’s Jason Bourne',
        subtitle:'Identity, Supremacy & Ultimatum',
        itemIds:['tt0258463','tt0372183','tt0440963'],
      },
    ],
  },

  // ===========================================================================
  // 42. DIE HARD (5 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'die-hard',
    category:'saga',
    crest:'tower',
    title:'Die Hard',
    achievementName:'Yippee-Ki-Yay',
    subtitle:'All 5 John McClane action thrillers from Nakatomi Plaza onward',
    era:'1988 – 2013',
    items:[
      movie('tt0095016','Die Hard','Die Hard',1988,132,'8.2',['Action','Thriller'],20),
      movie('tt0099423','Die Hard 2','Die Hard 2',1990,124,'7.2',['Action','Thriller'],212),
      movie('tt0112864','Die Hard with a Vengeance','With a Vengeance',1995,129,'7.6',['Action','Adventure','Thriller'],32),
      movie('tt0337978','Live Free or Die Hard','Live Free or Die Hard',2007,128,'7.1',['Action','Thriller'],206),
      movie('tt1606378','A Good Day to Die Hard','A Good Day to Die Hard',2013,98,'5.2',['Action','Thriller'],16),
    ],
    subAchievements:[
      {
        id:'dh-classic',crest:'tower',title:'Classic McClane Trilogy (1–3)',achievementName:'Nakatomi Survivor',
        subtitle:'Die Hard, Die Hard 2 & Die Hard with a Vengeance',
        itemIds:['tt0095016','tt0099423','tt0112864'],
      },
    ],
  },

  // ===========================================================================
  // 43. OCEAN’S (4 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'oceans',
    category:'saga',
    crest:'diamond',
    title:'Ocean’s',
    achievementName:'Vault Mastermind',
    subtitle:'Danny & Debbie Ocean’s complete high-stakes heist collection',
    era:'2001 – 2018',
    items:[
      movie('tt0240772','Ocean’s Eleven','Ocean’s Eleven',2001,116,'7.7',['Crime','Thriller'],34),
      movie('tt0349903','Ocean’s Twelve','Ocean’s Twelve',2004,125,'6.5',['Crime','Thriller'],28),
      movie('tt0496806','Ocean’s Thirteen','Ocean’s Thirteen',2007,122,'6.9',['Crime','Thriller'],40),
      movie('tt5164214','Ocean’s Eight','Ocean’s Eight',2018,110,'6.3',['Comedy','Crime','Thriller'],354),
    ],
    subAchievements:[
      {
        id:'oceans-trilogy',crest:'diamond',title:'Danny Ocean’s Trilogy',achievementName:'Bellagio Crew',
        subtitle:'Ocean’s Eleven, Twelve & Thirteen',
        itemIds:['tt0240772','tt0349903','tt0496806'],
      },
    ],
  },

  // ===========================================================================
  // 44. KNIVES OUT — BENOIT BLANC (3 films · Grand)
  // ===========================================================================
  {
    id:'knives-out',
    category:'saga',
    crest:'magnifying',
    title:'Knives Out (Benoit Blanc)',
    achievementName:'Master Detective',
    subtitle:'Solve every Benoit Blanc whodunit mystery in order',
    era:'2019 – 2025',
    items:[
      movie('tt8946378','Knives Out','Knives Out',2019,130,'7.9',['Comedy','Crime','Drama'],32),
      movie('tt11564570','Glass Onion','Glass Onion',2022,139,'7.1',['Comedy','Crime','Drama'],202),
      movie('tt14364480','Wake Up Dead Man','Wake Up Dead Man',2025,144,'7.3',['Comedy','Crime','Drama'],216),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 45. A QUIET PLACE (3 films · Grand)
  // ===========================================================================
  {
    id:'quiet-place',
    category:'saga',
    crest:'silent',
    title:'A Quiet Place',
    achievementName:'Dead Silent',
    subtitle:'Day One through the Abbott family’s fight for survival in chronological order',
    era:'2018 – 2024',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt13433802','A Quiet Place: Day One','Day One',2024,99,'6.2',['Drama','Horror','Science Fiction'],24,3),
      movie('tt6644200','A Quiet Place','A Quiet Place',2018,90,'7.5',['Drama','Horror','Science Fiction'],212,1),
      movie('tt8332922','A Quiet Place Part II','Part II',2020,97,'7.2',['Drama','Horror','Science Fiction'],206,2),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 46. SCREAM (7 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'scream',
    category:'saga',
    crest:'scream',
    title:'Scream',
    achievementName:'Final Girl',
    subtitle:'Survive all 7 Ghostface slasher mysteries from Woodsboro to Scream 7',
    era:'1996 – 2026',
    items:[
      movie('tt0117571','Scream','Scream (1996)',1996,111,'7.5',['Horror','Mystery'],356),
      movie('tt0120082','Scream 2','Scream 2',1997,120,'6.4',['Horror','Mystery'],352),
      movie('tt0134084','Scream 3','Scream 3',2000,116,'5.7',['Horror','Mystery'],218),
      movie('tt1262416','Scream 4','Scream 4',2011,111,'6.3',['Horror','Mystery'],358),
      movie('tt11245972','Scream','Scream (2022)',2022,114,'6.3',['Horror','Mystery','Thriller'],354),
      movie('tt17663992','Scream VI','Scream VI',2023,122,'6.4',['Horror','Mystery','Thriller'],348),
      movie('tt27047903','Scream 7','Scream 7',2026,114,'5.4',['Horror','Mystery','Thriller'],356),
    ],
    subAchievements:[
      {
        id:'scream-classic',crest:'scream',title:'Woodsboro Classics (1–4)',achievementName:'Favorite Scary Movie',
        subtitle:'Wes Craven’s original four Scream films',
        itemIds:['tt0117571','tt0120082','tt0134084','tt1262416'],
      },
      {
        id:'scream-modern',crest:'scream',title:'New Ghostface Era (5–7)',achievementName:'Survive the Sequel',
        subtitle:'Scream (2022), Scream VI & Scream 7',
        itemIds:['tt11245972','tt17663992','tt27047903'],
      },
    ],
  },

  // ===========================================================================
  // 47. SHREK & PUSS IN BOOTS (6 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'shrek',
    category:'saga',
    crest:'ogre',
    title:'Shrek & Puss in Boots',
    achievementName:'Far Far Away Royalty',
    subtitle:'All 4 Shrek adventures plus Puss in Boots & The Last Wish',
    era:'2001 – 2022',
    items:[
      movie('tt0126029','Shrek','Shrek',2001,90,'7.9',['Adventure','Animation','Comedy'],96),
      movie('tt0298148','Shrek 2','Shrek 2',2004,93,'7.4',['Adventure','Animation','Comedy'],104),
      movie('tt0413267','Shrek the Third','Shrek the Third',2007,93,'6.1',['Adventure','Animation','Comedy'],92),
      movie('tt0892791','Shrek Forever After','Shrek Forever After',2010,93,'6.4',['Adventure','Animation','Comedy'],110),
      movie('tt0448694','Puss in Boots','Puss in Boots',2011,90,'6.6',['Action','Adventure','Animation'],30),
      movie('tt3915174','Puss in Boots: The Last Wish','The Last Wish',2022,102,'7.9',['Action','Adventure','Animation'],24),
    ],
    subAchievements:[
      {
        id:'shrek-main',crest:'ogre',title:'Shrek Quadrilogy (1–4)',achievementName:'Ogre of the Swamp',
        subtitle:'Shrek, Shrek 2, Shrek the Third & Forever After',
        itemIds:['tt0126029','tt0298148','tt0413267','tt0892791'],
      },
      {
        id:'shrek-puss',crest:'ogre',title:'Puss in Boots Duology',achievementName:'Fearless Hero',
        subtitle:'Puss in Boots & Puss in Boots: The Last Wish',
        itemIds:['tt0448694','tt3915174'],
      },
    ],
  },

  // ===========================================================================
  // 48. HOW TO TRAIN YOUR DRAGON (4 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'httyd',
    category:'saga',
    crest:'toothless',
    title:'How to Train Your Dragon',
    achievementName:'Dragon Rider',
    subtitle:'Hiccup & Toothless across the animated Berk trilogy and the 2025 live-action film',
    era:'2010 – 2025',
    items:[
      movie('tt0892769','How to Train Your Dragon','HTTYD (2010)',2010,98,'8.1',['Action','Adventure','Animation'],208),
      movie('tt1646971','How to Train Your Dragon 2','HTTYD 2',2014,102,'7.8',['Action','Adventure','Animation'],214),
      movie('tt2386490','How to Train Your Dragon: The Hidden World','The Hidden World',2019,104,'7.4',['Action','Adventure','Animation'],276),
      movie('tt26743210','How to Train Your Dragon','HTTYD (2025)',2025,125,'7.7',['Action','Adventure','Comedy'],204),
    ],
    subAchievements:[
      {
        id:'httyd-trilogy',crest:'toothless',title:'Animated Berk Trilogy',achievementName:'Night Fury',
        subtitle:'How to Train Your Dragon 1, 2 & The Hidden World',
        itemIds:['tt0892769','tt1646971','tt2386490'],
      },
    ],
  },

  // ===========================================================================
  // 49. KUNG FU PANDA (4 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'kung-fu-panda',
    category:'saga',
    crest:'panda',
    title:'Kung Fu Panda',
    achievementName:'Dragon Warrior',
    subtitle:'Po’s complete martial arts journey across the Valley of Peace and beyond',
    era:'2008 – 2024',
    items:[
      movie('tt0441773','Kung Fu Panda','Kung Fu Panda',2008,92,'7.6',['Action','Adventure','Animation'],34),
      movie('tt1302011','Kung Fu Panda 2','Kung Fu Panda 2',2011,90,'7.3',['Action','Adventure','Animation'],16),
      movie('tt2267968','Kung Fu Panda 3','Kung Fu Panda 3',2016,95,'7.1',['Action','Adventure','Animation'],42),
      movie('tt21692408','Kung Fu Panda 4','Kung Fu Panda 4',2024,94,'6.3',['Action','Adventure','Animation'],28),
    ],
    subAchievements:[
      {
        id:'kfp-trilogy',crest:'panda',title:'Original Trilogy (1–3)',achievementName:'Inner Peace',
        subtitle:'Kung Fu Panda 1, 2 & 3',
        itemIds:['tt0441773','tt1302011','tt2267968'],
      },
    ],
  },

  // ===========================================================================
  // 50. DESPICABLE ME & MINIONS (7 films · 2 milestones + Grand)
  // ===========================================================================
  {
    id:'despicable-me',
    category:'saga',
    crest:'minion',
    title:'Despicable Me & Minions',
    achievementName:'Supervillain',
    subtitle:'Gru and the Minions from 1968 origin stories through Despicable Me 4',
    era:'2010 – 2026',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt2293640','Minions','Minions',2015,91,'6.4',['Adventure','Animation','Comedy'],48,3),
      movie('tt5113044','Minions: The Rise of Gru','The Rise of Gru',2022,87,'6.5',['Adventure','Animation','Comedy'],44,5),
      movie('tt32890033','Minions & Monsters','Minions & Monsters',2026,90,'6.3',['Adventure','Animation','Comedy'],50,7),
      movie('tt1323594','Despicable Me','Despicable Me',2010,95,'7.6',['Adventure','Animation','Comedy'],212,1),
      movie('tt1690953','Despicable Me 2','Despicable Me 2',2013,98,'7.3',['Adventure','Animation','Comedy'],206,2),
      movie('tt3469046','Despicable Me 3','Despicable Me 3',2017,90,'6.3',['Adventure','Animation','Comedy'],274,4),
      movie('tt7510222','Despicable Me 4','Despicable Me 4',2024,94,'6.2',['Adventure','Animation','Comedy'],216,6),
    ],
    subAchievements:[
      {
        id:'dm-main',crest:'minion',title:'Despicable Me (1–4)',achievementName:'Moon Heist',
        subtitle:'All 4 main Despicable Me films',
        itemIds:['tt1323594','tt1690953','tt3469046','tt7510222'],
      },
      {
        id:'dm-minions',crest:'minion',title:'Minions Prequels',achievementName:'Bello!',
        subtitle:'Minions, The Rise of Gru & Minions & Monsters',
        itemIds:['tt2293640','tt5113044','tt32890033'],
      },
    ],
  },

  // ===========================================================================
  // 51. ICE AGE (5 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'ice-age',
    category:'saga',
    crest:'acorn',
    title:'Ice Age',
    achievementName:'The Herd',
    subtitle:'Manny, Sid, Diego & Scrat across all 5 prehistoric adventures',
    era:'2002 – 2016',
    items:[
      movie('tt0268380','Ice Age','Ice Age',2002,81,'7.5',['Adventure','Animation','Comedy'],200),
      movie('tt0438097','Ice Age: The Meltdown','The Meltdown',2006,91,'6.8',['Adventure','Animation','Comedy'],196),
      movie('tt1080016','Ice Age: Dawn of the Dinosaurs','Dawn of the Dinosaurs',2009,94,'6.9',['Adventure','Animation','Comedy'],148),
      movie('tt1667889','Ice Age: Continental Drift','Continental Drift',2012,88,'6.5',['Adventure','Animation','Comedy'],204),
      movie('tt3416828','Ice Age: Collision Course','Collision Course',2016,94,'5.7',['Action','Adventure','Animation'],268),
    ],
    subAchievements:[
      {
        id:'ice-trilogy',crest:'acorn',title:'Original Trilogy (1–3)',achievementName:'Sub-Zero Squad',
        subtitle:'Ice Age, The Meltdown & Dawn of the Dinosaurs',
        itemIds:['tt0268380','tt0438097','tt1080016'],
      },
    ],
  },

  // ===========================================================================
  // 52. MEN IN BLACK (4 films · 1 milestone + Grand)
  // ===========================================================================
  {
    id:'men-in-black',
    category:'saga',
    crest:'sunglasses',
    title:'Men in Black',
    achievementName:'Agent of MIB',
    subtitle:'Earth’s secret galactic immigration agency across all 4 films',
    era:'1997 – 2019',
    items:[
      movie('tt0119654','Men in Black','Men in Black',1997,98,'7.3',['Action','Adventure','Comedy'],212),
      movie('tt0120912','Men in Black II','Men in Black II',2002,88,'6.2',['Action','Adventure','Comedy'],216),
      movie('tt1409024','Men in Black 3','Men in Black 3',2012,106,'6.8',['Action','Adventure','Comedy'],206),
      movie('tt2283336','Men in Black: International','MIB: International',2019,114,'5.6',['Action','Adventure','Comedy'],220),
    ],
    subAchievements:[
      {
        id:'mib-trilogy',crest:'sunglasses',title:'Agents J & K Trilogy (1–3)',achievementName:'Neuralyzed',
        subtitle:'Men in Black 1, 2 & 3',
        itemIds:['tt0119654','tt0120912','tt1409024'],
      },
    ],
  },

  // ===========================================================================
  // 53. THE MUMMY (3 films · Grand)
  // ===========================================================================
  {
    id:'mummy',
    category:'saga',
    crest:'scarab',
    title:'The Mummy',
    achievementName:'Curse Breaker',
    subtitle:'Rick O’Connell’s complete globe-spanning supernatural adventure trilogy',
    era:'1999 – 2008',
    items:[
      movie('tt0120616','The Mummy','The Mummy',1999,124,'7.1',['Action','Adventure','Fantasy'],34),
      movie('tt0209163','The Mummy Returns','The Mummy Returns',2001,130,'6.4',['Action','Adventure','Fantasy'],28),
      movie('tt0859163','The Mummy: Tomb of the Dragon Emperor','Dragon Emperor',2008,112,'5.3',['Action','Adventure','Fantasy'],20),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 54. NOW YOU SEE ME (3 films · Grand)
  // ===========================================================================
  {
    id:'now-you-see-me',
    category:'saga',
    crest:'cards',
    title:'Now You See Me',
    achievementName:'The Four Horsemen',
    subtitle:'Follow the Eye through every stage-magic heist across all 3 films',
    era:'2013 – 2025',
    items:[
      movie('tt1670345','Now You See Me','Now You See Me',2013,115,'7.2',['Crime','Mystery','Thriller'],214),
      movie('tt3110958','Now You See Me 2','Now You See Me 2',2016,129,'6.4',['Action','Adventure','Comedy'],206),
      movie('tt4712810','Now You See Me: Now You Don’t','Now You Don’t',2025,113,'5.9',['Crime','Thriller'],276),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 55. KINGSMAN (3 films · Grand)
  // ===========================================================================
  {
    id:'kingsman',
    category:'saga',
    crest:'umbrella',
    title:'Kingsman',
    achievementName:'Manners Maketh Man',
    subtitle:'The King’s Man origin story through Eggsy’s secret spy agency missions',
    era:'2014 – 2021',
    supportsOrderToggle:true,
    orderLabels:{story:'Chronological',release:'Release order'},
    items:[
      movie('tt6856242','The King’s Man','The King’s Man',2021,131,'6.3',['Action','Adventure','Thriller'],28,3),
      movie('tt2802144','Kingsman: The Secret Service','The Secret Service',2014,129,'7.7',['Action','Adventure','Comedy'],34,1),
      movie('tt4649466','Kingsman: The Golden Circle','The Golden Circle',2017,141,'6.7',['Action','Adventure','Comedy'],42,2),
    ],
    subAchievements:[],
  },

  // ===========================================================================
  // 56. THE HANGOVER (3 films · Grand)
  // ===========================================================================
  {
    id:'hangover',
    category:'saga',
    crest:'wolfpack',
    title:'The Hangover',
    achievementName:'The Wolfpack',
    subtitle:'Las Vegas, Bangkok & back again — all 3 Wolfpack misadventures in order',
    era:'2009 – 2013',
    items:[
      movie('tt1119646','The Hangover','The Hangover',2009,100,'7.7',['Comedy'],36),
      movie('tt1411697','The Hangover Part II','Part II',2011,102,'6.5',['Comedy'],28),
      movie('tt1951261','The Hangover Part III','Part III',2013,100,'5.9',['Comedy','Crime'],22),
    ],
    subAchievements:[],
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

/** Deduplicated curated Meta seeds so marking any achievement title watched resolves immediately in Progress. */
export const achievementTitleMetas:Meta[]=[
  ...new Map(
    MOVIE_SERIES_ACHIEVEMENTS.flatMap(series=>series.items.map(entry=>[progressKey(entry.type,entry.id),seriesEntryMeta(entry)] as const)),
  ).values(),
];

export function orderedSeriesEntries(series:MovieSeriesAchievement,orderMode:AchievementOrderMode='story'):SeriesEntry[]{
  if(series.supportsOrderToggle&&orderMode==='release'){
    return [...series.items].sort((a,b)=>(a.releaseOrder??0)-(b.releaseOrder??0));
  }
  return series.items;
}

// A legacy episode can have no titleKey, or only an IMDb videoId. Index those
// forms together so crossovers share the same records without counting twice.
type EntryRecords=[string,PlaybackProgress][];
const achievementKeys=new Map(achievementTitleMetas.map(meta=>[meta.id,progressKey(meta.type,meta.id)]));
function achievementHistory(history:ProgressMap){
  const groups=new Map<string,EntryRecords>();
  for(const record of Object.entries(history)){
    const [key,p]=record;
    const prefix=/^((?:series|movie):tt\d+):/.exec(key)?.[1];
    for(const id of new Set([key,p.titleKey,prefix,p.videoId&&achievementKeys.get(p.videoId)])){
      if(!id||achievementKeys.get(id.slice(id.indexOf(':')+1))!==id)continue;
      const group=groups.get(id);
      if(group)group.push(record);else groups.set(id,[record]);
    }
  }
  return groups;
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
  records:EntryRecords,
):{
  watched:boolean;
  watchedAt?:number;
  inProgressPercent?:number;
  episodesWatched?:number;
  episodesTotal?:number;
  watchedSeconds:number;
  totalSeconds:number;
}{
  const playing=records.filter(([,p])=>!p.completed&&p.position>0).sort((a,b)=>b[1].updatedAt-a[1].updatedAt)[0]?.[1];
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
    const watchedByVideo=released.filter(video=>!!history[progressKey('series',video.id)]?.completed);
    const watched=titleLevelCompleted||(!meta.metadataPartial&&watchedByVideo.length===released.length);
    const episodesWatched=watched?released.length:watchedByVideo.length;
    const inProgressPercent=!watched&&episodesWatched>0
      ?Math.min(99,Math.max(1,Math.round(episodesWatched/released.length*100)))
      :(!watched&&playing?Math.min(99,Math.max(1,Math.round(playing.position/playing.duration*100))):undefined);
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
    inProgressPercent:inProgressPercent??(!watched&&playing?Math.max(1,Math.min(99,Math.round(playing.position/playing.duration*100))):undefined),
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
  const uniqueTitles=new Map<string,{watched:boolean;watchedSeconds:number;totalSeconds:number}>();
  let lastWatched:{entry:AchievementEntryProgress;series:MovieSeriesAchievement}|undefined;

  const byTitle=achievementHistory(history);
  const items:SeriesAchievementProgress[]=MOVIE_SERIES_ACHIEVEMENTS.map(series=>{
    const mode=orderModes[series.id]??'story';
    const ordered=orderedSeriesEntries(series,mode);
    let seriesWatchedSec=0,seriesTotalSec=0,latestWatch=0;

    const evaluatedById=new Map<string,{
      base:AchievementEntryProgress;
      watchedSeconds:number;
      totalSeconds:number;
    }>();

    const entries:AchievementEntryProgress[]=ordered.map((entry,index)=>{
      const meta=mergeEntryMeta(entry,known);
      const result=evaluateEntryProgress(entry,meta,history,byTitle.get(progressKey(entry.type,entry.id))??[]);
      seriesWatchedSec+=result.watchedSeconds;
      seriesTotalSec+=result.totalSeconds;
      const uniqueKey=progressKey(entry.type,entry.id);
      if(!uniqueTitles.has(uniqueKey)){
        uniqueTitles.set(uniqueKey,{watched:result.watched,watchedSeconds:result.watchedSeconds,totalSeconds:result.totalSeconds});
      }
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
      const subStatus:AchievementStatus=subUnlocked?'unlocked':subWatched>0||subEntries.some(e=>e.inProgressPercent)?'in-progress':'locked';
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
    const status:AchievementStatus=unlocked?'unlocked':watchedCount>0||entries.some(e=>e.inProgressPercent)?'in-progress':'locked';

    if(unlocked)unlockedCount++;
    else if(status==='in-progress')inProgressCount++;
    else lockedCount++;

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

  let watchedEntries=0,watchedSeconds=0,totalSeconds=0;
  for(const unique of uniqueTitles.values()){
    if(unique.watched)watchedEntries++;
    watchedSeconds+=unique.watchedSeconds;
    totalSeconds+=unique.totalSeconds;
  }
  const totalEntries=uniqueTitles.size;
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

/** Prefer a finishable milestone in an active series. With no history, offer
 * a short first collection. Completed collections never suggest a replay. */
export function nextAchievement(items:SeriesAchievementProgress[]){
  const goals=items.flatMap(item=>[item,...item.subAchievements].flatMap(goal=>{
    if(!goal.nextEntry)return [];
    const sub='definition' in goal?goal.definition:undefined;
    return [{
      item,sub,next:goal.nextEntry,remaining:goal.totalCount-goal.watchedCount,
      active:goal.status==='in-progress',percent:goal.percent,
    }];
  }));
  return goals.sort((a,b)=>Number(b.active)-Number(a.active)||a.remaining-b.remaining||b.percent-a.percent)[0];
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
