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


it('renders every release as a distinct strip in the same date, without a +count placeholder',()=>{
  vi.useFakeTimers();
  try{
    vi.setSystemTime(new Date(2027,0,4,12));
    const library=[1,2,3,4,6].flatMap((n,index)=>Array.from({length:n},(_,i)=>({id:`day${index}-${i}`,name:`Day ${index+5} Title ${i+1}`,type:'series',videos:[{id:`day${index}-${i}:1`,season:1,episode:i+1,title:`Episode ${i+1}`,released:`2027-01-0${index+5}` }]})));
    const noop=()=>{};const markup=renderToStaticMarkup(<Calendar library={library} syncing={false} onRefresh={noop} onOpen={noop} onDiscover={noop}/>);
    const button=(day:number)=>markup.match(new RegExp(`<button[^>]*data-calendar-day="${day}"[^>]*>.*?</button>`,'s'))?.[0]??'';
    expect(button(5)).toContain('cal-event-copy');expect(button(5)).not.toContain('cal-day-releases');
    for(const [day,count] of [[6,2],[7,3],[8,4],[9,6]]){
      const cell=button(day);expect(cell).toContain(`${count} releases`);expect(cell.match(/class="cal-day-release"/g)).toHaveLength(count);
      for(let i=1;i<=count;i++)expect(cell).toContain(`Day ${day} Title ${i}`);
      expect(cell).not.toContain('class="cal-day-count"');expect(cell.includes('cal-day-crowded')).toBe(count>4);
    }
  }finally{vi.useRealTimers();}
});
