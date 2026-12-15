import math
import Rhino


def bounds(breps):
    box=Rhino.Geometry.BoundingBox.Empty
    for brep in breps:box.Union(brep.GetBoundingBox(True))
    return box


def samples(breps,count=5):
    points=[]
    for brep in breps:
        for face in brep.Faces:
            u,v=face.Domain(0),face.Domain(1)
            for i in range(count):
                for j in range(count):
                    a=u.ParameterAt((i+.5)/count);b=v.ParameterAt((j+.5)/count)
                    if face.IsPointOnFace(a,b)!=Rhino.Geometry.PointFaceRelation.Exterior:
                        points.append(face.PointAt(a,b))
    return points


def point_distance(point,breps):
    best=float('inf')
    for brep in breps:
        for face in brep.Faces:
            found=face.ClosestPoint(point)
            if found[0]:best=min(best,point.DistanceTo(face.PointAt(found[1],found[2])))
    return best


def analyze(breps,tolerance):
    edges=[]
    for brep in breps:edges.extend(list(brep.DuplicateNakedEdgeCurves(True,False)))
    loops=list(Rhino.Geometry.Curve.JoinCurves(edges,tolerance)) if edges else []
    planar=[]
    for curve in loops:
        result=curve.TryGetPlane(tolerance)
        planar.append(bool(curve.IsClosed and result[0]))
    box=bounds(breps)
    area=sum(Rhino.Geometry.AreaMassProperties.Compute(brep).Area for brep in breps)
    return {'objects':len(breps),'faces':sum(b.Faces.Count for b in breps),'valid':bool(breps) and all(b.IsValid for b in breps),
            'closed':bool(breps) and all(b.IsSolid for b in breps),'nakedEdges':sum(1 for b in breps for e in b.Edges if e.Valence==Rhino.Geometry.EdgeAdjacency.Naked),
            'boundaryLoops':len(loops),'planarClosedLoops':sum(planar),'allBoundariesPlanar':bool(loops) and all(planar),
            'surfaceArea':area,'bounds':{'min':[box.Min.X,box.Min.Y,box.Min.Z],'max':[box.Max.X,box.Max.Y,box.Max.Z]}}


def evaluate(original,candidate,tolerance):
    data=analyze(candidate,tolerance)
    old=analyze(original,tolerance)
    points=samples(original)
    maximum=max([point_distance(point,candidate) for point in points] or [float('inf')])
    a,b=bounds(original),bounds(candidate)
    box_difference=max(a.Min.DistanceTo(b.Min),a.Max.DistanceTo(b.Max))
    preserved=maximum<=tolerance*2 and box_difference<=tolerance*2 and data['surfaceArea']>=old['surfaceArea']-tolerance*tolerance
    data.update({'maxSampledDeviation':maximum,'sampleCount':len(points),'boundsDeviation':box_difference,'originalPreserved':preserved})
    data['accepted']=data['valid'] and data['closed'] and data['nakedEdges']==0 and preserved
    return data
