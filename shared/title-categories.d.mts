import type {Manifest} from '../src/media';
export type TitleCategory = {id:string;type:'movie'|'series';name:string;genres?:string[];exclude?:string[];years:number;votes:number;maxVotes?:number;rating?:number;home?:boolean};
export const titleCategories: TitleCategory[];
export function titleCategory(type:string,id:string): TitleCategory|undefined;
export const titleCatalogs: Manifest['catalogs'];
export const titleCatalogsVersion: string;
