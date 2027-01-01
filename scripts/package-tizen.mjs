// Samsung Tizen 4.0 / Chromium 56. This produces build inputs and an unsigned
// widget ZIP only. The official Samsung certificate is required for install.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {zipSync} from 'fflate';
import {icon} from './make-icon.mjs';
import {tvLegacyCss} from './tv-legacy-css.mjs';
import rewritePattern from 'regexpu-core';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'release','tizen');
const staging=path.join(output,'Hasimio-Tizen-4');
await fs.mkdir(output,{recursive:true});
const samsungLegacyCss=()=>({postcssPlugin:'samsung-legacy-css',OnceExit(css){
 css.walkRules(rule=>{rule.selector=rule.selector.replace(/:focus-within\b/g,'.tizen-focus-within');});
 css.walkDecls(decl=>{
  if(decl.prop==='aspect-ratio')return;
  // Retain original declarations for newer TVs and use a conservative fixed
  // fallback on TV engines that cannot parse these sizing functions.
  const value=decl.value;
  if(/\bclamp\(/.test(value))decl.cloneBefore({value:value.replace(/clamp\(([^,()]+),([^,()]+),([^,()]+)\)/g,(_,a,b,c)=>b.trim())});
  if(/^(?:min|max)\([^()]+\)$/.test(value)){const parts=value.slice(4,-1).split(',').map(p=>p.trim());const v=parts.find(p=>/^\d+(px|rem|em|%)$/.test(p))||parts[0];decl.cloneBefore({value:v})}
  if(decl.prop==='display'&&decl.value==='grid')decl.cloneBefore({value:'flex'});
 });
}});
const replaceLegacyRegex={
 name:'tizen-regex-compat',enforce:'pre',transform(code,id){
  if(id.endsWith('/src/search-rank.ts'))code=code.replace("text.replace(/(?<!\\p{L})(\\p{L})(?:\\.(\\p{L}))+\\.?(?!\\p{L})/gu,match => match.replace(/\\./g,''))","text.replace(/(^|[^\\p{L}])((?:\\p{L}\\.)+\\p{L}\\.?)(?!\\p{L})/gu,(_match,prefix,acronym)=>prefix+acronym.replace(/\\./g,''))");
  if(id.endsWith('/src/synopsis.ts')){
    code=code.replace(/^const boundary=.*;$/m,"const boundary=/([.!?][\\\"”’)]?)\\s+(?=[\\\"“(]?[A-Z0-9])/g;");
    code=code.replace("return text.replace(/\\s+/g,' ').trim().split(boundary).filter(Boolean);","const cleaned=text.replace(/\\s+/g,' ').trim(),parts:string[]=[];let start=0;boundary.lastIndex=0;let hit:RegExpExecArray|null;while((hit=boundary.exec(cleaned))){const stop=hit.index+hit[1].length;const lead=cleaned.slice(0,stop);if(/\\b(?:[A-Z]|Jr|Sr|Dr|Mr|Mrs|Ms|St|vs|Vol|No|Mt|Ft)[.!?][\\\"”’)]?$/.test(lead))continue;parts.push(cleaned.slice(start,stop));start=hit.index+hit[0].length;}parts.push(cleaned.slice(start));return parts.filter(Boolean);");
  }
  if(id.startsWith(root+'/src/')||id.startsWith(root+'/shared/')){
   code=code.replace(/\/([^/\n]*\\[pP]\{[^/\n]*?)\/([gimuys]+)/g,(all,pattern,flags)=>'/'+rewritePattern(pattern,flags,{unicodePropertyEscapes:'transform'})+'/'+flags);
  }
  return code;
 }
};
await build({root,configFile:false,plugins:[replaceLegacyRegex,react()],base:'./',publicDir:false,
 css:{postcss:{plugins:[tvLegacyCss(),samsungLegacyCss()]}},
 define:{'process.env.NODE_ENV':'"production"','import.meta.env.VITE_TIZEN':'"true"','import.meta.env.VITE_WEBOS':'"false"','import.meta.env.VITE_ENGINE_URL':'undefined','import.meta.env.VITE_ANDROID':'"false"'},
 build:{outDir:staging,emptyOutDir:true,target:'chrome56',cssTarget:'chrome56',minify:'esbuild',lib:{entry:path.join(root,'src/tizen/entry.ts'),name:'HasimioSamsung',formats:['iife'],fileName:()=> 'hasimio.js',cssFileName:'hasimio'},rollupOptions:{output:{inlineDynamicImports:true}}}});
await fs.copyFile(path.join(root,'tizen','config.xml'),path.join(staging,'config.xml'));
await fs.copyFile(path.join(root,'tizen','index.html'),path.join(staging,'index.html'));
await fs.copyFile(path.join(root,'tizen','boot.js'),path.join(staging,'boot.js'));
await fs.writeFile(path.join(staging,'icon.png'),icon(117));
const packages=['react','react-dom','scheduler','lucide-react','hls.js','fflate','core-js','dialog-polyfill','qrcode','@fontsource-variable/dm-sans','@fontsource-variable/manrope'];
let notices='';
for(const name of packages){const dir=path.join(root,'node_modules',name);try{const manifest=JSON.parse(await fs.readFile(path.join(dir,'package.json'),'utf8'));notices+='\n'+manifest.name+' '+manifest.version+' ('+(manifest.license||'see upstream')+')\n';for(const file of await fs.readdir(dir))if(/^(license|licence|copying|notice)(\.|$)/i.test(file)&& (await fs.stat(path.join(dir,file))).isFile())notices+=await fs.readFile(path.join(dir,file),'utf8')+'\n';}catch{}}
await fs.writeFile(path.join(staging,'THIRD-PARTY-NOTICES.txt'),notices);
async function files(dir,rel=''){const out={};for(const ent of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,ent.name),r=rel+ent.name;if(ent.isDirectory())Object.assign(out,await files(p,r+'/'));else out[r]=await fs.readFile(p);}return out}
const widget=path.join(output,'Hasimio-1.0.10-Samsung-Tizen4-UNSIGNED.wgt');
await fs.writeFile(widget,zipSync(await files(staging),{level:6}));
console.log('Unsigned development widget:',widget);
console.log('Use official Tizen Studio / Samsung device-specific certificate to sign before installing.');
