"""Generic execution, independent measurement, and capture for AI-authored construction.
JOB_DIR is injected by the UI backend. This file does not contain a bookshelf generator.
"""
import os
import json
import datetime
import System
import System.Drawing as Drawing
import Rhino

doc = __rhino_doc__


def read_json(name):
    with open(os.path.join(JOB_DIR,name),encoding='utf-8') as handle:
        return json.load(handle)


def write_json(name,value):
    filename=os.path.join(JOB_DIR,name)
    with open(filename+'.tmp','w',encoding='utf-8') as handle:
        json.dump(value,handle,ensure_ascii=False,indent=2)
    os.replace(filename+'.tmp',filename)


def progress(stage,detail):
    write_json('progress.json',{'stage':stage,'detail':detail})
    print(stage+': '+detail)


if any(True for obj in doc.Objects):
    raise RuntimeError('Use a fresh empty Rhino document; user geometry was not modified.')
spec=read_json('spec.json')
requirements=read_json('requirements.json')
plan=read_json('inspection-plan.json')
doc.ModelUnitSystem=Rhino.UnitSystem.Centimeters
doc.ModelAbsoluteTolerance=0.001
progress('building','Executing the project-specific Rhino program authored by OpenCode')
namespace={'__name__':'studio_construction'}
filename=os.path.join(JOB_DIR,'construction.py')
with open(filename,encoding='utf-8') as handle:
    exec(compile(handle.read(),filename,'exec'),namespace)
if not callable(namespace.get('build')):
    raise RuntimeError('construction.py must define build(doc,spec)')
manifest=namespace['build'](doc,spec)
if not isinstance(manifest,list):
    raise RuntimeError('build must return a component list')
components=[]
listed=set()
for entry in manifest:
    obj=doc.Objects.FindId(System.Guid(str(entry['id'])))
    if obj is None:
        raise RuntimeError('Manifest references missing geometry')
    if str(obj.Id) in listed:
        raise RuntimeError('Duplicate geometry in component manifest')
    listed.add(str(obj.Id))
    components.append({'object':obj,'role':str(entry.get('role','unclassified')),'name':str(entry.get('name',obj.Attributes.Name))})
for obj in doc.Objects:
    if str(obj.Id) not in listed and obj.Geometry.ObjectType in (Rhino.DocObjects.ObjectType.Brep,Rhino.DocObjects.ObjectType.Extrusion):
        components.append({'object':obj,'role':'unclassified','name':obj.Attributes.Name})
if not components:
    raise RuntimeError('Construction produced no geometry')
progress('validating','Independent inspector is measuring the generated Rhino geometry')
total=Rhino.Geometry.BoundingBox.Empty
for part in components:
    geometry=part['object'].Geometry
    if isinstance(geometry,Rhino.Geometry.Extrusion):
        geometry=geometry.ToBrep()
    part['geometry']=geometry
    part['bounds']=geometry.GetBoundingBox(True)
    total.Union(part['bounds'])
eps=doc.ModelAbsoluteTolerance
axes={'x':0,'y':1,'z':2}


def coordinate(point,index):
    return [point.X,point.Y,point.Z][index]


def dimension(axis):
    i=axes[axis]
    return coordinate(total.Max,i)-coordinate(total.Min,i)


def role_parts(role):
    return [part for part in components if part['role']==role]


def condition(actual,expected,operator):
    if operator=='le':return actual<=expected+eps
    if operator=='ge':return actual>=expected-eps
    return abs(actual-expected)<=eps


checks=[]
covered=set()
for key,axis,title in [('width','x','整体宽度'),('depth','y','整体深度')]:
    if key in requirements['parameters']:
        checks.append({'id':key,'parameter':key,'name':title,'actual':dimension(axis),'operator':'=','threshold':spec[key],'unit':'cm','pass':condition(dimension(axis),spec[key],'eq')})
        covered.add(key)
if 'heightLimit' in requirements['parameters']:
    checks.append({'id':'height','parameter':'heightLimit','name':'现场限高','actual':dimension('z'),'operator':'≤','threshold':spec['heightLimit'],'unit':'cm','pass':condition(dimension('z'),spec['heightLimit'],'le')})
    covered.add('heightLimit')
valid=sum(1 for part in components if isinstance(part['geometry'],Rhino.Geometry.Brep) and part['geometry'].IsValid and part['geometry'].IsSolid)
checks.append({'id':'geometry','name':'有效封闭构件','actual':valid,'operator':'=','threshold':len(components),'unit':'件','pass':valid==len(components)})

for index,rule in enumerate(plan.get('checks',[])):
    key=rule.get('parameter')
    if key:
        covered.add(key)
    kind=rule.get('kind')
    result={'id':'project_'+str(index),'parameter':key,'name':rule.get('title',kind),'detail':rule.get('detail','')}
    try:
        if kind=='manual':
            result.update({'pass':None,'status':'manual','detail':rule.get('detail','需设计师判断')})
        elif kind=='role_count':
            actual=len(role_parts(rule['role']))
            minimum=rule.get('minimum',1)
            result.update({'actual':actual,'operator':'≥','threshold':minimum,'unit':'件','pass':actual>=minimum and actual<=rule.get('maximum',actual)})
        elif kind=='opposite_sides':
            axis=axes[rule.get('axis','x')]
            lo=coordinate(total.Min,axis)
            hi=coordinate(total.Max,axis)
            fraction=max(0.01,min(0.3,float(rule.get('edgeFraction',0.15))))
            parts=role_parts(rule['role'])
            left=any(coordinate(part['bounds'].Center,axis)<=lo+(hi-lo)*fraction for part in parts)
            right=any(coordinate(part['bounds'].Center,axis)>=hi-(hi-lo)*fraction for part in parts)
            actual=int(left)+int(right)
            result.update({'actual':actual,'operator':'=','threshold':2,'unit':'侧','pass':actual==2,'detail':rule.get('detail','仅检查两侧构件的存在及位置，不代表承载安全已验证。')})
        elif kind=='bbox_dimension':
            actual=dimension(rule['axis'])
            operator=rule.get('operator','eq')
            result.update({'actual':actual,'operator':{'eq':'=','le':'≤','ge':'≥'}[operator],'threshold':rule['expected'],'unit':'cm','pass':condition(actual,rule['expected'],operator)})
        elif kind=='part_thickness':
            parts=role_parts(rule['role'])
            values=[min(part['bounds'].Max.X-part['bounds'].Min.X,part['bounds'].Max.Y-part['bounds'].Min.Y,part['bounds'].Max.Z-part['bounds'].Min.Z) for part in parts]
            result.update({'actual':min(values) if values else 0,'operator':'=','threshold':rule['expected'],'unit':'cm','pass':bool(values) and all(condition(value,rule['expected'],'eq') for value in values)})
        elif kind in ('region_empty','region_occupied'):
            box=rule['box']
            lower=list(box['min']);upper=list(box['max'])
            if box.get('normalized'):
                lower=[coordinate(total.Min,i)+lower[i]*(coordinate(total.Max,i)-coordinate(total.Min,i)) for i in range(3)]
                upper=[coordinate(total.Min,i)+upper[i]*(coordinate(total.Max,i)-coordinate(total.Min,i)) for i in range(3)]
            probe=Rhino.Geometry.BoundingBox(Rhino.Geometry.Point3d(*lower),Rhino.Geometry.Point3d(*upper))
            if not probe.IsValid or any(upper[i]<=lower[i] for i in range(3)):
                raise ValueError('Invalid inspection region')
            overlap=Rhino.Geometry.BoundingBox.Intersection(total,probe)
            if not overlap.IsValid or any(coordinate(overlap.Max,i)-coordinate(overlap.Min,i)<=eps for i in range(3)):
                raise ValueError('Inspection region must overlap the actual model bounds')
            probe_brep=Rhino.Geometry.Box(probe).ToBrep()
            volume=0.0
            for part in components:
                if not Rhino.Geometry.BoundingBox.Intersection(part['bounds'],probe).IsValid:
                    continue
                intersections=Rhino.Geometry.Brep.CreateBooleanIntersection(part['geometry'],probe_brep,eps)
                if intersections is None:
                    raise RuntimeError('Boolean intersection failed; region check requires review')
                for intersection in intersections:
                    mass=Rhino.Geometry.VolumeMassProperties.Compute(intersection)
                    if mass:
                        volume+=abs(mass.Volume)
            occupied=volume>max(0.001,eps**3)
            result.update({'actual':round(volume,6),'operator':'=' if kind=='region_empty' else '>','threshold':0,'unit':'cm³','pass':not occupied if kind=='region_empty' else occupied,'detail':'实际几何与指定检测区域的实体交集体积。'})
        else:
            raise ValueError('Unknown inspection kind '+str(kind))
    except Exception as error:
        result.update({'pass':None,'status':'manual','detail':'自动检查未完成：'+str(error)})
    checks.append(result)

for key in requirements['parameters']:
    if key not in covered:
        title=requirements['parameterSchema']['properties'][key]['title']
        checks.append({'id':'coverage_'+key,'parameter':key,'name':title,'pass':None,'status':'manual','detail':'该要求尚未获得自动几何验证，请人工核对模型及构造程序。'})

progress('capturing','Capturing the actual Rhino viewport after project-specific construction')
view=doc.Views.ActiveView
viewport=view.ActiveViewport
mode=Rhino.Display.DisplayModeDescription.FindByName('Shaded')
if mode:viewport.DisplayMode=mode
viewport.ConstructionGridVisible=False
viewport.ConstructionAxesVisible=False
viewport.WorldAxesIconVisible=False
target=total.Center
offset=Rhino.Geometry.Vector3d(dimension('x')*1.4,-max(dimension('x'),dimension('y'))*2,dimension('z')*.85)
viewport.SetCameraLocations(target,target+offset)
frame=Rhino.Geometry.BoundingBox(total.Min,total.Max)
frame.Inflate(max(dimension('x'),dimension('z'))*.08)
viewport.ZoomBoundingBox(frame)
doc.Views.Redraw()
capture=Rhino.Display.ViewCapture()
capture.Width=1200;capture.Height=900
capture.DrawAxes=False;capture.DrawGrid=False;capture.DrawGridAxes=False
bitmap=capture.CaptureToBitmap(view)
if bitmap is None:raise RuntimeError('No viewport image returned')
try:bitmap.Save(os.path.join(JOB_DIR,'preview.png'),Drawing.Imaging.ImageFormat.Png)
finally:bitmap.Dispose()
options=Rhino.FileIO.FileWriteOptions();options.SuppressDialogBoxes=True
if not doc.WriteFile(os.path.join(JOB_DIR,'model.3dm'),options):raise RuntimeError('Could not save model.3dm')
report={'source':'Independent Rhino geometry inspector','codegen':True,'units':'cm','spec':spec,
        'measured':{'width':dimension('x'),'depth':dimension('y'),'height':dimension('z')},
        'objectCount':len(components),'checks':checks,'interpretations':plan.get('interpretations',[]),
        'components':[{'id':str(part['object'].Id),'role':part['role'],'name':part['name']} for part in components],
        'scope':'检查几何属性与构造存在性；不等同于承重、连接或抗倾覆安全验证。',
        'at':datetime.datetime.now().isoformat(),'artifacts':['construction.py','inspection-plan.json','model.3dm','preview.png','report.json']}
write_json('report.json',report)
progress('complete','Saved AI-authored construction, actual model, screenshot and independent checks')
print(json.dumps(report,ensure_ascii=False))
