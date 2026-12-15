import json
import os
import time
import inspect
import Rhino
from scene import capture, write_model
from validation import analyze
from command_trace import CommandTrace


class StepRecorder:
    def __init__(self, doc, folder, original, tolerance, frame_box=None, view_direction=None):
        self.doc, self.folder, self.original, self.tolerance = doc, folder, original, tolerance
        self.steps = []
        self.iteration = 0
        self.command_trace = CommandTrace()
        self.context = {}
        self.save_models = False
        self.last_geometry = None
        self.frame_box, self.view_direction = frame_box, view_direction
        self.attempt = str(time.time_ns())
        os.makedirs(os.path.join(folder, 'steps'), exist_ok=True)
        if original:self.record('输入模型', original, '先观察模型的开口和已有曲面。', kind='input')
        else:self.flush()

    def flush(self):
        target = os.path.join(self.folder, 'learning-steps.json')
        with open(target + '.tmp', 'w', encoding='utf-8') as stream:
            json.dump({'attempt': self.attempt, 'steps': self.steps, 'context': self.context}, stream, ensure_ascii=False, indent=2)
        os.replace(target + '.tmp', target)

    def record(self, title, breps, explanation='', kind='modification'):
        if len(self.steps) >= 80:
            raise RuntimeError('教学截图已达到80步上限，请精简重复记录')
        geometry = [breps] if isinstance(breps, Rhino.Geometry.Brep) else list(breps)
        if not geometry or any(not isinstance(b, Rhino.Geometry.Brep) for b in geometry):
            raise ValueError('record_step需要当前完整场景的非空Brep列表')
        filename = 'steps/%s-%03d.png' % (self.attempt, len(self.steps))
        capture(self.doc, geometry, os.path.join(self.folder, filename),
                None if kind == 'input' or not self.original else self.original,
                frame_breps=self.original if self.original else None,
                frame_box=self.frame_box, view_direction=self.view_direction)
        self.steps.append({'index': len(self.steps), 'title': str(title)[:120],
                          'explanation': str(explanation)[:2000], 'image': filename,
                          'iteration': self.iteration, 'kind': kind,
                          'status': 'observed' if kind == 'input' else 'pending',
                          'metrics': analyze(geometry, self.tolerance),
                          'instructions': self.command_trace.take()})
        self.steps[-1]['instructions']['documentUnits'] = str(self.doc.ModelUnitSystem)
        if self.save_models:
            model_path = filename[:-4] + '.3dm'
            write_model(os.path.join(self.folder, model_path), geometry,
                        names=[str(title)[:100] + '_' + str(index + 1) for index in range(len(geometry))])
            self.steps[-1]['model'] = model_path
        self.last_geometry = [brep.DuplicateBrep() for brep in geometry]
        frame = inspect.currentframe()
        try:
            while frame:
                filename = frame.f_code.co_filename
                if os.path.basename(filename) in ('repair.py', 'construction.py'):
                    self.steps[-1]['recordedAt'] = {'file': os.path.basename(filename), 'line': frame.f_lineno}
                    break
                frame = frame.f_back
        finally:
            del frame
        self.flush()

    def failure(self, error, retained=None):
        geometry = retained if retained else self.last_geometry
        if geometry:
            self.record('执行中断：保留的模型', geometry, str(error)[:1200], kind='failure')
        else:
            self.steps.append({'index': len(self.steps), 'title': '执行中断，尚未生成有效几何',
                              'explanation': str(error)[:1200], 'image': None, 'iteration': self.iteration,
                              'kind': 'failure', 'metrics': None, 'instructions': self.command_trace.take()})
        self.steps[-1]['status'] = 'rejected'
        self.flush()

    def finish_iteration(self, allowed):
        for step in self.steps:
            if step['iteration'] == self.iteration and step['status'] == 'pending':
                step['status'] = 'kept' if allowed else 'rolled_back'
        self.flush()

    def finish(self, result, accepted):
        self.record('验收后的模型' if accepted else '停止后的保留模型', result,
                    '通过验收，查看补面与原有曲面的关系。' if accepted else '本次未通过全部验收；此图展示实际保留的模型。', kind='result')
        self.steps[-1]['status'] = 'accepted' if accepted else 'stopped'
        self.flush()
