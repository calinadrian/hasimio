// Unsigned, source-only Tizen 5.5 widget build. Does not connect to a TV,
// invoke signing tools, or modify any other platform target or release.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {tvLegacyCss} from './tv-legacy-css.mjs';
import {tizenUiScaleCss} from './tizen-ui-scale-css.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const outDir=path.join(root,'release','tizen55','Hasimio-Tizen-5.5');
const widget=path.join(root,'tizen55');
const fixtures=[
  ['tizen55/tizen-standalone-test.mp4','c146ec22502f8b09ea1314076c09b71e5ab49522ced75a3688eafc48bb5401bc'],
  ['tv-player/native/res/engine-preview.mp4','7804e56a1e32e016fac991b2bd51aa79b86edd6f0b0e58fff0d37b587a2a3157'],
];
for(const [file,expected] of fixtures){
  const actual=createHash('sha256').update(await fs.readFile(path.join(root,file))).digest('hex');
  if(actual!==expected)throw Error(`Diagnostic fixture integrity mismatch: ${file}`);
}
const manifest=await fs.readFile(path.join(widget,'config.xml'),'utf8');
if(!/version="1\.0\.59"/.test(manifest)||!/required_version="5\.5"/.test(manifest)||!/id="HasimioTV1\.Hasimio"/.test(manifest))throw Error('Unexpected Tizen 5.5 widget manifest');
try{await fs.access(outDir);throw Error('Output already exists. Move the previous unsigned build before building again.');}catch(error){if(error.code!=='ENOENT')throw error;}
await fs.mkdir(outDir,{recursive:true});
await build({root,configFile:false,plugins:[react()],base:'./',publicDir:false,
  css:{postcss:{plugins:[tvLegacyCss(),tizenUiScaleCss()]}},
  define:{'import.meta.env.VITE_WEBOS':'"true"','import.meta.env.VITE_TIZEN':'"true"','import.meta.env.VITE_TIZEN_STANDALONE':'"true"','import.meta.env.VITE_ENGINE_URL':'undefined'},
  build:{outDir,emptyOutDir:false,target:'chrome69',cssTarget:'chrome69',cssCodeSplit:false,modulePreload:false,
    rollupOptions:{input:path.join(root,'tizen-direct.html'),output:{inlineDynamicImports:true,format:'iife',name:'HasimioDirect'}}}});
const entry=path.join(outDir,'tizen-direct.html');
const raw=await fs.readFile(entry,'utf8');
if((raw.match(/<script\s+type="module"[^>]+>/g)||[]).length!==1)throw Error('Expected exactly one classic-compatible entry script');
const html=raw.replace(/<script\s+type="module"\s+crossorigin\s+src="([^"]+)"><\/script>/,'<script defer src="$1"></script>')
  .replace('</head>','<script src="player.js"></script></head>')
  .replace(/<link rel="stylesheet" crossorigin href=/g,'<link rel="stylesheet" href=');
if(html.includes('type="module"'))throw Error('Unexpected module script in Tizen 5.5 widget');
await fs.writeFile(path.join(outDir,'index.html'),html);
await fs.unlink(entry);
await fs.copyFile(path.join(root,'tv-player','player.js'),path.join(outDir,'player.js'));
for(const file of ['config.xml','favicon.png','icon.png','tizen-socket-probe.js','tizen-standalone-test.mp4'])await fs.copyFile(path.join(widget,file),path.join(outDir,file));
console.log(`Unsigned Tizen 5.5 widget prepared: ${outDir}`);