import os
import sys
import json
import Rhino
# WORKBENCH is injected; this script prepares an explicitly artificial open test shell.
home=os.path.join(WORKBENCH,'repair-demo');sys.path.insert(0,os.path.join(home,'runtime'))
from scene import write_model,capture
from validation import analyze
doc=__rhino_doc__
doc.ModelUnitSystem=Rhino.UnitSystem.Millimeters;doc.ModelAbsoluteTolerance=.01
P=Rhino.Geometry.Point3d
def polygon(points):
    curve=Rhino.Geometry.PolylineCurve(points+[points[0]])
    faces=Rhino.Geometry.Brep.CreatePlanarBreps(curve,.01)
    if not faces:raise RuntimeError('Could not construct fixture wall')
    return faces[0]
# Six-edge bottom boundary: 0 -> 10 -> 4.6 mm along X, repeated on front/back.
walls=[
 polygon([P(0,0,0),P(55,0,10),P(100,0,4.6),P(100,0,35),P(0,0,35)]),
 polygon([P(0,65,0),P(55,65,10),P(100,65,4.6),P(100,65,35),P(0,65,35)]),
 polygon([P(0,0,0),P(0,65,0),P(0,65,35),P(0,0,35)]),
 polygon([P(100,0,4.6),P(100,65,4.6),P(100,65,35),P(100,0,35)]),
 polygon([P(0,0,35),P(100,0,35),P(100,65,35),P(0,65,35)])]
shells=list(Rhino.Geometry.Brep.JoinBreps(walls,.01))
info=analyze(shells,.01)
if len(shells)!=1 or not info['valid'] or info['closed'] or info['allBoundariesPlanar']:raise RuntimeError('Fixture must be valid and have a nonplanar bottom opening')
output=os.path.join(home,'samples','device-fold');os.makedirs(output,exist_ok=True)
write_model(os.path.join(output,'input.3dm'),shells);capture(doc,shells,os.path.join(output,'before.png'))
with open(os.path.join(output,'diagnosis.json'),'w',encoding='utf-8') as f:json.dump(info,f,ensure_ascii=False,indent=2)
materials=os.path.join(WORKBENCH,'现场演示素材')
write_model(os.path.join(materials,'02_长方盒_折角底部_未封底.3dm'),shells)
print(json.dumps({'path':output,'diagnosis':info},ensure_ascii=False))
