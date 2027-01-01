import {describe,it,expect} from 'vitest';
import {companionOrigin} from './address';
describe('Samsung companion address',()=>{
 it('only accepts private IPv4 origins',()=>{
  expect(companionOrigin('192.168.1.20')).toBe('http://192.168.1.20:11475');
  expect(companionOrigin('http://192.168.1.20:11475')).toBe('http://192.168.1.20:11475');
  for(const address of ['https://example.com','8.8.8.8','192.168.1.20/x','http://key@192.168.1.20','http://192.168.1.20?x=1'])expect(companionOrigin(address)).toBeUndefined();
 });
});
