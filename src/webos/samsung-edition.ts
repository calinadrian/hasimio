type TizenApplication = {getCurrentApplication?:()=>{appInfo?:{id?:unknown;version?:unknown}}};
const widgetId='HasimioTV1.Hasimio';

// This is the Samsung widget version, not the shared desktop package version.
// Read the local application record only: no installed-app enumeration or network lookup.
export function samsungWidgetVersion():string|undefined {
  try {
    const api=(window as unknown as {tizen?:{application?:TizenApplication}}).tizen?.application;
    const info=api?.getCurrentApplication?.()?.appInfo;
    return info?.id===widgetId&&typeof info.version==='string'&&/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(info.version)?info.version:undefined;
  } catch {return undefined;}
}

export function editionLabel(samsung:boolean,base:string):string {
  if(!samsung)return 'v'+base;
  const version=samsungWidgetVersion();
  return version?'v'+version:'Samsung TV';
}
export const samsungUpdateNotice='Update the TV app and its matching Hasimio Player together using signed Samsung packages.';
