import os
import Rhino
import System.Drawing as Drawing
from validation import bounds,samples,point_distance


def attrs(name,color):
    a=Rhino.DocObjects.ObjectAttributes();a.Name=name;a.ObjectColor=Drawing.Color.FromArgb(*color)
    a.ColorSource=Rhino.DocObjects.ObjectColorSource.ColorFromObject
    a.SetUserString('repair_demo_owned','true')
    return a


def capture(doc,breps,filename,original=None,frame_breps=None,frame_box=None,view_direction=None):
    # Only remove objects belonging to this isolated demo scene.
    for obj in list(doc.Objects):
        if obj.Attributes.GetUserString('repair_demo_owned')=='true':doc.Objects.Delete(obj.Id,True)
        else:raise RuntimeError('Use an empty Rhino document, not a user project')
    for i,brep in enumerate(breps):
        for j,face in enumerate(brep.Faces):
            patch=False
            if original is not None:
                points=samples([face.DuplicateFace(False)],3)
                patch=any(point_distance(p,original)>.02 for p in points)
            color=(73,171,132) if patch else (185,192,190)
            doc.Objects.AddBrep(face.DuplicateFace(False),attrs(('patch' if patch else 'surface')+'_%d_%d'%(i,j),color))
    if original is None:
        for brep in breps:
            for edge in brep.DuplicateNakedEdgeCurves(True,False):doc.Objects.AddCurve(edge,attrs('naked_boundary',(225,65,48)))
    box=frame_box if frame_box is not None else bounds(frame_breps if frame_breps is not None else breps)
    size=box.Max-box.Min
    view=doc.Views.ActiveView;vp=view.ActiveViewport
    mode=Rhino.Display.DisplayModeDescription.FindByName('Shaded')
    if mode:vp.DisplayMode=mode
    vp.ConstructionGridVisible=False;vp.ConstructionAxesVisible=False;vp.WorldAxesIconVisible=False
    target=box.Center
    # Look at the open bottom so the actual patch is clearly visible.
    offset=Rhino.Geometry.Vector3d(size.X*1.1,-size.Y*1.8,-max(size.X,size.Y)*1.1) if view_direction is None else Rhino.Geometry.Vector3d(size.X*view_direction[0],size.Y*view_direction[1],max(size.X,size.Y)*view_direction[2])
    vp.SetCameraLocations(target,target+offset)
    frame=Rhino.Geometry.BoundingBox(box.Min,box.Max);frame.Inflate(max(size.X,size.Y)*.08);vp.ZoomBoundingBox(frame)
    doc.Views.Redraw()
    cap=Rhino.Display.ViewCapture();cap.Width=1100;cap.Height=800;cap.DrawAxes=False;cap.DrawGrid=False;cap.DrawGridAxes=False
    bitmap=cap.CaptureToBitmap(view)
    if bitmap is None:raise RuntimeError('Rhino returned no screenshot')
    try:bitmap.Save(filename,Drawing.Imaging.ImageFormat.Png)
    finally:bitmap.Dispose()


def write_model(path,breps,names=None):
    file=Rhino.FileIO.File3dm();file.Settings.ModelUnitSystem=Rhino.UnitSystem.Millimeters;file.Settings.ModelAbsoluteTolerance=.01
    for i,brep in enumerate(breps):file.Objects.AddBrep(brep,attrs(names[i] if names else 'repaired_shell_%d'%i,(170,185,177)))
    if not file.Write(path,8):raise RuntimeError('Failed to save '+path)


def read_model(path):
    file=Rhino.FileIO.File3dm.Read(path)
    if file is None:raise RuntimeError('Cannot read input .3dm')
    breps=[]
    scale=Rhino.RhinoMath.UnitScale(file.Settings.ModelUnitSystem,Rhino.UnitSystem.Millimeters)
    for obj in file.Objects:
        geometry=obj.Geometry
        if isinstance(geometry,Rhino.Geometry.Extrusion):geometry=geometry.ToBrep()
        if isinstance(geometry,Rhino.Geometry.Brep):
            duplicate=geometry.DuplicateBrep()
            if abs(scale-1)>1e-12:duplicate.Transform(Rhino.Geometry.Transform.Scale(Rhino.Geometry.Point3d.Origin,scale))
            breps.append(duplicate)
        elif not isinstance(geometry,(Rhino.Geometry.Curve,Rhino.Geometry.TextDot)):
            raise RuntimeError('This repair capability handles Breps, not mesh repair')
    if not breps:raise RuntimeError('No Brep shell found in input')
    return breps
