import {afterEach,describe,expect,it,vi} from 'vitest';
import {handleAndroidBack} from './back';

afterEach(()=>vi.unstubAllGlobals());
const popupSelector='.poster-slot.is-menu-open .poster-save[aria-expanded="true"]';
function fixture({dialog=false,popup=false,page='Discover',native=false}={}){
  const trigger={click:vi.fn(),focus:vi.fn()};
  const home={click:vi.fn(),focus:vi.fn(),getClientRects:()=>[{}],matches:()=>page==='Discover'};
  const cancel=vi.fn(),exitField=vi.fn(()=>false);
  const layer={querySelector:(selector:string)=>popup&&selector===popupSelector?trigger:null,querySelectorAll:()=>[home],dispatchEvent:cancel};
  const document={fullscreenElement:null,querySelector:layer.querySelector,querySelectorAll:(selector:string)=>selector==='dialog[open]'?(dialog?[layer]:[]):[home]};
  vi.stubGlobal('document',document);
  vi.stubGlobal('getComputedStyle',()=>({visibility:'visible'}));
  vi.stubGlobal('HTMLVideoElement',class {});
  return {trigger,home,cancel,exitField,native};
}
describe('Android Back closes the topmost poster menu',()=>{
  it('dismisses the Discover popup instead of quitting, and restores trigger focus',()=>{
    const f=fixture({popup:true});
    expect(handleAndroidBack(f.exitField)).toBe(true);
    expect(f.trigger.click).toHaveBeenCalledOnce();
    expect(f.trigger.focus).toHaveBeenCalledWith({preventScroll:true});
    expect(f.home.click).not.toHaveBeenCalled();
  });
  it('dismisses the Library/detail popup before navigation or canceling the title dialog',()=>{
    for(const dialog of [false,true]){
      const f=fixture({popup:true,page:'Library',dialog});
      expect(handleAndroidBack(f.exitField)).toBe(true);
      expect(f.trigger.click).toHaveBeenCalledOnce();
      expect(f.home.click).not.toHaveBeenCalled();
      expect(f.cancel).not.toHaveBeenCalled();
    }
  });
  it('preserves existing Back behavior when no popup exists',()=>{
    const home=fixture();expect(handleAndroidBack(home.exitField)).toBe(false);
    const library=fixture({page:'Library'});expect(handleAndroidBack(library.exitField)).toBe(true);expect(library.home.click).toHaveBeenCalledOnce();
    const detail=fixture({dialog:true});expect(handleAndroidBack(detail.exitField)).toBe(true);expect(detail.cancel).toHaveBeenCalledOnce();
    const native=fixture({popup:true,native:true});expect(handleAndroidBack(native.exitField,true)).toBe(false);expect(native.trigger.click).not.toHaveBeenCalled();
  });
});
