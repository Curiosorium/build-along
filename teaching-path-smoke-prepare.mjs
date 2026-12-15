import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {bookcasePlan} from './teaching-path-fixtures.mjs';
import {validateModelPlan} from './image-model.mjs';
import {chooseLearningPath} from './learning-paths.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
for(const [index,id]of ['panels','subtract'].entries()){
 const taskId='ed00000'+(index+3)+'-0000-4000-8000-00000000000'+(index+3),folder=path.join(root,'repair-demo/image-model-runs',taskId);fs.mkdirSync(folder,{recursive:true});
 const plan=chooseLearningPath(validateModelPlan(bookcasePlan,{requireLearningPaths:true}),id);plan.dimensionBasis='confirmed_concept_dimensions';
 fs.writeFileSync(path.join(folder,'plan.json'),JSON.stringify(plan,null,2));fs.copyFileSync(path.join(root,'teaching-path-smoke-construction.py'),path.join(folder,'construction.py'));
 fs.writeFileSync(path.join(folder,'runner.py'),'ROOT_DIR='+JSON.stringify(path.join(root,'repair-demo').replaceAll('\\','/'))+'\nJOB_DIR='+JSON.stringify(folder.replaceAll('\\','/'))+'\n'+fs.readFileSync(path.join(root,'repair-demo/runtime/image_model_job.py'),'utf8'));
 console.log(id,folder);
}
if(process.argv.includes('--negative')){
 const folder=path.join(root,'repair-demo/image-model-runs/ed000005-0000-4000-8000-000000000005');fs.mkdirSync(folder,{recursive:true});
 const plan=chooseLearningPath(validateModelPlan(bookcasePlan,{requireLearningPaths:true}),'subtract');
 fs.writeFileSync(path.join(folder,'plan.json'),JSON.stringify(plan,null,2));
 fs.writeFileSync(path.join(folder,'construction.py'),fs.readFileSync(path.join(root,'teaching-path-smoke-construction.py'),'utf8').replace("if plan['selectedPathId'] == 'panels':",'if True:'));
 fs.writeFileSync(path.join(folder,'runner.py'),'ROOT_DIR='+JSON.stringify(path.join(root,'repair-demo').replaceAll('\\','/'))+'\nJOB_DIR='+JSON.stringify(folder.replaceAll('\\','/'))+'\n'+fs.readFileSync(path.join(root,'repair-demo/runtime/image_model_job.py'),'utf8'));
 console.log('negative mismatch test:',folder);
}
