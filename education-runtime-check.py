import os
import sys
import importlib.util
import types
import shutil

root = 'C:/Users/36049/Documents/Default Project/shelf-workbench'
sys.path.insert(0, root + '/repair-demo/runtime')
from scene import read_model
from learning import StepRecorder
from validation import analyze

folder = root + '/repair-demo/directory-tests/ed000001-0000-4000-8000-000000000001'
original = read_model(root + '/现场演示素材/02_长方盒.3dm')
spec = importlib.util.spec_from_file_location('failure_workflow', root + '/repair-demo/runtime/portable_workflow.py')
workflow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(workflow)
recorder = StepRecorder(__rhino_doc__, folder + '/rollback-test', original, .01)
workflow.step_recorder = recorder


def failed_repair(breps, tolerance, iteration):
    recorder.record('失败尝试', breps, '此处主动抛出错误，验证教学记录是否标明回退。')
    raise ValueError('intentional smoke-test failure')


repair = types.SimpleNamespace(repair_step=failed_repair)
acceptance = types.SimpleNamespace(validate=lambda old, current, tol: {'accepted': False, 'checks': []})
failed_package = folder + '/rollback-test/candidate'
os.makedirs(failed_package, exist_ok=True)
for filename in ('workflow.json', 'acceptance.py'):
    shutil.copyfile(folder + '/candidate/' + filename, failed_package + '/' + filename)
with open(failed_package + '/repair.py', 'w', encoding='utf-8') as stream:
    stream.write("def repair_step(breps, tolerance, iteration):\n    copy = breps[0].DuplicateBrep()\n    record_step('失败尝试', [copy], '检查失败与回退记录')\n    raise ValueError('intentional smoke-test failure')\n")
workflow.load = lambda name, location: acceptance
result, checks, trace, custom = workflow.run(original, .01, failed_package)
assert trace[0]['action'] == 'rollback_stop'
assert checks['accepted'] is False
assert analyze(result, .01)['faces'] == 5
assert recorder.steps[1]['status'] == 'rolled_back'
assert recorder.steps[1]['instructions']['calls'][0]['dictionaryId'] == 'duplicate'
recorder.finish(result, False)
assert recorder.steps[-1]['status'] == 'stopped'
print('PASS: failing modification is recorded as rolled_back; original 5-face shell retained and final step stopped.')
