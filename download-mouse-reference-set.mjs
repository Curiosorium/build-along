import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),folder=path.join(root,'参考图片/Logitech_PRO系列');
const products=JSON.parse(fs.readFileSync(path.join(folder,'candidates.json'),'utf8'));
const originals=path.join(folder,'原始图片');fs.mkdirSync(originals,{recursive:true});
const sources=[];
for(const [index,product]of products.entries()){
 const model=product.models[0];
 for(const [view,label]of [['top-angle','俯视'],['profile-right-angle','右侧视']]){
  const source=model.image.find(url=>url.includes(view));if(!source)throw Error('Missing view '+product.name+' '+view);
  const url='https://resource.logitechg.com'+source.slice(source.indexOf('/content/dam/'));
  const number=sources.length+1,filename=String(number).padStart(2,'0')+'_'+product.name.replaceAll(' ','_')+'_'+label+'.png';
  const response=await fetch(url,{signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('Image download '+response.status+' '+url);
  const bytes=Buffer.from(await response.arrayBuffer());fs.writeFileSync(path.join(originals,filename),bytes);
  sources.push({number,product:product.name,color:model.color,view:label,filename,page:product.page,originalImageUrl:url,galleryImageUrl:source,bytes:bytes.length});
  console.log(filename,bytes.length);
 }
}
fs.writeFileSync(path.join(folder,'图片来源.json'),JSON.stringify(sources,null,2));
