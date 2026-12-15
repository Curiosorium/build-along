import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),materials=path.join(root,'现场演示素材');
const old=path.join(materials,'02_长方盒_未封底.3dm'),original=path.join(root,'repair-demo','samples','device','input.3dm');
if(fs.existsSync(old)&&fs.readFileSync(old).equals(fs.readFileSync(original))){const archive=path.join(materials,'旧平面样例');fs.mkdirSync(archive,{recursive:true});const target=path.join(archive,path.basename(old));if(!fs.existsSync(target))fs.renameSync(old,target);}
console.log('Folded input:',path.join(materials,'02_长方盒_折角底部_未封底.3dm'));
