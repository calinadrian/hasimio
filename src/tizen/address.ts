const key='hasimio-tizen-companion', pairingKey='hasimio-tizen-companion-key';
/** A manually supplied RFC1918 IPv4 origin only. Never accept credentials or public hosts. */
export function companionOrigin(input:string):string|undefined{
  const value=input.trim();if(!value)return undefined;
  try{
    const url=new URL(/^https?:\/\//i.test(value)?value:'http://'+value);
    const numbers=url.hostname.split('.').map(Number);
    if(numbers.length!==4||!numbers.every(n=>Number.isInteger(n)&&n>=0&&n<=255))return undefined;
    if(!(numbers[0]===10||numbers[0]===192&&numbers[1]===168||numbers[0]===172&&numbers[1]>=16&&numbers[1]<=31))return undefined;
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return undefined;
    if(!url.port&&!/^https?:\/\//i.test(value)&&!value.includes(':'))url.port='11475';
    return url.origin;
  }catch{return undefined}
}
export function configuredCompanion(){try{return companionOrigin(localStorage.getItem(key)||'')}catch{return undefined}}
export function companionKey(){try{return localStorage.getItem(pairingKey)||''}catch{return ''}}
export function companionEndpoint(){const origin=configuredCompanion(),token=companionKey();return origin&&/^[a-f0-9]{32}$/.test(token)?origin+'/tizen/'+token+'/':undefined}
export function saveCompanion(value:string,token:string){if(!value.trim()){localStorage.removeItem(key);localStorage.removeItem(pairingKey);return}const origin=companionOrigin(value);if(!origin)throw new Error('Use a private network IPv4 address, with its port, such as 192.168.1.20:11475.');if(!/^[a-f0-9]{32}$/.test(token.trim()))throw new Error('Enter the 32-character connection key displayed by the companion.');localStorage.setItem(key,origin);localStorage.setItem(pairingKey,token.trim());}
