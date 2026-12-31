import {afterEach,describe,expect,it,vi} from 'vitest';
import {installAbortSignalCompatibility} from './abort-signal-compat';

afterEach(()=>vi.useRealTimers());
describe('AbortSignal compatibility for older WebViews and TV browsers',()=>{
  it('keeps modern native methods untouched and does not replace them on repeat install',()=>{
    const statics={any:AbortSignal.any,timeout:AbortSignal.timeout};
    installAbortSignalCompatibility(statics);
    expect(statics.any).toBe(AbortSignal.any);
    expect(statics.timeout).toBe(AbortSignal.timeout);
  });
  it('fills only the missing methods and aborts network work on deadline',()=>{
    vi.useFakeTimers();
    const statics:Partial<Pick<typeof AbortSignal,'any'|'timeout'>>={};
    installAbortSignalCompatibility(statics);
    const any=statics.any,timeout=statics.timeout;
    installAbortSignalCompatibility(statics);
    expect(statics.any).toBe(any);expect(statics.timeout).toBe(timeout);
    const page=new AbortController();
    const request=statics.any!([page.signal,statics.timeout!(100)]);
    expect(request.aborted).toBe(false);
    vi.advanceTimersByTime(99);expect(request.aborted).toBe(false);
    vi.advanceTimersByTime(1);expect(request.aborted).toBe(true);
    expect(request.reason.name).toBe('TimeoutError');
    const nativeAny={any:AbortSignal.any};
    installAbortSignalCompatibility(nativeAny);
    expect(nativeAny.any).toBe(AbortSignal.any);
  });
  it('handles already aborted requests, empty signal sets and navigation cancellation',()=>{
    const statics:Partial<Pick<typeof AbortSignal,'any'|'timeout'>>={};
    installAbortSignalCompatibility(statics);
    const first=new AbortController(),second=new AbortController();
    const removed=vi.spyOn(second.signal,'removeEventListener');
    const request=statics.any!([first.signal,second.signal]);
    const reason=new DOMException('Page changed','AbortError');first.abort(reason);
    expect(request.aborted).toBe(true);expect(request.reason).toBe(reason);
    expect(removed).toHaveBeenCalledWith('abort',expect.any(Function));
    expect(statics.any!([first.signal]).aborted).toBe(true);
    expect(statics.any!([]).aborted).toBe(false);
  });
});
