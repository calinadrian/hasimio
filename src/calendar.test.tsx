import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it, vi} from 'vitest';
import Calendar from './Calendar';

it('shows date-only episodes on the selected day without inventing a broadcast time',()=>{
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026,10,1,12));
    const library=[{id:'show',name:'Show',type:'series',videos:[
      {id:'a',season:1,episode:1,title:'Pilot',released:'2026-11-01'},
      {id:'b',season:1,episode:2,title:'Second',released:'2026-11-01T18:45:00'},
    ]}];
    const noop=()=>{};
    const markup=renderToStaticMarkup(<Calendar library={library} syncing={false} onRefresh={noop} onOpen={noop} onDiscover={noop}/>);
    expect(markup).toContain('Pilot');
    expect(markup).toContain('Time unknown');
    expect(markup).toContain('Second');
    expect(markup).toContain(new Date(2026,10,1,18,45).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}));
  } finally { vi.useRealTimers(); }
});
