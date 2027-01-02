export const romanianSeries: readonly {id:string;name:string;year:number}[];
export const romanianSeriesIds: Set<string>;
export function romanianCatalog(skip?:number,size?:number):{metas:{id:string;type:'series';name:string;releaseInfo?:string;poster:string}[];hasMore:boolean};
