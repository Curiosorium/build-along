import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createImageModelController} from './image-model-controller.mjs';
const source=path.dirname(fileURLToPath(import.meta.url)),root=path.join(source,'交付包/Rhino多路径教学版_Windows');
const id='d078a91e-73ea-4510-97ad-949973dfd07d',folder=path.join(root,'repair-demo/image-model-runs',id);
const original=JSON.parse(fs.readFileSync(path.join(folder,'task.json'),'utf8'));
if(path.resolve(original.dir)!==folder||original.plan?.selectedPathId!=='subtract')throw Error('Unexpected recovery task');
try{const response=await fetch('http://127.0.0.1:8788/api/app-info',{signal:AbortSignal.timeout(1000)});if(response.ok)throw Error('工作台仍在运行，请不要同时覆盖任务')}catch(error){if(!['ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT'].includes(error.cause?.code)&&error.name!=='TimeoutError')throw error}
if(process.argv.includes('--prepare')){
 for(const [from,to]of [['task.json','task-before-recovery.json'],['construction.py','construction-before-recovery.py'],['learning-steps.json','failed-attempt-learning-steps.json']])if(!fs.existsSync(path.join(folder,to)))fs.copyFileSync(path.join(folder,from),path.join(folder,to));
 for(const file of ['image-model-controller.mjs','image-model.mjs','learning-paths.mjs','public/repair-live.html','public/repair-live-app.js','public/learning-view.js','public/repair-live.css','repair-demo/IMAGE-MODEL-CONTRACT.md','repair-demo/runtime/image_model_job.py','repair-demo/runtime/learning.py','repair-demo/runtime/scene.py','repair-demo/runtime/command_trace.py'])fs.copyFileSync(path.join(source,file),path.join(root,file));
 fs.writeFileSync(path.join(folder,'runner.py'),'ROOT_DIR='+JSON.stringify(path.join(root,'repair-demo').replaceAll('\\','/'))+'\nJOB_DIR='+JSON.stringify(folder.replaceAll('\\','/'))+'\n'+fs.readFileSync(path.join(source,'repair-demo/runtime/image_model_job.py'),'utf8'));
 console.log('Backed up interrupted task; runtime prepared. No model inference, no workflow committed.');
}else if(process.argv.includes('--finish')){
 const forbidden=async()=>{throw Error('Recovery must not call the model')};
 const record=(task,kind,title,detail)=>{task.events.push({at:new Date().toISOString(),kind,title,detail});fs.writeFileSync(path.join(task.dir,'task.json'),JSON.stringify(task,null,2))};
 const controller=createImageModelController({root,oc:forbidden,callAgent:forbidden,record,isReady:()=>false,imageBriefs:{},directory:()=>original.directory});
 const result=controller.recoverResult(id);if(result.status!=='review')throw Error('Recovered artifacts did not pass');
 console.log(JSON.stringify({id:result.id,status:result.status,accepted:result.report.accepted,path:result.plan.selectedPath.title,dimensions:result.report.measuredMm,components:result.report.components.length,steps:result.learning.steps.length,resultFile:path.join(folder,'result.3dm')},null,2));
}else throw Error('Use --prepare before Rhino execution, then --finish after real verification');
