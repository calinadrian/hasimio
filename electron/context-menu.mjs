// Right-click menu for text fields (search, URLs, keys) and selected text in the desktop app.
export function buildContextMenuTemplate(params){
  const flags=params?.editFlags??{};
  if(params?.isEditable){
    return [
      {role:'cut',enabled:flags.canCut!==false},
      {role:'copy',enabled:flags.canCopy!==false},
      {role:'paste',enabled:flags.canPaste!==false},
      {type:'separator'},
      {role:'selectAll',enabled:flags.canSelectAll!==false},
    ];
  }
  if(typeof params?.selectionText==='string'&&params.selectionText.trim()){
    return [{role:'copy',enabled:flags.canCopy!==false}];
  }
  return [];
}
