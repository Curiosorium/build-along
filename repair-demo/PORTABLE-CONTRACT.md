# User-uploaded portable repair workflow

The user is performing the demo themselves. Never use historical repair-demo/library or previous run candidates. Read only the uploaded model's actual diagnosis and the files supplied in this task.

## First upload: generate the two programs

Write these five files in the candidate directory:

1. `repair.py`: `repair_step(breps, tolerance, iteration) -> list[Brep]`. Pure RhinoCommon geometry operations. Join compatible surfaces and cap simple closed planar boundary loops; leave unsupported boundaries unchanged. Do not replace input with generated example geometry or write fixture-specific code.
2. `acceptance.py`: `validate(original, candidate, tolerance) -> {"accepted": bool, "checks": [...]}`. Compute acceptance from actual geometry according to the user's goal: valid Breps, closed solids, zero naked edges, original surfaces preserved. You may import `analyze` and `evaluate` from the supplied validation module as geometry-check primitives. Each check must be computed, never a hardcoded PASS. State sampled preservation is approximate.
3. `workflow.json`: `{"maxIterations":3,"steps":["diagnose","repair_step","validate","accept_or_rollback"],"stopWhen":["accepted","no_safe_improvement","iteration_limit"]}`.
4. `manifest.json`: include id (ASCII letters/digits/_/-), version `1.0.0`, Chinese name, description, preconditions, repair entrypoint and acceptance entrypoint.
5. `CAPABILITY.md`: applicable inputs, limitations, edit/acceptance loop, rollback/stopping rules. Keep it concise.

The application supplies read-only workflow.py (bounded loop) and validation.py (independent safety checks). Do not edit those. The downloaded JSON file contains all seven code/metadata files and validation history. It is an application workflow file, not an installed OpenCode global skill.

Before execution write selection.json in the job directory:

```json
{"applicable":true,"capabilityId":"planar-shell-repair","version":"1.0.0","reason":"Actual diagnosis has a valid open Brep and closed planar naked boundary loops."}
```

Use your actual manifest ID/version. If unsuitable, applicable=false and explain. Then execute the provided runner's repair action. Inspect actual report.json, correct your own repair or acceptance code if necessary, never the independent checker or report.

## Second upload: read, reuse, then update the file

There is no accessible local capability catalog. The uploaded file was validated and expanded to imported/ in this task directory.

Read manifest.json, workflow.json, repair.py, acceptance.py and CAPABILITY.md. Match actual diagnosis, not a shape name. Write selection.json with the uploaded exact ID/version and a concise applicability reason. If applicable, execute the provided runner; do not copy/rewrite the modification or acceptance programs or change imported/.

After actual acceptance succeeds, write update.json in the job directory:

```json
{"summary":"New rounded housing passed the same planar-boundary repair and acceptance workflow.","fitAnalysis":"Both inputs have closed planar boundary loops.","changes":["Added this model's real validation case; preserved applicable repair and acceptance code."]}
```

The UI creates a NEW downloadable file, increments its version and appends your note plus the real measured case. Do not invent code edits just to show a difference; correct reusable code should stay unchanged. Original user-uploaded file is never overwritten. Do not start subagents or access unrelated historical tasks.
