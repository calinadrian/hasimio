// Provider fields take precedence. Kitsu's en_jp is romaji, not an English
// translation. Don't guess the language of arbitrary unlabelled aliases.
const clean=value=>typeof value==='string'?value.trim()||undefined:undefined;
const locale=key=>String(key).toLowerCase().replace(/-/g,'_');
const priority=['en','en_us','en_gb','en_ca','en_au','en_nz','eng','english'];
export function englishTitle(record){
  if(!record||typeof record!=='object')return;
  const direct=clean(record.englishTitle)??clean(record.titleEnglish)??clean(record.title_english)??clean(record.englishName);
  if(direct)return direct;
  for(const titles of [record.titles,record.title,record.names,record.translations,record.alternativeTitles]){
    if(!titles||typeof titles!=='object')continue;
    const entries=Array.isArray(titles)
      ?titles.map(item=>[locale(item?.language??item?.lang??item?.locale??item?.type),clean(item?.title)??clean(item?.name)])
      :Object.entries(titles).map(([key,value])=>[locale(key),clean(value)??clean(value?.title)??clean(value?.name)]);
    for(const language of priority){
      const name=entries.find(([key,value])=>key===language&&value)?.[1];
      if(name)return name;
    }
  }
}

// Common catalog records that ship only a local or romanized name, including
// older library exports. Match whole titles so adaptations keep their identity.
const known=new Map([
  ['Shingeki no Kyojin','Attack on Titan'],['進撃の巨人','Attack on Titan'],
  ['Boku no Hero Academia','My Hero Academia'],['僕のヒーローアカデミア','My Hero Academia'],
  ['Kimetsu no Yaiba','Demon Slayer: Kimetsu no Yaiba'],['鬼滅の刃','Demon Slayer: Kimetsu no Yaiba'],
  ['Sousou no Frieren',"Frieren: Beyond Journey’s End"],['葬送のフリーレン',"Frieren: Beyond Journey’s End"],
  ['Kusuriya no Hitorigoto','The Apothecary Diaries'],['薬屋のひとりごと','The Apothecary Diaries'],
  ['Hagane no Renkinjutsushi','Fullmetal Alchemist'],['Hagane no Renkinjutsushi: Fullmetal Alchemist','Fullmetal Alchemist: Brotherhood'],
  ['Ore dake Level Up na Ken','Solo Leveling'],['俺だけレベルアップな件','Solo Leveling'],
  ['Dungeon Meshi','Delicious in Dungeon'],['Enen no Shouboutai','Fire Force'],
  ['Ansatsu Kyoushitsu','Assassination Classroom'],['Nanatsu no Taizai','The Seven Deadly Sins'],
  ['Shigatsu wa Kimi no Uso','Your Lie in April'],['Koe no Katachi','A Silent Voice'],
  ['Kimi no Na wa.','Your Name.'],['Sen to Chihiro no Kamikakushi','Spirited Away'],
  ['Tensei shitara Slime Datta Ken','That Time I Got Reincarnated as a Slime'],
  ['Tate no Yuusha no Nariagari','The Rising of the Shield Hero'],
  ['Jigokuraku',"Hell’s Paradise"],['Kaijuu 8-gou','Kaiju No. 8'],
  ['Yakusoku no Neverland','The Promised Neverland'],['Boku dake ga Inai Machi','Erased'],
  ['Shokugeki no Souma','Food Wars! Shokugeki no Soma'],['Kiseijuu: Sei no Kakuritsu','Parasyte: The Maxim'],
  ['La casa de papel','Money Heist'],['El juego del calamar','Squid Game'],['오징어 게임','Squid Game'],
  ['종이의 집: 공동경제구역','Money Heist: Korea – Joint Economic Area'],['Lupin sansei','Lupin the Third'],
  ['Băieți de oraș','City Boys'],['Baieti de Oras','City Boys']
].map(([key,name])=>[key.toLowerCase(),name]));
export function knownEnglishName(name){return known.get(clean(name)?.toLowerCase());}
