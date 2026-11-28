// Discover's categories from Hasimio Titles, shared by the title index (which answers them) and the app
// (which lists and orders them). Each one is a catalog of its own, so rows page, cache and open in full
// like any other catalog. `home` rows also appear under “All”; the Movies and Series tabs list every row
// of their type.
//
// A category matches titles with any of `genres` and none of `exclude`, released in the last `years`,
// with at least `votes` IMDb ratings (and at most `maxVotes`, for hidden gems) and a `rating` floor.
// Rows are ranked by rating and reach rather than votes alone, so each genre leads with its own
// standouts instead of the same blockbusters (title-index.mjs, rankCategory).

/** @typedef {{id:string,type:'movie'|'series',name:string,genres?:string[],exclude?:string[],years:number,votes:number,maxVotes?:number,rating?:number,home?:boolean}} TitleCategory */

/** @type {TitleCategory[]} */
export const titleCategories=[
  {id:'action',type:'movie',name:'Action & adventure movies',genres:['Action','Adventure'],exclude:['Animation'],years:15,votes:25000,home:true},
  {id:'comedy',type:'movie',name:'Comedy movies',genres:['Comedy'],exclude:['Animation','Documentary'],years:15,votes:15000,home:true},
  {id:'thriller',type:'movie',name:'Thriller & mystery movies',genres:['Thriller','Mystery'],exclude:['Horror'],years:15,votes:15000,home:true},
  {id:'scifi',type:'movie',name:'Sci-fi & fantasy movies',genres:['Sci-Fi','Fantasy'],exclude:['Animation'],years:20,votes:25000,home:true},
  {id:'horror',type:'movie',name:'Horror movies',genres:['Horror'],years:15,votes:10000,home:true},
  {id:'family',type:'movie',name:'Animated & family movies',genres:['Animation','Family'],years:20,votes:10000,home:true},
  {id:'gems',type:'movie',name:'Hidden gem movies',years:15,votes:3000,maxVotes:40000,rating:7.3,home:true},
  {id:'crime',type:'movie',name:'Crime movies',genres:['Crime'],years:20,votes:15000},
  {id:'romance',type:'movie',name:'Romantic movies',genres:['Romance'],exclude:['Animation'],years:20,votes:10000},
  {id:'drama',type:'movie',name:'Drama movies',genres:['Drama'],exclude:['Comedy','Horror'],years:15,votes:20000},
  {id:'true-story',type:'movie',name:'Biopics & history movies',genres:['Biography','History','War'],years:20,votes:10000},
  {id:'documentary',type:'movie',name:'Documentary movies',genres:['Documentary'],years:15,votes:3000},
  {id:'crime',type:'series',name:'Crime series',genres:['Crime'],years:15,votes:5000,home:true},
  {id:'comedy',type:'series',name:'Comedy series',genres:['Comedy'],exclude:['Animation','Talk-Show','Reality-TV'],years:15,votes:5000,home:true},
  {id:'scifi',type:'series',name:'Sci-fi & fantasy series',genres:['Sci-Fi','Fantasy'],exclude:['Animation'],years:15,votes:5000,home:true},
  {id:'mystery',type:'series',name:'Mystery & thriller series',genres:['Mystery','Thriller'],years:15,votes:5000,home:true},
  {id:'drama',type:'series',name:'Drama series',genres:['Drama'],exclude:['Comedy','Crime'],years:10,votes:10000,home:true},
  {id:'documentary',type:'series',name:'Docuseries',genres:['Documentary'],years:15,votes:1000,home:true},
  {id:'gems',type:'series',name:'Hidden gem series',years:10,votes:1000,maxVotes:20000,rating:8,home:true},
  {id:'action',type:'series',name:'Action & adventure series',genres:['Action','Adventure'],exclude:['Animation'],years:15,votes:5000},
  {id:'animation',type:'series',name:'Animated series',genres:['Animation'],years:15,votes:5000},
  {id:'reality',type:'series',name:'Reality series',genres:['Reality-TV','Game-Show'],years:10,votes:300},
];

export function titleCategory(type,id){return titleCategories.find(category=>category.type===type&&category.id===id);}

const skipOnly=[{name:'skip'}];
const searchAndSkip=[{name:'search'},{name:'skip'}];
// Never listed on Discover: the required `similar` extra names the title to match.
const similarCatalogs=['movie','series'].map(type=>({id:'similar',type,name:'More like this',extra:[{name:'similar',isRequired:true},{name:'skip'}]}));

/** Hasimio Titles' catalogs: the fixed lists first, then the categories. */
export const titleCatalogs=[
  {id:'popular',type:'movie',name:'Popular movies',extra:searchAndSkip},
  {id:'popular',type:'series',name:'Popular series',extra:searchAndSkip},
  {id:'new',type:'movie',name:'New movies',extra:skipOnly},
  {id:'new',type:'series',name:'New series',extra:skipOnly},
  {id:'romanian',type:'series',name:'Romanian series',extra:skipOnly},
  {id:'top-rated',type:'movie',name:'Critically acclaimed movies',extra:skipOnly},
  {id:'top-rated',type:'series',name:'Critically acclaimed series',extra:skipOnly},
  ...titleCategories.map(({id,type,name})=>({id,type,name,extra:skipOnly})),
  ...similarCatalogs,
];
export const titleCatalogsVersion='1.3.0';
