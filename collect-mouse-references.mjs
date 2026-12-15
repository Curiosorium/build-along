import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const output=path.join(root,'参考图片','Logitech_PRO系列');fs.mkdirSync(output,{recursive:true});
const products=[];
for(const slug of ['pro-x-superlight','pro-x-superlight-2-se','pro-x-superlight-2-dex','pro-x-superlight-2c']){
 try{
  const page='https://www.logitechg.com/en-us/shop/p/'+slug;
  const response=await fetch(page,{signal:AbortSignal.timeout(25000)});const html=await response.text();
  const match=html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const data=match?JSON.parse(match[1]):[];
  const product=data.find(item=>item['@type']==='Product');
  if(!product){console.log(slug,response.status,'No product');continue}
  const models=(product.model||[]).filter(model=>/white/i.test(model.name)).slice(0,1);
  products.push({page,name:product.name,models:models.length?models:(product.model||[]).slice(0,1)});
  console.log(JSON.stringify(products.at(-1)));
 }catch(error){console.log(slug,error.message)}
}
fs.writeFileSync(path.join(output,'candidates.json'),JSON.stringify(products,null,2));
