"""Observe supported calls in executed candidate code, without changing their results.

The recorder does not infer execution from static source or accept AI-declared logs.
Unvisited branches have no events; repeated calls and exceptions remain explicit.
"""
import ast
import hashlib
import os
import types


OPERATIONS = {
    'JoinBreps': 'join-breps', 'MergeCoplanarFaces': 'merge-coplanar',
    'MergeAllCoplanarFaces': 'merge-coplanar', 'DuplicateNakedEdgeCurves': 'naked-edges',
    'JoinCurves': 'join-curves', 'TryGetPlane': 'try-plane', 'TryGetPolyline': 'polyline-points',
    'CreatePlanarBreps': 'planar-brep', 'CapPlanarHoles': 'cap-planar',
    'CreateBooleanIntersection': 'boolean-intersection', 'CreateBooleanDifference': 'boolean-difference',
    'CreateBooleanUnion': 'boolean-union', 'CreateFromLoft': 'loft',
    'CreateFromSweep': 'sweep', 'CreatePipe': 'pipe', 'CreateFromBox': 'box',
    'CreateFromCornerPoints': 'corner-surface', 'CreateEdgeSurface': 'edge-surface',
    'CreatePatch': 'patch', 'CreateRuledSurface': 'ruled-surface',
    'CreateExtrusion': 'extrude', 'CreateFromSurface': 'surface-brep',
    'CreateFilletEdges': 'fillet', 'CreateFilletSurface': 'fillet',
    'CreateOffsetBrep': 'offset', 'Offset': 'offset',
    'Sphere': 'sphere', 'Cylinder': 'cylinder', 'Circle': 'circle',
    'PolylineCurve': 'polyline', 'Box': 'box',
    'Scale': 'scale-transform', 'Translation': 'translation-transform',
    'Rotation': 'rotation-transform', 'Transform': 'apply-transform',
    'ToBrep': 'to-brep', 'ToNurbsSurface': 'to-nurbs', 'ToNurbsCurve': 'to-nurbs',
    'Trim': 'trim', 'Split': 'split', 'Flip': 'flip',
    'DuplicateBrep': 'duplicate', 'DuplicateFace': 'duplicate',
    'RunScript': 'rhino-command', 'Command': 'rhino-command'
}
HELPER = '__workbench_observe_call__'


def validate_construction_source(source):
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Call):
            name = node.func.attr if isinstance(node.func, ast.Attribute) else node.func.id if isinstance(node.func, ast.Name) else ''
            if name == 'File3dm':
                raise ValueError('construction.py不应自行创建File3dm或备份图层；每步3dm备份由宿主自动保存，请删除额外导出代码后重试')


def value_summary(value):
    if value is None or isinstance(value, (bool, int)):
        return value
    if isinstance(value, float):
        return round(value, 8) if abs(value) < 1e100 else str(value)
    if isinstance(value, str):
        return value[:500]
    if isinstance(value, (list, tuple)):
        return {'type': type(value).__name__, 'count': len(value),
                'items': [value_summary(item) for item in value[:4]]}
    name = type(value).__name__
    if name.endswith('[]') and hasattr(value, 'Length'):
        return {'type': name, 'count': int(value.Length), 'items': [value_summary(value[index]) for index in range(min(4, value.Length))]}
    if name in ('Point3d', 'Vector3d', 'Point3f', 'Vector3f'):
        return {'type': name, 'xyz': [round(float(getattr(value, axis)), 8) for axis in ('X', 'Y', 'Z')]}
    if name == 'Transform':
        return {'type': name, 'matrix': [[round(float(getattr(value, 'M%d%d' % (row, column))), 8) for column in range(4)] for row in range(4)]}
    if name == 'Plane':
        return {'type': name, 'origin': value_summary(value.Origin), 'normal': value_summary(value.Normal)}
    if name == 'BoundingBox':
        return {'type': name, 'min': value_summary(value.Min), 'max': value_summary(value.Max)}
    if name == 'Brep':
        return {'type': name, 'faces': value.Faces.Count, 'solid': bool(value.IsSolid)}
    if name in ('Circle', 'Sphere'):
        return {'type': name, 'radius': float(value.Radius), 'center': value_summary(value.Center)}
    return {'type': name}


class CommandTrace:
    def __init__(self):
        self.pending = []
        self.dropped = 0
        self.sequence = 0

    def append(self, entry):
        self.sequence += 1
        entry['sequence'] = self.sequence
        if len(self.pending) < 300:
            self.pending.append(entry)
        else:
            self.dropped += 1

    def observe(self, metadata, function, /, *args, **kwargs):
        entry = dict(metadata)
        try:
            entry['arguments'] = [value_summary(arg) for arg in args[:12]]
            entry['keywordArguments'] = {str(key): value_summary(value) for key, value in list(kwargs.items())[:12]}
        except Exception:
            entry['arguments'] = ['参数摘要不可用']
        if entry['dictionaryId'] == 'rhino-command' and args and isinstance(args[0], str):
            entry['commandText'] = args[0][:4000]
            entry['commandTruncated'] = len(args[0]) > 4000
        try:
            result = function(*args, **kwargs)
        except Exception as error:
            entry.update({'status': 'raised', 'error': type(error).__name__ + ': ' + str(error)[:400]})
            self.append(entry)
            raise
        entry['status'] = 'returned'
        try:
            entry['result'] = value_summary(result)
        except Exception:
            entry['result'] = '返回值摘要不可用'
        self.append(entry)
        return result

    def take(self):
        result = {'version': 1, 'calls': self.pending, 'omitted': self.dropped, 'method': 'executed_call_observer'}
        self.pending, self.dropped = [], 0
        return result


def load_teaching_module(name, filename, trace):
    with open(filename, 'rb') as stream:
        raw = stream.read()
    source = raw.decode('utf-8-sig')
    digest = hashlib.sha256(raw).hexdigest()
    tree = ast.parse(source, filename)
    rhino_aliases = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name.split('.')[0] in ('Rhino', 'rhinoscriptsyntax'):
                    rhino_aliases.add(alias.asname or alias.name.split('.')[0])
        elif isinstance(node, ast.ImportFrom) and (node.module or '').split('.')[0] in ('Rhino', 'rhinoscriptsyntax'):
            rhino_aliases.update(alias.asname or alias.name for alias in node.names if alias.name != '*')

    def root_name(expression):
        while isinstance(expression, (ast.Attribute, ast.Subscript, ast.Call)):
            expression = expression.func if isinstance(expression, ast.Call) else expression.value
        return expression.id if isinstance(expression, ast.Name) else ''

    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id == HELPER or isinstance(node, (ast.FunctionDef, ast.ClassDef)) and node.name == HELPER:
            raise ValueError('候选代码不能覆盖宿主指令记录器')

    class ObserveCalls(ast.NodeTransformer):
        def visit_Call(self, node):
            # Capture the unmodified expression before recursively wrapping inner calls.
            api = ast.get_source_segment(source, node.func) or ''
            code = ast.get_source_segment(source, node) or ''
            operation = node.func.attr if isinstance(node.func, ast.Attribute) else node.func.id if isinstance(node.func, ast.Name) else ''
            rhino_call = root_name(node.func) in rhino_aliases
            self.generic_visit(node)
            if operation not in OPERATIONS and (not rhino_call or operation in ('Point3d', 'Point3f', 'Vector3d', 'Vector3f', 'Plane', 'Interval', 'BoundingBox')):
                return node
            metadata = {'api': api[:500], 'dictionaryId': OPERATIONS.get(operation),
                        'code': code[:8000], 'codeTruncated': len(code) > 8000, 'source': {'file': os.path.basename(filename),
                        'line': node.lineno, 'endLine': getattr(node, 'end_lineno', node.lineno), 'sha256': digest},
                        'kind': 'rhino_command' if operation in ('RunScript', 'Command') else 'code_call'}
            literal = ast.parse(repr(metadata), mode='eval').body
            wrapped = ast.Call(func=ast.Name(id=HELPER, ctx=ast.Load()),
                               args=[literal, node.func] + node.args, keywords=node.keywords)
            return ast.copy_location(wrapped, node)

    tree = ObserveCalls().visit(tree)
    ast.fix_missing_locations(tree)
    module = types.ModuleType(name)
    module.__file__ = filename
    module.__dict__[HELPER] = trace.observe
    exec(compile(tree, filename, 'exec'), module.__dict__)
    return module
