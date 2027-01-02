import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {watchDirectStartup} from './first-frame-watchdog';

class Media extends EventTarget{
  readyState=0;paused=true;end=0;
  get buffered(){const end=this.end;return {length:Number(end>0),end:()=>end};}
  event(name:string){this.dispatchEvent(new Event(name));}
}
describe('direct media startup watchdog',()=>{
  beforeEach(()=>vi.useFakeTimers());afterEach(()=>vi.useRealTimers());
  function probe(isScrubbing=()=>false){const m=new Media(),idle=vi.fn(),stop=watchDirectStartup(m as unknown as HTMLVideoElement,idle,1000,isScrubbing);return {m,idle,stop};}
  it('fails once for a hung socket even with repeated nonproductive progress events',()=>{
    const {m,idle,stop}=probe();vi.advanceTimersByTime(600);m.event('progress');vi.advanceTimersByTime(401);expect(idle).toHaveBeenCalledTimes(1);m.event('play');vi.advanceTimersByTime(5000);expect(idle).toHaveBeenCalledTimes(1);stop();
  });
  it('gives a genuinely progressing slow source more time',()=>{
    const {m,idle,stop}=probe();vi.advanceTimersByTime(900);m.readyState=1;m.event('loadedmetadata');vi.advanceTimersByTime(900);m.end=.5;m.event('progress');vi.advanceTimersByTime(900);expect(idle).not.toHaveBeenCalled();m.event('playing');vi.advanceTimersByTime(5000);expect(idle).not.toHaveBeenCalled();stop();
  });
  it('suspends for an explicit pause and seek and resumes on user play',()=>{
    let dragging=true;const {m,idle,stop}=probe(()=>dragging);m.event('seeking');m.end=.5;m.event('progress');vi.advanceTimersByTime(1500);m.event('pause');dragging=false;m.event('seeked');vi.advanceTimersByTime(1500);expect(idle).not.toHaveBeenCalled();m.event('play');vi.advanceTimersByTime(1001);expect(idle).toHaveBeenCalledTimes(1);stop();
  });
  it('allows a submitted seek to recover if no seeked event or frames ever arrive',()=>{
    const {m,idle,stop}=probe();vi.advanceTimersByTime(800);m.event('seeking');vi.advanceTimersByTime(800);expect(idle).not.toHaveBeenCalled();vi.advanceTimersByTime(201);expect(idle).toHaveBeenCalledTimes(1);stop();
  });
  it('keeps autoplay-blocked ready video and ignores callbacks after cleanup',()=>{
    const {m,idle,stop}=probe();m.readyState=4;m.event('canplay');vi.advanceTimersByTime(2000);expect(idle).not.toHaveBeenCalled();m.event('play');stop();m.event('play');vi.advanceTimersByTime(5000);expect(idle).not.toHaveBeenCalled();
  });
});
