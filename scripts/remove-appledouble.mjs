import {readdirSync,lstatSync,openSync,readSync,closeSync,unlinkSync,readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import path from 'node:path';
const generated=new Set(['.next','.open-next']);
const source=new Set(['app','components','i18n','lib','public','scripts']);
const backupPath='.codex/deployment/source-appledouble-backup.json';
const backup=existsSync(backupPath)?JSON.parse(readFileSync(backupPath,'utf8')):{};let count=0,changed=false;
function remove(file,isGenerated){const fd=openSync(file,'r');const magic=Buffer.alloc(4);readSync(fd,magic,0,4,0);closeSync(fd);if(magic.toString('hex')!=='00051607'&&!isGenerated)return;if(!isGenerated){backup[file]=readFileSync(file).toString('base64');changed=true;mkdirSync('.codex/deployment',{recursive:true});writeFileSync(backupPath,JSON.stringify(backup));}unlinkSync(file);count++;}
function walk(dir,isGenerated){for(const name of readdirSync(dir)){const file=path.join(dir,name);const stat=lstatSync(file);if(stat.isSymbolicLink())continue;if(name.startsWith('._')&&stat.isFile())remove(file,isGenerated);else if(stat.isDirectory())walk(file,isGenerated);}}
for(const name of readdirSync('.')){const stat=lstatSync(name);if(name.startsWith('._')&&stat.isFile())remove(name,false);else if(stat.isDirectory()&&(source.has(name)||generated.has(name)))walk(name,generated.has(name));}
console.log(`Removed ${count} AppleDouble metadata files; source metadata backed up locally when present.`);
