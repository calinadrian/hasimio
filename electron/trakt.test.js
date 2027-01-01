import {it,expect,afterEach} from 'vitest';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createTrakt} from './trakt.mjs';
const dirs=[];
afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),'trakt-test-'));dirs.push(dir);
 const safeStorage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()};
 const queue=[],calls=[];
 let now=0;
 const request=async(url,options)=>{
   calls.push({url,...options});
   const [body,status=200,pages=1]=queue.shift();
   return Response.json(body,{status,headers:{'X-Pagination-Page-Count':String(pages)}});
 };
 return {dir,queue,calls,tick:ms=>now+=ms,send:createTrakt({request,safeStorage,dir,now:()=>now})};
}
const config={id:'a'.repeat(64),redirect:'https://example.org'};
const codes={device_code:'device',user_code:'TEST',verification_url:'https://auth.trakt.tv/activate',interval:5,expires_in:900};
const tokens={access_token:'fake-access',refresh_token:'fake-refresh',expires_in:600};
it('keeps device credentials private, polls on schedule, rotates refresh tokens and disconnects',async()=>{
 const {send,tick,calls,queue,dir}=fixture();
 queue.push([codes],[{},400],[tokens]);
 const login=await send('default','connect',config);
 expect(login).toEqual({url:codes.verification_url,code:'TEST',interval:5000});
 expect(await send('default','poll')).toBe(false);expect(calls).toHaveLength(1);
 tick(5000);expect(await send('default','poll')).toBe(false);
 tick(5000);expect(await send('default','poll')).toBe(true);
 expect(await send('default','status')).toBe(true);expect(await send('b'.repeat(32),'status')).toBe(false);
 expect(readFileSync(join(dir,'trakt-default.bin')).toString()).not.toContain('fake-access');
 tick(510000);queue.push([{...tokens,access_token:'new',refresh_token:'next'}],[[]],[[]],[[1],200,2],[[2],200,2],[[]],[[]]);
 expect((await send('default','pull')).watch).toEqual([1,2]);
 expect(JSON.parse(calls[3].body).refresh_token).toBe('fake-refresh');
 expect(calls[4].headers.Authorization).toBe('Bearer new');
 expect(calls[6].url).toContain('/sync/watchlist/movies/');
 expect(calls[7].url).toContain('page=2');
 expect(calls.every(c=>c.redirect==='error')).toBe(true);
 queue.push([{ids:{trakt:123}}],[{}]);
 await send('default','pause',{id:'tt123',season:1,episode:2,progress:35});
 expect(JSON.parse(calls.at(-1).body)).toEqual({episode:{ids:{trakt:123}},progress:35});
 await send('default','disconnect');expect(await send('default','status')).toBe(false);
});
it('rejects invalid profiles, unexpected verification links and expired device codes',async()=>{
 const {send,tick,queue}=fixture();
 expect(()=>send('../','status')).toThrow();
 queue.push([{...codes,verification_url:'https://example.org'}],[codes]);
 await expect(send('default','connect',config)).rejects.toThrow('Invalid');
 await send('default','connect',config);tick(901000);
 await expect(send('default','poll')).rejects.toThrow('expired');
});
