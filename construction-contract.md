# Project-specific Rhino construction contract

Write two files in the provided job directory. The supplied runtime executes the build, independently measures geometry, captures Rhino, and saves the report. Never edit the runtime or write your own PASS report.

## construction.py

Use Python 3 and RhinoCommon. Define:

```python
def build(doc, spec):
    # Add editable closed Breps through doc.Objects.AddBrep(...).
    # Configure names, layer/object colours or materials as useful.
    return [
        {"id": str(object_guid), "role": "shelf", "name": "shelf_01"},
        # every generated object must be included
    ]
```

Use the supplied doc, never RhinoDoc.ActiveDoc or scriptcontext.doc. Imports are allowed. Do not clear documents, add scripts/event handlers, call subprocesses, access network, save files, or generate screenshots here. The build function only constructs geometry. Use doc.ModelUnitSystem=Centimeters (already set by runtime). All dimensions are cm.

spec.json merges the explicitly confirmed parameters with collapsed execution defaults. requirements.json contains the actual brief, explicit parameters, UI schema and acknowledged assumptions. Implement new semantic parameters by writing new construction logic. Do not assume N+1 shelves if the user requested an open top; calculate actual geometry to preserve the requested clear spaces. Shape, colour, reinforcement, top/back treatment are per-project decisions, not a fixed list of template features.

Only explicitly requested constraints are acceptance requirements. In particular, a default heightLimit in spec.json is not a user-imposed limit unless requirements.json.parameters includes heightLimit. Do not reduce the requested six levels to satisfy an invented default constraint.

Return valid, closed editable Breps. For diagonal rods, a plane normal to the rod and Cylinder.ToBrep(True, True) can be used. Side bracing may be diagonal members in an open side frame rather than hidden inside full side panels. Maintain the requested outer dimensions when adding members. Do not claim structural capacity merely from the presence of braces.

## inspection-plan.json

```json
{
  "interpretations": ["Two-side reinforcement is interpreted as one diagonal brace in each side frame; load performance remains unverified."],
  "checks": [
    {"parameter":"topOpen","kind":"region_empty","title":"Top opening unobstructed","box":{"normalized":true,"min":[0.2,0.2,0.97],"max":[0.8,0.8,1.01]}},
    {"parameter":"sideBracing","kind":"opposite_sides","title":"Braces in both side frames","role":"side_brace","axis":"x","edgeFraction":0.15},
    {"parameter":"sideBracing","kind":"manual","title":"Structural stability","detail":"Brace presence and placement checked; load, joints and anti-tip capacity need professional review."}
  ]
}
```

Use actual parameter keys from requirements.json, not those illustrative names. Every explicit parameter must be covered either by automatic base dimension checks or a plan check. Missing coverage is marked for manual review, not silently accepted.

Supported generic inspection kinds:

- `region_empty` / `region_occupied`: exact Brep/box Boolean intersection volume. box min/max may be absolute cm or normalized to the actual scene bounding box with normalized=true. Choose a meaningful probe that would detect a violated requirement; never choose an empty region outside the model to fake a pass.
- `opposite_sides`: tagged-role geometry must lie on both sides of the actual outer bounding box along axis x/y/z; edgeFraction is 0.01..0.3. Confirms component placement, not engineering stability.
- `role_count`: actual number of components with role. `minimum` and optional `maximum`.
- `part_thickness`: smallest bbox dimension of all tagged-role parts must equal `expected` cm (for axis-aligned boards). Do not use this for rotated rods.
- `bbox_dimension`: actual outer dimension along axis compared to `expected` using operator `eq`, `le`, or `ge`.
- `manual`: clearly state what requires human judgement or unimplemented verification. No fabricated numeric result.

Automatic baseline checks inspect valid closed Breps, actual outer width/depth when explicitly requested, and the height limit. Added construction may legitimately cause a constraint failure; preserve the real failure.

Write geometry checks appropriate to the design. An aesthetic preference or physical safety cannot be declared verified by visual plausibility. If a Rhino API call fails, correct construction.py and retry in a new empty slot.
