// Run only the pinned standalone TV target's tests, using the same staged
// source as the widget build and the root dependency lock. No TV access.
import {materializeTizen55,runNode} from './tizen55-source.mjs';
const {root,dispose}=await materializeTizen55();
try{runNode('vitest/vitest.mjs',['run','--root',root,...process.argv.slice(2)],root);}finally{await dispose();}
