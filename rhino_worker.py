"""Executed inside the fresh Rhino document selected by OpenCode's Rhino tool.

JOB_DIR is injected by the local UI server. No scriptcontext or global ActiveDoc.
"""
import os
import json
import datetime
import Rhino
import System.Drawing as Drawing

doc = __rhino_doc__


def write_json(name, data):
    destination = os.path.join(JOB_DIR, name)
    temporary = destination + '.tmp'
    with open(temporary, 'w', encoding='utf-8') as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
    os.replace(temporary, destination)


def progress(stage, detail):
    write_json('progress.json', {'stage': stage, 'detail': detail})
    print(stage + ': ' + detail)


with open(os.path.join(JOB_DIR, 'spec.json'), encoding='utf-8') as handle:
    spec = json.load(handle)

if any(True for obj in doc.Objects):
    raise RuntimeError('This task requires a fresh, empty Rhino document. Existing user geometry was not modified.')

progress('building', 'Rhino is constructing individual editable boards')
doc.ModelUnitSystem = Rhino.UnitSystem.Centimeters
doc.ModelAbsoluteTolerance = 0.001
w, d, n, t, c = spec['width'], spec['depth'], int(spec['levels']), spec['thickness'], spec['clearance']
h = n*c + (n+1)*t
layer = Rhino.DocObjects.Layer()
layer.Name = 'Shelf / editable boards'
layer.Color = Drawing.Color.FromArgb(192, 164, 126)
layer_index = doc.Layers.Add(layer)
boards = []


def board(name, x, y, z, width, depth, height):
    box = Rhino.Geometry.Box(Rhino.Geometry.Plane.WorldXY,
                             Rhino.Geometry.Interval(x, x+width),
                             Rhino.Geometry.Interval(y, y+depth),
                             Rhino.Geometry.Interval(z, z+height))
    attributes = Rhino.DocObjects.ObjectAttributes()
    attributes.Name = name
    attributes.LayerIndex = layer_index
    attributes.SetUserString('studio_job', JOB_DIR)
    identifier = doc.Objects.AddBrep(box.ToBrep(), attributes)
    obj = doc.Objects.FindId(identifier)
    if obj is None:
        raise RuntimeError('Failed to add board ' + name)
    boards.append(obj)
    return obj


left = board('side_left', 0, 0, 0, t, d, h)
right = board('side_right', w-t, 0, 0, t, d, h)
horizontal = [board('shelf_%02d' % i, t, 0, i*(c+t), w-2*t, d, t) for i in range(n+1)]
partition_objects = []
for layout in spec.get('dividers', []):
    level, segments = int(layout['level']), int(layout['segments'])
    cell_width = (w-2*t-(segments-1)*t)/segments
    objects = []
    for index in range(1, segments):
        x = t+index*cell_width+(index-1)*t
        z = (level-1)*(c+t)+t
        objects.append(board('divider_level_%02d_%02d' % (level,index), x, 0, z, t, d, c))
    partition_objects.append((layout, objects))
doc.Views.Redraw()
progress('validating', 'Measuring the generated Rhino geometry and checking project thresholds')

# Independent measurements from document geometry, not a verbal model judgement.
boxes = [obj.Geometry.GetBoundingBox(True) for obj in boards]
total = Rhino.Geometry.BoundingBox.Empty
for bounds in boxes:
    total.Union(bounds)
horizontal_boxes = sorted([obj.Geometry.GetBoundingBox(True) for obj in horizontal], key=lambda b:b.Min.Z)
clearances = [horizontal_boxes[i+1].Min.Z - horizontal_boxes[i].Max.Z for i in range(len(horizontal_boxes)-1)]
minimum_clearance = min(clearances)
thicknesses = [b.Max.Z-b.Min.Z for b in horizontal_boxes]
for obj in [left, right]:
    bounds = obj.Geometry.GetBoundingBox(True)
    thicknesses.append(bounds.Max.X-bounds.Min.X)
for _, objects in partition_objects:
    for obj in objects:
        bounds = obj.Geometry.GetBoundingBox(True)
        thicknesses.append(bounds.Max.X-bounds.Min.X)
measured_thickness = min(thicknesses)
measured_height = total.Max.Z-total.Min.Z
valid = all(obj.Geometry.IsValid and obj.Geometry.IsSolid for obj in boards)
eps = doc.ModelAbsoluteTolerance
partition_measurements = []
for layout, objects in partition_objects:
    level, segments = int(layout['level']), int(layout['segments'])
    bounds = sorted([obj.Geometry.GetBoundingBox(True) for obj in objects], key=lambda b:b.Min.X)
    left_bound = left.Geometry.GetBoundingBox(True).Max.X
    right_bound = right.Geometry.GetBoundingBox(True).Min.X
    cell_widths = []
    previous = left_bound
    for box in bounds:
        cell_widths.append(box.Min.X-previous)
        previous = box.Max.X
    cell_widths.append(right_bound-previous)
    lower, upper = horizontal_boxes[level-1].Max.Z, horizontal_boxes[level].Min.Z
    equal_cells = max(cell_widths)-min(cell_widths)<=eps and min(cell_widths)>eps
    located = all(abs(box.Min.Z-lower)<=eps and abs(box.Max.Z-upper)<=eps and
                  abs(box.Min.Y-total.Min.Y)<=eps and abs(box.Max.Y-total.Max.Y)<=eps for box in bounds)
    passed = len(bounds)==segments-1 and equal_cells and located
    partition_measurements.append({'level':level,'segments':len(bounds)+1,'dividerCount':len(bounds),
                                   'cellWidths':cell_widths,'pass':passed})
expected_count = n+3+sum(int(layout['segments'])-1 for layout in spec.get('dividers',[]))
checks = [
    {'id':'height','name':'现场限高','actual':measured_height,'operator':'≤','threshold':spec['heightLimit'],'unit':'cm','pass':measured_height<=spec['heightLimit']+eps},
    {'id':'clearance','name':'层间净高','actual':minimum_clearance,'operator':'≥','threshold':30,'unit':'cm','pass':minimum_clearance>=30-eps},
    {'id':'thickness','name':'项目最小板厚','actual':measured_thickness,'operator':'≥','threshold':1.8,'unit':'cm','pass':measured_thickness>=1.8-eps},
    {'id':'geometry','name':'封闭有效板件','actual':len(boards) if valid else 0,'operator':'=','threshold':expected_count,'unit':'件','pass':valid and len(boards)==expected_count},
]
if partition_measurements:
    matched = sum(1 for item in partition_measurements if item['pass'])
    checks.append({'id':'dividers','name':'指定层分隔布局','actual':matched,'operator':'=',
                   'threshold':len(partition_measurements),'unit':'层','pass':matched==len(partition_measurements),
                   'detail':'自下而上：'+'；'.join('第%d层%d格' % (item['level'],item['segments']) for item in partition_measurements)})
measured = {'width':total.Max.X-total.Min.X,'depth':total.Max.Y-total.Min.Y,'height':measured_height,
            'minimumClearance':minimum_clearance,'minimumThickness':measured_thickness,'dividerLayouts':partition_measurements}

progress('capturing', 'Capturing the actual Rhino viewport to preview.png')
view = doc.Views.ActiveView
viewport = view.ActiveViewport
mode = Rhino.Display.DisplayModeDescription.FindByName('Shaded')
if mode:
    viewport.DisplayMode = mode
viewport.ConstructionGridVisible = False
viewport.ConstructionAxesVisible = False
viewport.WorldAxesIconVisible = False
target = total.Center
offset = Rhino.Geometry.Vector3d(w*1.4, -max(w,d)*2.0, h*0.85)
viewport.SetCameraLocations(target, target+offset)
frame = Rhino.Geometry.BoundingBox(total.Min, total.Max)
frame.Inflate(max(w,h)*0.08)
viewport.ZoomBoundingBox(frame)
doc.Views.Redraw()
capture = Rhino.Display.ViewCapture()
capture.Width = 1200
capture.Height = 900
capture.DrawAxes = False
capture.DrawGrid = False
capture.DrawGridAxes = False
capture.TransparentBackground = False
bitmap = capture.CaptureToBitmap(view)
if bitmap is None:
    raise RuntimeError('Rhino viewport capture returned no image')
try:
    bitmap.Save(os.path.join(JOB_DIR,'preview.png'), Drawing.Imaging.ImageFormat.Png)
finally:
    bitmap.Dispose()

options = Rhino.FileIO.FileWriteOptions()
options.SuppressDialogBoxes = True
if not doc.WriteFile(os.path.join(JOB_DIR,'model.3dm'), options):
    raise RuntimeError('Could not save editable Rhino document')

report = {'source':'RhinoCommon geometry measurements','units':'cm','spec':spec,'measured':measured,
          'objectCount':len(boards),'checks':checks,'at':datetime.datetime.now().isoformat(),
          'scope':'尺寸阈值与板件有效性；未验证承重、挠度、连接、防倾倒及运输路径。',
          'artifacts':['preview.png','model.3dm','report.json']}
write_json('report.json', report)
progress('complete', 'Saved actual Rhino screenshot, editable geometry and measured checks')
print(json.dumps(report,ensure_ascii=False))
