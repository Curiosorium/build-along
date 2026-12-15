# Repair capability contract

This is an application-local reusable operation package, not an OpenCode global skill configuration.

Create only these files inside the provided candidate/ directory:

1. `repair.py`: define `repair_step(breps, tolerance, iteration) -> list[Rhino.Geometry.Brep]`.
   - Pure geometry operations using RhinoCommon. Input is a copied list of valid Breps.
   - Join compatible adjacent input faces/shells; then attempt planar capping only when applicable.
   - Return modified geometry. Do not modify Rhino documents, access network, launch processes, generate example geometry, delete input surfaces or save files.
   - No file-path, shape-name or fixture-specific branches. Work from actual boundary geometry.
   - Do not return invented validation flags. The independent workflow handles acceptance.
2. `workflow.json`: describe the real loop and its limits:

```json
{"maxIterations":3,"steps":["analyze","repair_step","validate","accept_or_rollback"],"stopWhen":["accepted","no_safe_improvement","iteration_limit"],"tolerancePolicy":"use_input_tolerance"}
```

3. `manifest.json`:

```json
{"id":"planar-shell-repair","version":"1.0.0","name":"平面开口封闭修复","description":"连接可接合曲面并封闭简单平面开口，逐轮验收。","preconditions":["valid_breps","closed_planar_boundary_loops"],"entrypoint":"workflow.py:run","repairEntrypoint":"repair.py:repair_step"}
```

4. `CAPABILITY.md`: concise purpose, applicable inputs, unsupported cases, modification steps, acceptance, rollback and stopping conditions. State that sampled geometry preservation is approximate.

The application supplies read-only audited `validation.py` and `workflow.py` alongside these files. The package therefore contains both modification and validation/loop code. You write the reusable modification logic and workflow declaration, not test-result text.

Each job needs `selection.json` in the job directory:

```json
{"applicable":true,"capabilityId":"planar-shell-repair","version":"1.0.0","reason":"Input has valid Breps and closed coplanar naked boundary loops.","matchedConditions":["valid_breps","closed_planar_boundary_loops"]}
```

For a reuse job, inspect the actual `diagnosis.json`, read the available package manifest and CAPABILITY.md, choose whether it applies, write selection.json and call the supplied runner. Never copy or rewrite repair.py, workflow.py or validation.py. The application hashes the actual package before and after execution to verify reuse.

If the boundaries are not planar closed loops, or the model requires inventing nonplanar surfaces, return applicable=false and explain why. Do not force an unsafe repair. Do not start subagents.
