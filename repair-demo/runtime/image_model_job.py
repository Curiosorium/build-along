import os
import sys
import json
import hashlib
import importlib.util
import Rhino

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(ROOT_DIR, 'runtime'))
for runtime_name in ('validation', 'scene', 'command_trace', 'learning'):
    runtime_spec = importlib.util.spec_from_file_location(runtime_name, os.path.join(ROOT_DIR, 'runtime', runtime_name + '.py'))
    runtime_module = importlib.util.module_from_spec(runtime_spec)
    sys.modules[runtime_name] = runtime_module
    runtime_spec.loader.exec_module(runtime_module)
from learning import StepRecorder
from scene import capture, write_model
from validation import analyze, bounds
from command_trace import load_teaching_module, validate_construction_source

doc = __rhino_doc__
if any(True for obj in doc.Objects):
    raise RuntimeError('图片建模必须使用全新空白文档，不改动用户已有模型')


def write(name, value):
    target = os.path.join(JOB_DIR, name)
    with open(target + '.tmp', 'w', encoding='utf-8') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
    os.replace(target + '.tmp', target)


def progress(stage, detail):
    write('progress.json', {'stage': stage, 'detail': detail})
    print(stage + ': ' + detail)


with open(os.path.join(JOB_DIR, 'plan.json'), encoding='utf-8') as stream:
    plan = json.load(stream)
size = plan['dimensionsMm']
doc.ModelUnitSystem = Rhino.UnitSystem.Millimeters
doc.ModelAbsoluteTolerance = .01
frame = Rhino.Geometry.BoundingBox(Rhino.Geometry.Point3d(0, 0, 0), Rhino.Geometry.Point3d(size['width'], size['length'], size['height']))
recorder = StepRecorder(doc, JOB_DIR, [], .01, frame_box=frame, view_direction=(1.4, -1.8, 1.2))
recorder.save_models = True
selected_path = plan.get('selectedPath')
if selected_path:
    recorder.context = {'learningPath': {'id': selected_path['id'], 'title': selected_path['title'], 'method': selected_path['method']}}
filename = os.path.join(JOB_DIR, 'construction.py')
with open(filename, 'rb') as stream:
    source_hash = hashlib.sha256(stream.read()).hexdigest()


def geometry(parts):
    if not isinstance(parts, list) or not parts:
        raise ValueError('请返回非空的部件列表')
    result = []
    for part in parts:
        if not isinstance(part, dict) or not isinstance(part.get('brep'), Rhino.Geometry.Brep):
            raise ValueError('每个部件须含name、role和实际Brep')
        if not part.get('name') or not part.get('role'):
            raise ValueError('每个部件需要名称和用途角色')
        if not part['brep'].IsValid:
            raise ValueError('生成了无效Brep：' + str(part['name']))
        result.append(part['brep'])
    return result


def record_step(title, parts, explanation):
    recorder.record(title, geometry(parts), explanation)
    recorder.steps[-1]['components'] = [{'name': str(p['name']), 'role': str(p['role'])} for p in parts]
    recorder.flush()


progress('building', '在空白Rhino文档中构造参考图片的概念模型')
try:
    with open(filename, encoding='utf-8-sig') as source:
        validate_construction_source(source.read())
    module = load_teaching_module('image_construction', filename, recorder.command_trace)
    parts = module.build(plan, record_step)
    breps = geometry(parts)
    if not recorder.steps:
        raise RuntimeError('建模程序未记录教学步骤；请在每次实际形态变化后调用record_step')
except Exception as error:
    recorder.failure(error)
    raise
with open(filename, 'rb') as stream:
    if hashlib.sha256(stream.read()).hexdigest() != source_hash:
        raise RuntimeError('建模源码在执行中发生变化')
progress('validating', '独立检查实际部件、整体尺寸和几何有效性')
analysis = analyze(breps, .01)
box = bounds(breps)
measured = {'width': box.Max.X - box.Min.X, 'length': box.Max.Y - box.Min.Y, 'height': box.Max.Z - box.Min.Z}
checks = [{'title': '生成非空且有效的可编辑Brep', 'pass': bool(breps) and analysis['valid']},
          {'title': '各部件形成封闭实体', 'pass': analysis['closed']},
          {'title': '裸边归零', 'pass': analysis['nakedEdges'] == 0}]
for axis in ('length', 'width', 'height'):
    tolerance = max(1.0, size[axis] * .02)
    checks.append({'title': {'length': '长度', 'width': '宽度', 'height': '高度'}[axis] + '符合确认的概念尺寸',
                   'actual': measured[axis], 'expected': size[axis], 'tolerance': tolerance,
                   'pass': abs(measured[axis] - size[axis]) <= tolerance})
if recorder.command_trace.pending:
    recorder.record('返回的建模结果', breps, '查看最后一次截图之后实际执行的调用与返回形态。', kind='iteration')
observed = set()
for step in recorder.steps:
    for call in step.get('instructions', {}).get('calls', []):
        result = call.get('result')
        usable = result is not None and result is not False and not (isinstance(result, dict) and result.get('count') == 0)
        if call.get('status') == 'returned' and usable:
            observed.add(call.get('dictionaryId'))
path_evidence = None
if selected_path:
    for instruction in selected_path['coreInstructions']:
        checks.append({'title': '实际使用所选路径操作：' + instruction['title'], 'pass': instruction['id'] in observed})
    path_evidence = {'id': selected_path['id'], 'title': selected_path['title'], 'method': selected_path['method'],
                     'coreInstructionIds': selected_path['coreInstructionIds'],
                     'observedInstructionIds': sorted(value for value in observed if value),
                     'coreOperationsObserved': all(value in observed for value in selected_path['coreInstructionIds']),
                     'scope': '核对关键操作确实调用并返回可用结果，不证明所有操作与最终形状的完整因果关系'}
accepted = all(check['pass'] for check in checks)
for step in recorder.steps:
    if step['status'] == 'pending':
        step['status'] = 'kept' if accepted else 'rejected'
recorder.flush()
recorder.record('生成后的概念模型', breps, '几何检查与目标核对是两件事。请观察整体轮廓、部件关系和空间布局是否符合目标，再比较不同方法的过程。', kind='result')
recorder.steps[-1]['status'] = 'accepted' if accepted else 'stopped'
recorder.flush()
capture(doc, breps, os.path.join(JOB_DIR, 'after.png'), frame_box=frame, view_direction=(1.4, -1.8, 1.2))
write_model(os.path.join(JOB_DIR, 'result.3dm'), breps, names=[str(part['name']) for part in parts])
write('report.json', {'accepted': accepted, 'after': analysis, 'measuredMm': measured,
      'dimensionsMm': size, 'dimensionBasis': plan['dimensionBasis'], 'checks': checks,
      'components': [{'name': str(part['name']), 'role': str(part['role'])} for part in parts],
      'sourceHash': source_hash, 'planFileHash': hashlib.sha256(open(os.path.join(JOB_DIR, 'plan.json'), 'rb').read()).hexdigest(),
      'teachingPath': path_evidence, 'visualReviewRequired': True, 'manualChecks': plan['manualChecks']})
progress('complete' if accepted else 'stopped', '概念模型已生成，等待人工核对目标' if accepted else '未通过几何或路径检查，请修正建模程序')
