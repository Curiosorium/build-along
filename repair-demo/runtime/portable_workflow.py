import hashlib
import importlib.util
import json
import os
from validation import analyze,evaluate


def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module


def run(original,tolerance,package):
    with open(os.path.join(package,'workflow.json'),encoding='utf-8') as f:config=json.load(f)
    repair_path=os.path.join(package,'repair.py');acceptance_path=os.path.join(package,'acceptance.py')
    recorder=globals().get('step_recorder')
    if recorder:
        from command_trace import load_teaching_module
        repair=load_teaching_module('portable_repair',repair_path,recorder.command_trace)
    else:repair=load('portable_repair',repair_path)
    acceptance=load('portable_acceptance',acceptance_path)
    repair.record_step=recorder.record if recorder else lambda *args,**kwargs: None
    with open(repair_path,'rb') as f:repair_hash=hashlib.sha256(f.read()).hexdigest()
    with open(acceptance_path,'rb') as f:acceptance_hash=hashlib.sha256(f.read()).hexdigest()
    current=[b.DuplicateBrep() for b in original];trace=[]
    for iteration in range(1,max(1,min(3,int(config.get('maxIterations',3))))+1):
        if recorder:recorder.iteration=iteration
        before=analyze(current,tolerance)
        try:
            candidate=repair.repair_step([b.DuplicateBrep() for b in current],tolerance,iteration)
            if not isinstance(candidate,list) or not candidate:raise ValueError('修复没有返回有效的非空几何列表')
            if recorder:recorder.record('第%d轮修改结果'%iteration,candidate,'这是本轮实际返回的模型；接下来进行几何验收。',kind='iteration')
            independent=evaluate(original,candidate,tolerance)
            custom=acceptance.validate(original,candidate,tolerance)
            if not isinstance(custom,dict) or not isinstance(custom.get('accepted'),bool):raise ValueError('验收程序必须返回accepted和checks')
            improved=independent['nakedEdges']<before['nakedEdges'] or independent['objects']<before['objects'] or independent['accepted'] and custom['accepted']
            allowed=independent['valid'] and independent['originalPreserved'] and improved
            if recorder:recorder.finish_iteration(allowed)
            trace.append({'iteration':iteration,'action':'accept' if allowed else 'rollback_stop','before':before,'after':independent,
                          'customAcceptance':custom,'repairEntrypoint':repair_path,'acceptanceEntrypoint':acceptance_path,
                          'repairHash':repair_hash,'acceptanceHash':acceptance_hash})
            if not allowed:break
            current=candidate
            if independent['accepted'] and custom['accepted']:break
        except Exception as error:
            if recorder:recorder.failure(error,current)
            if recorder:recorder.finish_iteration(False)
            trace.append({'iteration':iteration,'action':'rollback_stop','reason':str(error),'before':before});break
    final=evaluate(original,current,tolerance)
    custom=acceptance.validate(original,current,tolerance)
    final['accepted']=final['accepted'] and bool(custom.get('accepted'))
    return current,final,trace,custom
