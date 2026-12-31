import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

// Small deterministic hook lifecycle driver: actual useLiveSeeders effects run
// with normal React state/dependency/cleanup ordering and no DOM or media.
const hooks=vi.hoisted(()=>{
  type Slot={value?:unknown;current?:unknown;deps?:unknown[];cleanup?:()=>void};
  let slots:Slot[]=[],index=0,dirty=false,work:(()=>void)[]=[];
  const equal=(a?:unknown[],b?:unknown[])=>!!a&&!!b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  const api={
    useState(initial:unknown){
      const i=index++;
      const slot=slots[i]??(slots[i]={value:typeof initial==='function'?initial():initial});
      return [slot.value,(next:unknown)=>{const v=typeof next==='function'?next(slot.value):next;if(!Object.is(v,slot.value)){slot.value=v;dirty=true;}}];
    },
    useMemo(fn:()=>unknown,deps:unknown[]){
      const i=index++;
      if(!equal(slots[i]?.deps,deps))slots[i]={deps,value:fn()};
      return slots[i].value;
    },
    useEffect(fn:()=>void|(()=>void),deps:unknown[]){
      const i=index++,old=slots[i];
      if(equal(old?.deps,deps))return;
      const slot:Slot=slots[i]={deps};
      work.push(()=>{old?.cleanup?.();const done=fn();if(done)slot.cleanup=done;});
    }
  };
  return {api,
    render<T>(fn:()=>T):T{let value:T;let runs=0;do{if(++runs>20)throw Error('Hook rerender loop');index=0;dirty=false;work=[];value=fn();work.forEach(f=>f());}while(dirty);return value!;},
    reset(){slots.forEach(s=>s.cleanup?.());slots=[];work=[];index=0;dirty=false;}
  };
});
vi.mock('react',()=>hooks.api);
import {useLiveSeeders} from './live-seeders';

type Request={hashes:string[];reply:(seeders:Record<string,number>)=>void};
const requests:Request[]=[];
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
describe('live seeder lookup lifecycle',()=>{
  beforeEach(()=>{
    hooks.reset();requests.length=0;vi.useFakeTimers();
    vi.stubGlobal('fetch',(_url:string,options:RequestInit)=>new Promise(resolve=>{
      const {hashes}=JSON.parse(String(options.body));
      requests.push({hashes,reply:seeders=>resolve({json:async()=>({seeders})})});
    }));
  });
  afterEach(()=>{hooks.reset();vi.unstubAllGlobals();vi.useRealTimers();});
  const source=(n:number)=>({infoHash:n.toString(16).padStart(40,'0'),seeders:0});
  it('does not dispose its own response or timer when pending causes a rerender',async()=>{
    const s=source(3101),render=()=>hooks.render(()=>useLiveSeeders([s],true));
    expect(render().pending).toBe(true);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(requests.length).toBe(1);
    requests[0].reply({[s.infoHash]:2});await settle();
    expect(render()).toEqual({pending:false,counts:{[s.infoHash]:2}});
  });
  it('does not inherit stale pending or counts from a departed episode',async()=>{
    const old=source(3102),next=source(3103);
    hooks.render(()=>useLiveSeeders([old],true));
    expect(hooks.render(()=>useLiveSeeders([],true)).pending).toBe(false);
    expect(hooks.render(()=>useLiveSeeders([next],true)).pending).toBe(true);
    requests[0].reply({[old.infoHash]:2});await settle();
    expect(hooks.render(()=>useLiveSeeders([next],true))).toEqual({pending:true,counts:{}});
    requests[1].reply({[next.infoHash]:5});await settle();
    expect(hooks.render(()=>useLiveSeeders([next],true))).toEqual({pending:false,counts:{[next.infoHash]:5}});
  });
  it('shares in-flight tracker checks when another provider supplies a new hash',async()=>{
    const a=source(3104),b=source(3105);
    hooks.render(()=>useLiveSeeders([a],true));
    expect(hooks.render(()=>useLiveSeeders([a,b],true)).pending).toBe(true);
    expect(requests.map(r=>r.hashes)).toEqual([[a.infoHash],[b.infoHash]]);
    requests[0].reply({[a.infoHash]:4});requests[1].reply({[b.infoHash]:3});await settle();
    expect(hooks.render(()=>useLiveSeeders([a,b],true))).toEqual({pending:false,counts:{[a.infoHash]:4,[b.infoHash]:3}});
  });
  it('releases pending at the deadline even if the request has not resolved',()=>{
    const s=source(3106),render=()=>hooks.render(()=>useLiveSeeders([s],true));
    expect(render().pending).toBe(true);
    vi.advanceTimersByTime(6000);
    expect(render().pending).toBe(false);
    expect(hooks.render(()=>useLiveSeeders([],true)).pending).toBe(false);
  });
});
