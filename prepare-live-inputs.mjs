import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const folder=path.join(root,'现场演示素材');fs.mkdirSync(folder,{recursive:true});
const folded=fs.existsSync(path.join(root,'repair-demo','samples','device-fold','input.3dm'));
const files=[['mouse','01_半圆外壳_未封底.3dm'],folded?['device-fold','02_长方盒_折角底部_未封底.3dm']:['device','02_长方盒_未封底.3dm']];
const manifest=[];
for(const [sample,name]of files){const source=path.join(root,'repair-demo','samples',sample,'input.3dm');const bytes=fs.readFileSync(source);if(!bytes.subarray(0,32).toString().includes('3D Geometry File Format'))throw Error('Invalid input .3dm');fs.writeFileSync(path.join(folder,name),bytes);const diagnosis=JSON.parse(fs.readFileSync(path.join(root,'repair-demo','samples',sample,'diagnosis.json'),'utf8'));if(diagnosis.closed||!diagnosis.nakedEdges)throw Error('Input must be unrepaired');manifest.push({file:name,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),diagnosis});}
fs.writeFileSync(path.join(root,'repair-demo','live-inputs.json'),JSON.stringify(manifest,null,2));
console.log('Prepared unrepaired input files:',folder);
