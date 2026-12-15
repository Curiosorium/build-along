import os
import sys
import json
import hashlib
import datetime
import importlib.util

# JOB_DIR, ROOT_DIR and ACTION are injected by the server/agent.
sys.dont_write_bytecode=True
runtime=os.path.join(ROOT_DIR,'runtime')
sys.path.insert(0,runtime)
from validation import analyze,evaluate
from scene import read_model,capture,write_model
doc=__rhino_doc__


def write(name,value):
    filename=os.path.join(JOB_DIR,name)
    with open(filename+'.tmp','w',encoding='utf-8') as f:json.dump(value,f,ensure_ascii=False,indent=2)
    os.replace(filename+'.tmp',filename)


def progress(stage,detail):
    write('progress.json',{'stage':stage,'detail':detail});print(stage+': '+detail)


with open(os.path.join(JOB_DIR,'job.json'),encoding='utf-8') as f:job=json.load(f)
original=read_model(job['input'])
tolerance=float(job.get('tolerance',.01))
doc.ModelAbsoluteTolerance=tolerance
import Rhino
doc.ModelUnitSystem=Rhino.UnitSystem.Millimeters
if ACTION=='inspect':
    diagnosis=analyze(original,tolerance)
    write('diagnosis.json',diagnosis)
    capture(doc,original,os.path.join(JOB_DIR,'before.png'))
    progress('diagnosed','已检测实际输入的裸边与平面开口')
    print(json.dumps(diagnosis,ensure_ascii=False))
elif ACTION=='repair':
    with open(os.path.join(JOB_DIR,'selection.json'),encoding='utf-8') as f:selection=json.load(f)
    if not selection.get('applicable'):raise RuntimeError('AI judged the capability inapplicable: '+selection.get('reason',''))
    if job['mode']=='learn':
        package=os.path.join(JOB_DIR,'candidate')
        capability_id='planar-shell-repair';version='1.0.0'
    else:
        candidates=[entry for entry in job['candidates'] if entry['id']==selection.get('capabilityId') and entry['version']==selection.get('version')]
        if len(candidates)!=1:raise RuntimeError('Selection is not in the available capability catalog')
        selected=candidates[0];package=selected['path'];capability_id=selected['id'];version=selected['version']
    def package_hash():
        digest=hashlib.sha256()
        for name in ['repair.py','workflow.py','validation.py','workflow.json','manifest.json','CAPABILITY.md']:
            digest.update(name.encode('utf-8'))
            with open(os.path.join(package,name),'rb') as source:digest.update(source.read())
        return digest.hexdigest()
    initial_hash=package_hash()
    # Bind the workflow's validation import to the audited copy inside this package.
    validator_path=os.path.join(package,'validation.py')
    validator_spec=importlib.util.spec_from_file_location('validation',validator_path)
    validator=importlib.util.module_from_spec(validator_spec);sys.modules['validation']=validator;validator_spec.loader.exec_module(validator)
    workflow_path=os.path.join(package,'workflow.py')
    workflow_spec=importlib.util.spec_from_file_location('capability_workflow',workflow_path)
    workflow=importlib.util.module_from_spec(workflow_spec);workflow_spec.loader.exec_module(workflow)
    progress('repairing','执行已选择能力中的修改—验收—回退循环')
    result,checked,trace=workflow.run(original,tolerance,package)
    if package_hash()!=initial_hash:raise RuntimeError('Capability code changed during execution')
    # Re-check independently with the host validator, outside the custom repair module.
    final=evaluate(original,result,tolerance)
    progress('validating','独立验收：封闭性、有效性、裸边与原曲面保持')
    capture(doc,result,os.path.join(JOB_DIR,'after.png'),original)
    write_model(os.path.join(JOB_DIR,'result.3dm'),result)
    before=analyze(original,tolerance)
    with open(os.path.join(package,'repair.py'),'rb') as f:repair_hash=hashlib.sha256(f.read()).hexdigest()
    report={'accepted':final['accepted'],'before':before,'after':final,'trace':trace,'selection':selection,'packageHash':initial_hash,
            'capability':{'id':capability_id,'version':version,'path':package,'repairHash':repair_hash,'workflowEntrypoint':workflow_path},
            'mode':job['mode'],'units':'mm','tolerance':tolerance,'at':datetime.datetime.now().isoformat(),
            'checks':[
              {'id':'valid','title':'有效几何','pass':final['valid']},
              {'id':'closed','title':'封闭实体','pass':final['closed']},
              {'id':'naked','title':'裸边归零','pass':final['nakedEdges']==0},
              {'id':'preserved','title':'原有曲面保持','pass':final['originalPreserved'],'detail':'采样距离、面积和包围盒检查；不等同于严格全局误差证明。'}]}
    write('workflow-trace.json',trace);write('report.json',report)
    progress('complete' if final['accepted'] else 'stopped','修复通过验收' if final['accepted'] else '未通过完整验收，保留安全结果并停止')
    print(json.dumps(report,ensure_ascii=False))
else:raise RuntimeError('Unknown job action')
