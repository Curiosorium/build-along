import hashlib
import importlib.util
import json
import os
from validation import analyze,evaluate


def run(original,tolerance,package):
    with open(os.path.join(package,'workflow.json'),encoding='utf-8') as f:config=json.load(f)
    path=os.path.join(package,'repair.py')
    with open(path,'rb') as f:code_hash=hashlib.sha256(f.read()).hexdigest()
    module_spec=importlib.util.spec_from_file_location('task_repair_'+code_hash[:12],path)
    module=importlib.util.module_from_spec(module_spec);module_spec.loader.exec_module(module)
    current=[b.DuplicateBrep() for b in original]
    trace=[]
    maximum=max(1,min(3,int(config.get('maxIterations',3))))
    for iteration in range(1,maximum+1):
        before=analyze(current,tolerance)
        try:
            candidate=module.repair_step([b.DuplicateBrep() for b in current],tolerance,iteration)
            if not isinstance(candidate,list) or not candidate:raise ValueError('Repair must return a nonempty list of Breps')
            check=evaluate(original,candidate,tolerance)
        except Exception as error:
            trace.append({'iteration':iteration,'action':'rollback_stop','reason':str(error),'before':before});break
        improved=check['nakedEdges']<before['nakedEdges'] or check['objects']<before['objects'] or check['accepted']
        allowed=check['valid'] and check['originalPreserved'] and improved
        trace.append({'iteration':iteration,'before':before,'after':check,'action':'accept' if allowed else 'rollback_stop',
                      'reason':'Independent checks passed' if allowed else 'No safe improvement; previous geometry retained',
                      'entrypoint':path,'repairHash':code_hash})
        if not allowed:break
        current=candidate
        if check['accepted']:break
    return current,evaluate(original,current,tolerance),trace
