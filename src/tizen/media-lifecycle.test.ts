import {describe,it,expect,vi} from 'vitest';
import {mediaRelease,tizenHlsLimits} from './media-lifecycle';
describe('Samsung low-memory playback',()=>{
 it('uses a bounded short forward window and no historical HLS buffer',()=>{
  expect(tizenHlsLimits.maxBufferSize).toBe(12*1024*1024);
  expect(tizenHlsLimits.maxBufferLength).toBeLessThanOrEqual(15);
  expect(tizenHlsLimits.maxMaxBufferLength).toBeLessThanOrEqual(20);
  expect(tizenHlsLimits.backBufferLength).toBe(0);
  expect(tizenHlsLimits.enableWorker).toBe(false);
 });
 it('releases the decoder and HLS once, even when called twice',()=>{
  const video={pause:vi.fn(),removeAttribute:vi.fn(),load:vi.fn(),srcObject:{} as MediaStream};
  const hls={stopLoad:vi.fn(),destroy:vi.fn()};
  const close=mediaRelease(video,()=>hls);close();close();
  expect(hls.stopLoad).toHaveBeenCalledTimes(1);expect(hls.destroy).toHaveBeenCalledTimes(1);
  expect(video.pause).toHaveBeenCalledTimes(1);expect(video.removeAttribute).toHaveBeenCalledWith('src');
  expect(video.load).toHaveBeenCalledTimes(1);expect(video.srcObject).toBeNull();
 });
 it('also releases the decoder when the HLS instance throws during destruction',()=>{
  const video={pause:vi.fn(),removeAttribute:vi.fn(),load:vi.fn()};
  const close=mediaRelease(video,()=>({destroy:()=>{throw new Error('Already closed')}}));close();
  expect(video.load).toHaveBeenCalledTimes(1);
 });
});
