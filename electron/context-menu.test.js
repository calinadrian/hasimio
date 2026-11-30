import {describe,expect,it} from 'vitest';
import {buildContextMenuTemplate} from './context-menu.mjs';

describe('desktop context menu',()=>{
  it('offers cut, copy, paste and select all for editable fields like search',()=>{
    const items=buildContextMenuTemplate({
      isEditable:true,
      selectionText:'',
      editFlags:{canCut:false,canCopy:false,canPaste:true,canSelectAll:true},
    });
    expect(items).toEqual([
      {role:'cut',enabled:false},
      {role:'copy',enabled:false},
      {role:'paste',enabled:true},
      {type:'separator'},
      {role:'selectAll',enabled:true},
    ]);
  });
  it('offers copy when non-editable text is selected',()=>{
    expect(buildContextMenuTemplate({isEditable:false,selectionText:'The Town',editFlags:{canCopy:true}})).toEqual([
      {role:'copy',enabled:true},
    ]);
  });
  it('returns no menu when right-clicking non-editable space with no selection',()=>{
    expect(buildContextMenuTemplate({isEditable:false,selectionText:'   ',editFlags:{}})).toEqual([]);
  });
});
