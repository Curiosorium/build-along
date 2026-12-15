import math
import Rhino.Geometry as G


def build(plan, record_step):
    w, l, h = [plan['dimensionsMm'][axis] for axis in ('width', 'length', 'height')]
    tol = .01
    shell_height = h * .90
    shell = G.Sphere(G.Point3d(0, 0, 0), 1).ToNurbsSurface().ToBrep()
    shell.Transform(G.Transform.Scale(G.Plane.WorldXY, w/2, l/2, shell_height))
    shell.Transform(G.Transform.Translation(w/2, l/2, 0))
    slab = G.Brep.CreateFromBox(G.BoundingBox(G.Point3d(-1,-1,0), G.Point3d(w+1,l+1,h+1)))
    body = list(G.Brep.CreateBooleanIntersection(shell, slab, tol) or [])
    if len(body) != 1:
        raise ValueError('Could not construct upper mouse shell')
    parts = [{'name':'拱起外壳', 'role':'body', 'brep':body[0]}]
    record_step('建立拱起的主体外壳', parts, '用连续弧形曲面形成手掌接触的背部，再把底部截平。这是概念造型，不是精确还原。')
    for side, low, high in [('左', .04*w, .5*w-.7), ('右', .5*w+.7, .96*w)]:
        tool = G.Brep.CreateFromBox(G.BoundingBox(G.Point3d(low, .03*l, .38*h), G.Point3d(high, .47*l, h+1)))
        button = list(G.Brep.CreateBooleanIntersection(body[0], tool, tol) or [])
        if len(button) != 1:
            raise ValueError('Could not derive curved button')
        remains = list(G.Brep.CreateBooleanDifference(parts[0]['brep'], button[0], tol) or [])
        if len(remains) != 1:
            raise ValueError('Could not split button from body')
        parts[0]['brep'] = remains[0]
        button[0].Transform(G.Transform.Translation(0, 0, .3))
        parts.append({'name':side+'主按键', 'role':'button_'+('left' if side=='左' else 'right'), 'brep':button[0]})
        record_step('分出'+side+'主按键', parts, '沿外壳弧面分出独立按键，并留出细小分缝。每个按键仍是可编辑的封闭部件。')
    radius = h*.12
    plane = G.Plane(G.Point3d(w/2-w*.04, l*.30, h-radius), G.Vector3d.YAxis, G.Vector3d.ZAxis)
    wheel = G.Cylinder(G.Circle(plane, radius), w*.08).ToBrep(True, True)
    parts.append({'name':'滚轮', 'role':'wheel', 'brep':wheel})
    record_step('加入滚轮并观察整体关系', parts, '在左右主按键之间加入独立滚轮。概念模型表达主要外观，内部机械和侧键尚未构造。')
    return parts
