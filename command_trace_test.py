import hashlib
import pathlib
import sys
import tempfile
import unittest
import types
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).parent / 'repair-demo' / 'runtime'))
from command_trace import CommandTrace, load_teaching_module, validate_construction_source


class FakeApi:
    def JoinBreps(self, values, tolerance):
        return values

    def CreatePlanarBreps(self, value, tolerance):
        raise ValueError('expected candidate failure')

    def RunScript(self, command, echo):
        return False


class TraceTests(unittest.TestCase):
    def test_constructor_backup_is_rejected_before_version_specific_layer_calls(self):
        with self.assertRaisesRegex(ValueError, '宿主自动保存'):
            validate_construction_source('import Rhino\nbackup = Rhino.FileIO.File3dm()\nbackup.Layers.FindName("name")\n')
        validate_construction_source('import Rhino.Geometry as G\ndef build(plan, record_step):\n    return G.Box()\n')

    def module(self, source):
        folder = tempfile.TemporaryDirectory(prefix='rhino-command-trace-')
        self.addCleanup(folder.cleanup)
        filename = pathlib.Path(folder.name) / 'construction.py'
        filename.write_bytes(source.encode('utf-8'))
        trace = CommandTrace()
        module = load_teaching_module('test_construction', str(filename), trace)
        return module, trace, filename

    def test_only_executed_calls_and_exact_source_hash(self):
        source = 'def build(api, values):\r\n    text = "api.CreatePlanarBreps is not a call"\r\n    if False:\r\n        api.CreatePlanarBreps(values, .01)\r\n    return api.JoinBreps(values, tolerance=.01)\r\n'
        module, trace, filename = self.module(source)
        values = [1, 2]
        self.assertIs(module.build(FakeApi(), values), values)
        calls = trace.take()['calls']
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]['source']['line'], 5)
        self.assertEqual(calls[0]['source']['sha256'], hashlib.sha256(filename.read_bytes()).hexdigest())
        self.assertEqual(calls[0]['code'], 'api.JoinBreps(values, tolerance=.01)')
        self.assertEqual(calls[0]['keywordArguments'], {'tolerance': .01})
        self.assertEqual(trace.take()['calls'], [])

    def test_exception_is_logged_and_re_raised(self):
        module, trace, _ = self.module('def build(api):\n    return api.CreatePlanarBreps([], .01)\n')
        with self.assertRaisesRegex(ValueError, 'expected candidate failure'):
            module.build(FakeApi())
        event = trace.take()['calls'][0]
        self.assertEqual(event['status'], 'raised')
        self.assertIn('ValueError', event['error'])

    def test_native_command_false_is_not_promoted_to_success(self):
        module, trace, _ = self.module('def build(api):\n    return api.RunScript("_Join _Enter", False)\n')
        self.assertFalse(module.build(FakeApi()))
        event = trace.take()['calls'][0]
        self.assertEqual(event['commandText'], '_Join _Enter')
        self.assertEqual(event['kind'], 'rhino_command')
        self.assertFalse(event['result'])

    def test_repeated_calls_remain_explicit_and_limits_report_omissions(self):
        module, trace, _ = self.module('def build(api):\n    for n in range(305):\n        api.JoinBreps([n], .01)\n')
        module.build(FakeApi())
        events = trace.take()
        self.assertEqual(len(events['calls']), 300)
        self.assertEqual(events['omitted'], 5)
        self.assertEqual(events['calls'][1]['arguments'][0]['items'], [1])

    def test_arguments_are_evaluated_once_in_normal_order(self):
        module, trace, _ = self.module('def build(api, get_values, get_tolerance):\n    return api.JoinBreps(*get_values(), tolerance=get_tolerance())\n')
        order = []
        def values():
            order.append('values')
            return ([9],)
        def tolerance():
            order.append('tolerance')
            return .01
        self.assertEqual(module.build(FakeApi(), values, tolerance), [9])
        self.assertEqual(order, ['values', 'tolerance'])

    def test_reserved_observer_cannot_be_redefined(self):
        with self.assertRaisesRegex(ValueError, '记录器'):
            self.module('__workbench_observe_call__ = None\n')

    def test_unlisted_rhino_api_still_has_actual_code_without_invented_dictionary_entry(self):
        fake = types.ModuleType('Rhino')
        fake.CreateUnlistedGeometry = lambda value: value * 2
        with patch.dict(sys.modules, {'Rhino': fake}):
            module, trace, _ = self.module('import Rhino as R\ndef build():\n    return R.CreateUnlistedGeometry(3)\n')
            self.assertEqual(module.build(), 6)
            event = trace.take()['calls'][0]
            self.assertIsNone(event['dictionaryId'])
            self.assertEqual(event['api'], 'R.CreateUnlistedGeometry')


if __name__ == '__main__':
    unittest.main()
