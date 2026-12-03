// ExFAT on macOS can create AppleDouble siblings during fs copies. Keep them out
// of generated bundle globs without changing installed OpenNext packages.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {syncBuiltinESMExports} from 'node:module';
const root=process.cwd()+path.sep;
function localFile(value){if(value instanceof URL)value=fileURLToPath(value);if(Buffer.isBuffer(value))value=value.toString();return typeof value==='string'&&path.resolve(value).startsWith(root)?path.resolve(value):null;}
function removeSibling(value){const file=localFile(value);if(!file)return;const sibling=path.join(path.dirname(file),'._'+path.basename(file));if(!fs.existsSync(sibling))return;const fd=fs.openSync(sibling,'r'),magic=Buffer.alloc(4);try{fs.readSync(fd,magic,0,4,0);}finally{fs.closeSync(fd);}if(magic.toString('hex')==='00051607')fs.unlinkSync(sibling);}
function cleanTree(value){const file=localFile(value);if(!file||!fs.existsSync(file))return;removeSibling(file);const stat=fs.lstatSync(file);if(stat.isDirectory()&&!stat.isSymbolicLink())for(const name of fs.readdirSync(file)){if(name.startsWith('._')){const real=path.join(file,name.slice(2));removeSibling(real);}else cleanTree(path.join(file,name));}}
if(process.platform==='darwin'&&process.cwd().startsWith('/Volumes/')){
 for(const [name,index] of [['copyFileSync',1],['writeFileSync',0],['renameSync',1]]){const original=fs[name];fs[name]=function(...args){const result=original.apply(this,args);removeSibling(args[index]);return result;};}
 const cpSync=fs.cpSync;fs.cpSync=function(...args){const result=cpSync.apply(this,args);cleanTree(args[1]);return result;};
 for(const [name,index] of [['copyFile',1],['writeFile',0],['rename',1]]){const original=fs.promises[name];fs.promises[name]=async function(...args){const result=await original.apply(this,args);removeSibling(args[index]);return result;};}
 const cp=fs.promises.cp;fs.promises.cp=async function(...args){const result=await cp.apply(this,args);cleanTree(args[1]);return result;};
 syncBuiltinESMExports();
}
