import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const projectRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// These inherited artwork files already exist in the main tree. The 5.5
// snapshot intentionally does not store a duplicate binary copy.
const sharedAssets=[
  ['src/seek-marker-assets/harry-reference.png','4ffdfe4415fff6bb37788c1f1b5007d20430ff104a92eb34930d4bb3cb422751'],
  ['src/seek-marker-assets/stormtrooper-reference.png','bf7a0a3e97f897fdaea9198313d3baa27a1b95efe5291306a2c0d4198c94882d'],
];
export async function assertSha(file,expected){
  const actual=createHash('sha256').update(await fs.readFile(file)).digest('hex');
  if(actual!==expected)throw Error(`Tizen 5.5 pinned fixture/artwork integrity mismatch: ${path.basename(file)}`);
}
export function runNode(entry,args,cwd){
  const script=path.join(projectRoot,'node_modules',entry);
  const result=spawnSync(process.execPath,[script,...args],{cwd,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error(`Tizen 5.5 ${path.basename(entry)} exited with ${result.status??result.signal}`);
}
export async function materializeTizen55(){
  const parent=path.join(projectRoot,'release');
  await fs.mkdir(parent,{recursive:true});
  const root=await fs.mkdtemp(path.join(parent,'.tizen55-source-'));
  const dispose=async()=>{
    const resolved=path.resolve(root),realParent=await fs.realpath(parent),realRoot=await fs.realpath(root);
    if(path.dirname(resolved)!==path.resolve(parent)||path.dirname(realRoot)!==realParent||!path.basename(resolved).startsWith('.tizen55-source-'))throw Error('Refusing to remove an unexpected Tizen 5.5 staging path');
    await fs.rm(root,{recursive:true,force:true});
  };
  try{
    await fs.cp(path.join(projectRoot,'targets','tizen55'),root,{recursive:true});
    for(const [rel,sha] of sharedAssets){const original=path.join(projectRoot,rel);await assertSha(original,sha);const target=path.join(root,rel);await fs.mkdir(path.dirname(target),{recursive:true});await fs.copyFile(original,target);}
    return {root,dispose};
  }catch(error){await dispose();throw error;}
}
