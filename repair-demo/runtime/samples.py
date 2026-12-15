import os
import sys
import json
import Rhino

# ROOT_DIR is injected by the backend. This produces openly labelled test fixtures.
sys.dont_write_bytecode=True
sys.path.insert(0,os.path.join(ROOT_DIR,'runtime'))
from scene import capture,write_model
from validation import analyze
doc=__rhino_doc__
doc.ModelUnitSystem=Rhino.UnitSystem.Millimeters;doc.ModelAbsoluteTolerance=.01
folder=os.path.join(ROOT_DIR,'samples');os.makedirs(folder,exist_ok=True)

sphere=Rhino.Geometry.Sphere(Rhino.Geometry.Point3d.Origin,1).ToBrep()
sphere.Transform(Rhino.Geometry.Transform.Scale(Rhino.Geometry.Plane.WorldXY,60,35,32))
cut=Rhino.Geometry.PlaneSurface(Rhino.Geometry.Plane.WorldXY,Rhino.Geometry.Interval(-100,100),Rhino.Geometry.Interval(-100,100)).ToBrep()
pieces=sphere.Split(cut,.01)
dome=[b for b in pieces if b.GetBoundingBox(True).Center.Z>0][0]

rectangle=Rhino.Geometry.Rectangle3d(Rhino.Geometry.Plane.WorldXY,100,65).ToNurbsCurve()
rounded=Rhino.Geometry.Curve.CreateFilletCornersCurve(rectangle,10,.01,.01)
if rounded is None:raise RuntimeError('Could not create rounded profile')
wall=Rhino.Geometry.Surface.CreateExtrusion(rounded,Rhino.Geometry.Vector3d(0,0,28)).ToBrep()
top=rounded.DuplicateCurve();top.Transform(Rhino.Geometry.Transform.Translation(0,0,28))
caps=Rhino.Geometry.Brep.CreatePlanarBreps(top,.01)
housing=list(Rhino.Geometry.Brep.JoinBreps([wall]+list(caps),.01))
fixtures=[('mouse','鼠标形态测试壳',[dome]),('device','圆角设备测试壳',housing)]
items=[]
for key,title,breps in fixtures:
    destination=os.path.join(folder,key);os.makedirs(destination,exist_ok=True)
    write_model(os.path.join(destination,'input.3dm'),breps)
    capture(doc,breps,os.path.join(destination,'before.png'))
    info=analyze(breps,.01)
    if info['closed'] or not info['allBoundariesPlanar']:raise RuntimeError('Fixture must have a simple planar opening')
    with open(os.path.join(destination,'diagnosis.json'),'w',encoding='utf-8') as f:json.dump(info,f,ensure_ascii=False,indent=2)
    items.append({'id':key,'title':title,'diagnosis':info})
with open(os.path.join(folder,'catalog.json'),'w',encoding='utf-8') as f:json.dump(items,f,ensure_ascii=False,indent=2)
print(json.dumps(items,ensure_ascii=False))
