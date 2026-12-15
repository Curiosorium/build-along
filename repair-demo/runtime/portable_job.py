import os
import sys
import json
import hashlib
import datetime
import importlib.util
import Rhino
sys.dont_write_bytecode=True
sys.path.insert(0,os.path.join(ROOT_DIR,'runtime'))
for runtime_name in ('validation','scene','command_trace','learning'):
    runtime_spec=importlib.util.spec_from_file_location(runtime_name,os.path.join(ROOT_DIR,'runtime',runtime_name+'.py'))
    runtime_module=importlib.util.module_from_spec(runtime_spec);sys.modules[runtime_name]=runtime_module;runtime_spec.loader.exec_module(runtime_module)
from validation import analyze,evaluate,samples,point_distance
from scene import read_model,capture,write_model
doc=__rhino_doc__


def read(name):
    with open(os.path.join(JOB_DIR,name),encoding='utf-8') as f:return json.load(f)


def write(name,value):
    dest=os.path.join(JOB_DIR,name)
    with open(dest+'.tmp','w',encoding='utf-8') as f:json.dump(value,f,ensure_ascii=False,indent=2)
    os.replace(dest+'.tmp',dest)


def progress(stage,detail):
    write('progress.json',{'stage':stage,'detail':detail});print(stage+': '+detail)


config=read('job.json');original=read_model(config['input']);tolerance=.01
doc.ModelUnitSystem=Rhino.UnitSystem.Millimeters;doc.ModelAbsoluteTolerance=tolerance
if ACTION=='inspect':
    diagnosis=analyze(original,tolerance);write('diagnosis.json',diagnosis)
    edges=[edge for brep in original for edge in brep.DuplicateNakedEdgeCurves(True,True)]
    loops=list(Rhino.Geometry.Curve.JoinCurves(edges,tolerance)) if edges else []
    geometry=[]
    for curve in loops:
        poly=curve.TryGetPolyline();points=list(poly[1]) if poly[0] else [segment.PointAtStart for segment in (curve.DuplicateSegments() or [curve])]
        if len(points)>1 and points[0].DistanceTo(points[-1])<=tolerance:points=points[:-1]
        geometry.append({'closed':curve.IsClosed,'planar':curve.TryGetPlane(tolerance)[0],'polyline':poly[0],
                         'vertices':[[p.X,p.Y,p.Z] for p in points]})
    write('geometry.json',{'units':'mm','boundaryLoops':geometry})
    capture(doc,original,os.path.join(JOB_DIR,'before.png'))
    progress('diagnosed','实际输入已诊断，修复前截图已保存')
    print(json.dumps(diagnosis,ensure_ascii=False))
elif ACTION=='repair':
    selection=read('selection.json')
    if not selection.get('applicable'):raise RuntimeError(selection.get('reason','上传流程不适用于本模型'))
    package=os.path.join(JOB_DIR,config.get('packageDirectory','candidate' if config['mode']=='create' else 'imported'))
    files=['repair.py','acceptance.py','workflow.py','validation.py','workflow.json','manifest.json','CAPABILITY.md']
    def digest():
        h=hashlib.sha256()
        for name in files:
            h.update(name.encode('utf-8'))
            with open(os.path.join(package,name),'rb') as f:h.update(f.read())
        return h.hexdigest()
    before_hash=digest()
    with open(os.path.join(package,'manifest.json'),encoding='utf-8') as f:manifest=json.load(f)
    if selection.get('strategy') in ('create','adapt'):
        import ast
        with open(os.path.join(package,'repair.py'),encoding='utf-8') as f:repair_tree=ast.parse(f.read())
        if not any(isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id=='record_step' for node in ast.walk(repair_tree)):
            raise RuntimeError('教学流程缺少record_step调用：请在每次实际几何修改后记录完整场景和通俗说明，再执行修复。')
    if selection.get('capabilityId')!=manifest['id'] or selection.get('version')!=manifest['version']:raise RuntimeError('AI选择与本次流程文件的ID/版本不匹配')
    spec=importlib.util.spec_from_file_location('portable_flow',os.path.join(package,'workflow.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    from learning import StepRecorder
    recorder=StepRecorder(doc,JOB_DIR,original,tolerance)
    module.step_recorder=recorder
    progress('repairing','执行流程文件中的修复与验收循环')
    result,loop_check,trace,custom=module.run(original,tolerance,package)
    if digest()!=before_hash:raise RuntimeError('执行时流程包被修改，无法核对复用')
    independent=evaluate(original,result,tolerance)
    independent['accepted']=independent['accepted'] and loop_check['accepted']
    recorder.finish(result,independent['accepted'])
    progress('validating','独立验收真实几何，核对AI生成的验收结果')
    capture(doc,result,os.path.join(JOB_DIR,'after.png'),original)
    write_model(os.path.join(JOB_DIR,'result.3dm'),result)
    with open(os.path.join(package,'repair.py'),'rb') as f:repair_hash=hashlib.sha256(f.read()).hexdigest()
    with open(os.path.join(package,'acceptance.py'),'rb') as f:acceptance_hash=hashlib.sha256(f.read()).hexdigest()
    patches=[]
    for bi,brep in enumerate(result):
        for fi,face in enumerate(brep.Faces):
            points=samples([face.DuplicateFace(False)],3)
            if any(point_distance(p,original)>tolerance*2 for p in points):
                plane=face.TryGetPlane(tolerance)
                patches.append({'brep':bi,'face':fi,'planar':plane[0],
                  'normal':[plane[1].Normal.X,plane[1].Normal.Y,plane[1].Normal.Z] if plane[0] else None,
                  'area':Rhino.Geometry.AreaMassProperties.Compute(face.DuplicateFace(False)).Area})
    report={'accepted':independent['accepted'],'before':analyze(original,tolerance),'after':independent,'trace':trace,'customAcceptance':custom,
      'selection':selection,'packageHash':before_hash,'mode':config['mode'],'units':'mm','tolerance':tolerance,'at':datetime.datetime.now().isoformat(),'patches':patches,
      'capability':{'id':manifest['id'],'version':manifest['version'],'path':package,'repairHash':repair_hash,'acceptanceHash':acceptance_hash,
                    'workflowEntrypoint':os.path.join(package,'workflow.py')},
      'checks':[{'title':'有效几何','pass':independent['valid']},{'title':'封闭实体','pass':independent['closed']},
                {'title':'裸边归零','pass':independent['nakedEdges']==0},{'title':'原有曲面保持（近似检查）','pass':independent['originalPreserved']}]
    }
    write('report.json',report);write('workflow-trace.json',trace)
    progress('complete' if report['accepted'] else 'stopped','修复和验收已完成' if report['accepted'] else '安全停止，未通过全部验收')
    print(json.dumps(report,ensure_ascii=False))
else:raise RuntimeError('未知操作')
