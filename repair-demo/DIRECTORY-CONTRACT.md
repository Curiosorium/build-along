# Local-directory repair workflows

Only user-approved versions in the chosen directory are candidates. The service has read these versions and copied immutable snapshots to this task's available/ folder. Do not access the actual workflow directory or other historical runs. All your edits go to candidate/ inside this task.

1. Inspect the uploaded model through the supplied runner's inspect action. Read diagnosis.json and geometry.json. geometry.json lists the actual naked boundary loops and, where available, polyline vertices. Do not infer shape from filenames.
2. Read catalog.json and the metadata/docs of potentially relevant snapshots according to the user's goal. Choose strategy:
   - create: no useful source exists.
   - reuse: modification and acceptance code can be used unchanged.
   - adapt: part of a previous workflow is useful, but its geometry method or conditions must change.
3. Write selection.json in this task directory:

```json
{"strategy":"adapt","sourceKey":"exact catalog key","applicable":true,"capabilityId":"same source manifest id","version":"same source version","reason":"Old planar capping cannot close this non-coplanar loop; retain diagnosis/validation and extend patch construction."}
```

For create use sourceKey=null and a new ASCII manifest id/version 1.0.0. For reuse/adapt keep the source ID and version in the candidate; the service proposes a new version after validation. sourceKey is the catalog key, not a file path.

## Candidate files

The service provides read-only workflow.py and validation.py. Do not edit them. Write or copy/adapt these other files:

- repair.py: `repair_step(breps,tolerance,iteration) -> list[Brep]`, pure RhinoCommon operations, no document modifications, file writes or generated replacement fixture geometry. Never branch on filename or fixed dimensions.
- Teaching snapshots: the host injects `record_step(title, current_scene_breps, explanation)` into repair.py. Call it immediately after EVERY executed geometric modification (joining, each chosen patch creation, trimming, flipping, etc.). Pass the complete current scene, including unchanged original shell plus newly created patches, so learners can compare shape changes. Use short plain Chinese titles/explanations and explain why the operation is needed. The host captures the actual supplied geometry with a fixed camera and writes the image; your code must not take screenshots or write image files. For search alternatives, label them as attempts; never portray a rejected candidate as the accepted result. Geometry checks without modifications need no duplicate screenshot. Do not define or override record_step; scripts run under this host. Existing workflows without this hook only produce input/iteration/result images; when creating/adapting a workflow, add the hooks.
- Executed instructions are observed by the host at runtime from supported call sites in repair.py. Keep Rhino operations in this candidate file, use readable names and small operations before each record_step. Do not invent or write instruction logs. The UI pairs calls since the previous snapshot with the next screenshot, including candidate attempts and exceptions; no separate list of made-up Rhino commands is needed. Never define the reserved name __workbench_observe_call__.
- acceptance.py: `validate(original,candidate,tolerance) -> {accepted:bool,checks:[...]}` computed from real geometry. You may import analyze/evaluate from validation as check primitives. Source surface preservation is sampled/approximate, not a global proof.
- workflow.json: maxIterations 1..3, steps diagnose/repair_step/validate/accept_or_rollback and clear stopping rules.
- manifest.json: id, version, Chinese name, description, preconditions, entrypoints.
- CAPABILITY.md: actual applicable boundary types, modification/checking steps, rollback, limitations. For adapt update this explanation to reflect what changed.

## Non-coplanar folded openings

A loop with a bend is not a planar hole. Do not apply CapPlanarHoles and pretend success. It can still be reasonable to adapt a planar-shell workflow: retain its join, loop, safety and acceptance logic, but derive a new patch strategy from actual boundary geometry. For a polygon spanning two planes, one possible general strategy is searching for a diagonal that divides it into two closed coplanar subloops, creating planar faces for those subloops, then joining. Do not hardcode the example coordinates. When no trustworthy construction can be determined, stop and explain.

Keep the original shell faces and the bottom's boundary bends. A successful closure must be valid, solid, with no naked edges and satisfy the independent preservation checks. Merely generating a new flat box is forbidden.

Execute the supplied repair action and inspect report.json. If needed correct your own candidate code and retry at most twice. Do not alter host checks or report text. Successful result also needs update.json:

```json
{"summary":"Extended planar capping to a folded polygon opening.","retained":["Existing joining and acceptance logic"],"changes":["Infer a planar partition from boundary vertices instead of forcing a single cap"],"applicability":"Closed planar loops and polygon loops decomposable into two planar regions"}
```

Do not save to the managed directory. The UI will show a proposal; only the user's explicit approval commits the new version. Do not start subagents.
