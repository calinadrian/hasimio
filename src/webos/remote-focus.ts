// Synchronous reentrancy guard for Samsung's explicit D-pad focus transfer.
// Shelf FocusCapture must not scroll the page again during this transfer.
// Programmatic restoration/pointer focus keep their existing behavior.
let moving=0;
export function isSamsungRemoteFocus(){return moving>0;}
export function focusSamsungRemote(target:HTMLElement){
  moving++;
  try{target.focus({preventScroll:true});}finally{moving--;}
}
