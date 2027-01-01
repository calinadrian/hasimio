import {describe,it,expect} from 'vitest';
import {authorizeWidget,rewriteLocalPlaylist} from './tizen-companion.mjs';
const config={host:'192.168.1.20',port:11475,tv:'192.168.1.21',token:'abcde12345abcde12345abcde12345aa'};
const route='/tizen/'+config.token+'/api/streaming/health';
const request=(changes={})=>({socket:{remoteAddress:config.tv},headers:{host:config.host+':'+config.port,origin:'null'},method:'GET',url:route,...changes});
describe('Samsung personal LAN companion',()=>{
 it('permits only the configured TV, token and API route',()=>{
  expect(authorizeWidget(request(),config)?.route).toBe('/api/streaming/health');
  expect(authorizeWidget(request({socket:{remoteAddress:'192.168.1.33'}}),config)).toBeUndefined();
  expect(authorizeWidget(request({url:route.replace(config.token,'0'.repeat(32))}),config)).toBeUndefined();
  expect(authorizeWidget(request({url:'/tizen/'+config.token+'/private.txt'}),config)).toBeUndefined();
  expect(authorizeWidget(request({headers:{host:config.host+':'+config.port,origin:'https://unrelated.example'}}),config)).toBeUndefined();
  expect(authorizeWidget(request({url:'/tizen/'+config.token+'/api/../private.txt'}),config)).toBeUndefined();
 });
 it('prefixes HLS internal root-relative assets without touching relative segments or external URLs',()=>{
  const text='#EXTM3U\n#EXT-X-KEY:URI="/api/live-tv/a/b/asset/key"\n/api/live-tv/a/b/asset/segment\nsegment-000001.m4s\nhttps://media.example/foo\n';
  const rewritten=rewriteLocalPlaylist(text,config.token);
  expect(rewritten).toContain('/tizen/'+config.token+'/api/live-tv/a/b/asset/segment');
  expect(rewritten).toContain('URI="/tizen/'+config.token+'/api/live-tv/a/b/asset/key"');
  expect(rewritten).toContain('segment-000001.m4s\nhttps://media.example/foo');
 });
});
