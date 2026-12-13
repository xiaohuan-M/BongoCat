"""Controller unit tests. All source, measurements and reports are temporary fixtures."""
import contextlib
import copy
import io
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'loop'))
try:
    import lab
    import verify as v
    import control as c
finally:
    sys.path.pop(0)

PET = 'web/star/pet.js'
PROTECTED = 'tools/check.cjs'
TASK = dict(id='unit', files=[PET], when=['spin'], goal='unit', plan='simulation')


def measurement(source, failures=(), browser='pass', **metrics):
    data = {key: 100 for key in v.cfg['max_relative_regression']}
    data.update(metrics)
    return dict(source=source, failed=list(failures), browser=browser,
                gates={k: k not in failures for k in ('S14', 'spin', 'gaze', 'story')},
                perf=data, conditions=dict(script='unit', sink='mock', trials=3),
                limitations=['simulation'], manifest='fixture')


class Sandbox(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = self.root = Path(tmp.name).resolve()
        self.harness = root / 'harness'
        self.job = root / 'job'
        self.base = self.job / 'baseline'
        self.src = root / 'inputs'
        self.out = root / 'scratch'
        for folder in [self.base, self.out, self.harness / 'recipes', root / 'docs/loop-engineering']:
            folder.mkdir(parents=True)
        for name in [PET, PROTECTED]:
            path = self.src / name
            path.parent.mkdir(parents=True)
            path.write_text('original\n')
        lab.write(root / 'docs/loop-engineering/provenance.json',
                  dict(source='fixture', files={PET: '', PROTECTED: ''}))
        self.cfg = copy.deepcopy(v.cfg)
        lab.write(self.harness / 'config.json', self.cfg)
        lab.write(self.harness / 'backlog.json', [])
        for m in (lab, v, c):
            self.mock(m, 'ROOT', new=root)
            self.mock(m, 'HERE', new=self.harness)
        for m in (v, c):
            self.mock(m, 'cfg', new=self.cfg)
        self.mock(c, 'HOME', new=root)
        self.mock(lab.sp, 'Popen', side_effect=AssertionError('No external processes'))
        self.run_mock = self.mock(c, 'run', side_effect=AssertionError('No captures'))
        self.state = dict(deadline=time.time()+60, iteration=1, iterations=2,
                          current='baseline', root=str(self.src), objective='unit',
                          browser=False, contract=lab.contract(), failures=[],
                          stale=0, best_verified=None, calls=0, cost=0)

    def mock(self, obj, attr, **kw):
        item = patch.object(obj, attr, **kw)
        self.addCleanup(item.stop)
        return item.start()


class Isolation(Sandbox):
    def test_only_declared_files_and_no_shared_writes(self):
        (self.src / 'private.txt').write_text('excluded')
        dest = self.out / 'copy'
        self.assertEqual(lab.snap(self.src, dest), lab.identity(self.src))
        self.assertFalse((dest / 'private.txt').exists())
        (dest / PET).write_text('isolated')
        self.assertEqual((self.src / PET).read_text(), 'original\n')
        (dest / PROTECTED).write_text('forbidden')
        with self.assertRaises(ValueError):
            lab.diff(self.src, dest, self.out / 'diff')

    def test_symlink_source_denied_even_if_content_matches(self):
        path = self.src / PET
        external = self.out / 'outside'
        path.rename(external)
        path.symlink_to(external)
        with self.assertRaises(ValueError):
            lab.identity(self.src)

    def test_recipe_scope_before_after_and_line_bounds(self):
        value = lab.digest(self.src / PET)
        for i, (name, old, new, end) in enumerate([
                (PROTECTED, value, value, 1), (PET, 'stale', value, 1),
                (PET, value, 'bad', 1), (PET, value, value, 2)]):
            with self.subTest(case=i):
                lab.write(self.harness / 'recipes/unit.json',
                          {name: dict(before=old, after=new, changes=[[0, end, 'new']])})
                with self.assertRaises(ValueError):
                    lab.implement(dict(TASK, files=[name]), self.src, self.out / str(i))
        self.assertEqual(lab.digest(self.src / PET), value)

    def test_frozen_harness_and_offline_config(self):
        for key in ('allow_auto_merge', 'allow_remote_push', 'allow_auto_release',
                    'allow_test_threshold_changes', 'max_cost', 'max_model_calls',
                    'require_evidence', 'require_regression_tests'):
            with self.subTest(flag=key):
                lab.write(self.harness / 'config.json', {**self.cfg, key: not self.cfg[key]})
                with self.assertRaises(ValueError):
                    lab.config()
        with self.assertRaises(ValueError):
            c.budget(self.job, self.state)

    def test_deadline_disk_cli_and_resume_boundary(self):
        with self.assertRaises(TimeoutError):
            c.budget(self.job, dict(self.state, deadline=0))
        self.cfg['max_output_MiB'] = 0
        (self.job / 'tiny').write_bytes(b'x')
        with self.assertRaises(TimeoutError):
            c.budget(self.job, self.state)
        for value in (0, self.cfg['max_iterations']+1):
            with patch.object(sys, 'argv', ['control', 'run', '--iterations', str(value)]), \
                    contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as error:
                c.main()
            self.assertEqual(error.exception.code, 2)
        with patch.object(sys, 'argv', ['control', 'resume', str(self.base)]), self.assertRaises(ValueError):
            c.main()

    def test_resume_refuses_over_budget_state(self):
        for key, amount in [('iterations', self.cfg['max_iterations']+1),
                            ('calls', self.cfg['max_model_calls']+1),
                            ('cost', self.cfg['max_cost']+1)]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                c.budget(self.job, {**self.state, key: amount})

    def test_terminal_resume_rechecks_frozen_contract(self):
        state = dict(self.state, terminal='evaluation_only', iterations=0, contract={})
        with self.assertRaises(ValueError):
            c.drive(self.job, state)
        self.run_mock.assert_not_called()

    def test_terminal_resume_rechecks_evidence(self):
        lab.write(self.base / 'source.json', lab.snap(self.src, self.base / 'source'))
        out = self.base / 'evidence'
        out.mkdir()
        item = out / 'trace.json'
        item.write_text('{}')
        lab.seal(out)
        item.write_text('broken')
        state = dict(self.state, terminal='evaluation_only', iterations=0)
        with self.assertRaises(ValueError):
            c.drive(self.job, state)
        self.run_mock.assert_not_called()

    def test_damaged_or_incomplete_evidence_blocks_resume(self):
        out = self.base / 'evidence'
        out.mkdir()
        item = out / 'trace.json'
        item.write_text('{}')
        lab.seal(out)
        with self.assertRaisesRegex(ValueError, 'missing evidence'):
            c.assess(self.job, self.state, self.base)
        item.write_text('changed')
        with self.assertRaisesRegex(ValueError, 'corrupt evidence'):
            c.assess(self.job, self.state, self.base)
        self.run_mock.assert_not_called()

    def test_existing_evidence_requires_identical_source(self):
        src = self.base / 'source'
        ids = lab.snap(self.src, src)
        out = self.base / 'evidence'
        out.mkdir()
        lab.seal(out)
        mock_obs = measurement(lab.fingerprint(ids))
        self.mock(c, 'observation', return_value=mock_obs)
        self.assertEqual(c.assess(self.job, self.state, self.base), mock_obs)
        (src / PET).write_text('modified')
        with self.assertRaises(ValueError):
            c.assess(self.job, self.state, self.base)
        self.run_mock.assert_not_called()

    def test_retry_limit_and_partial_archive(self):
        self.cfg['max_retries_per_task'] = 1
        evidence = self.base / 'evidence'
        evidence.mkdir()
        (evidence / 'partial').write_text('kept')
        self.run_mock.side_effect = RuntimeError('fixture')
        with self.assertRaises(RuntimeError):
            c.assess(self.job, self.state, self.base)
        self.assertEqual(len(self.state['failures']), 2)
        self.assertEqual(self.run_mock.call_count, 2)
        self.assertEqual(next(self.base.glob('evidence-partial-*/partial')).read_text(), 'kept')


class Decisions(Sandbox):
    def test_reviews_bound_to_recorded_evidence(self):
        obs = measurement('x')
        self.assertIsNone(v.ratings(self.out, obs)[0]['total'])
        refs = ['film.mp4', 'film.json', 'f034.png', 'perf.json']
        lab.write(self.out / 'manifest.json', dict.fromkeys(refs, 'fixture'))
        data = dict(manifest='fixture', human_approval=True, reviewer='unit', kind='human',
                    ratings={k: dict(score=90, reason='test', refs=refs) for k in v.axes})
        def check(review):
            lab.write(self.out / 'review.json', review)
            return v.ratings(self.out, obs)
        score, human, critical = check(data)
        self.assertEqual((score['total'], human, critical), (90, True, False))
        self.assertFalse(check(dict(data, kind='machine'))[1])
        self.assertIsNone(check(dict(data, ratings={}))[0]['total'])
        with self.assertRaises(ValueError):
            check(dict(data, manifest='different'))
        for dim, change in [('visual', dict(refs=['film.json'])),
                            ('animation', dict(refs=['film.mp4'])),
                            ('performance', dict(refs=['f034.png'])),
                            ('product', dict(score=101)), ('product', dict(reason=' ')),
                            ('interaction', dict(refs=['absent']))]:
            bad = copy.deepcopy(data)
            bad['ratings'][dim].update(change)
            with self.subTest(dim=dim, change=change), self.assertRaises(ValueError):
                check(bad)

    def test_review_rejects_boolean_score_and_blank_reviewer(self):
        lab.write(self.out / 'manifest.json', {'proof': 'fixture'})
        data = dict(manifest='fixture', reviewer='  ', human_approval=True, kind='human',
                    ratings={'product': dict(score=80, reason='synthetic', refs=['proof'])})
        lab.write(self.out / 'review.json', data)
        with self.subTest(case='blank reviewer'):
            self.assertFalse(v.ratings(self.out, measurement('x'))[1])
        data['ratings']['product']['score'] = True
        lab.write(self.out / 'review.json', data)
        with self.subTest(case='boolean score'), self.assertRaises(ValueError):
            v.ratings(self.out, measurement('x'))

    def test_desktop_evidence_is_not_derived_from_local_or_browser_pass(self):
        self.mock(c, 'observation', side_effect=[measurement('a', ['spin']), measurement('b')])
        self.mock(c, 'ratings', return_value=({'total': 99}, True, False))
        report = c.summary(self.base, self.out, self.job, TASK, 1, 'unit')
        self.assertTrue(report['local_gates_passed'])
        self.assertEqual(report['desktop_evidence'], dict(windows='missing', macos='missing'))
        self.assertEqual(report['decision'], 'unverified')
        self.assertFalse(report['hard_gates_passed'])
        self.assertIn('Windows：缺少记录', (self.job / 'report.md').read_text())

    def test_each_desktop_requires_its_own_reviewed_eight_hour_evidence(self):
        win = dict(ok=True, hours=8, refs=['windows-log.csv'])
        mac = dict(ok=True, hours=8, refs=['macos-log.csv'])
        packet = dict(source='b', reviewer='unit', signed_off=True, windows=win)
        def status():
            lab.write(self.out / 'device.json', packet)
            lab.write(self.out / 'manifest.json', {'device.json': lab.digest(self.out / 'device.json'),
                      'windows-log.csv': 'fixture', 'macos-log.csv': 'fixture'})
            return c.desktop_status(self.out, 'b')
        self.assertEqual(status(), dict(windows='attested', macos='missing'))
        for change, expected in [
            (dict(hours=7.9), 'incomplete'), (dict(ok=False), 'failed'),
            (dict(hours='8'), 'unverified'), (dict(refs=['windows-log.csv']), 'unverified'),
            (dict(refs=['macos-absent.csv']), 'unverified'), ({}, 'attested')]:
            with self.subTest(change=change):
                packet['macos'] = dict(mac, **change)
                self.assertEqual(status(), dict(windows='attested', macos=expected))
        packet['source'] = 'different'
        self.assertEqual(status(), dict(windows='unverified', macos='unverified'))
        corrupt = self.out / 'device.json'
        corrupt.write_text('{', encoding='utf8')
        lab.write(self.out / 'manifest.json', {'device.json': lab.digest(corrupt)})
        self.assertEqual(c.desktop_status(self.out, 'b'),
                         dict(windows='unverified', macos='unverified'))

    def test_unsealed_device_claim_does_not_pass(self):
        self.mock(c, 'observation', side_effect=[measurement('a', ['spin']), measurement('b')])
        self.mock(c, 'ratings', return_value=({'total': 99}, True, False))
        lab.write(self.out / 'manifest.json', {'proof': 'fixture'})
        record = dict(ok=True, hours=8, refs=['proof'])
        lab.write(self.out / 'device.json', dict(source='b', reviewer='unit', signed_off=True,
                                                 windows=record, macos=record))
        r = c.summary(self.base, self.out, self.job, TASK, 1, 'unit')
        self.assertEqual((r['decision'], r['hard_gates_passed']), ('unverified', False))
        self.assertEqual(r['desktop_evidence'], dict(windows='unsealed', macos='unsealed'))

    def test_no_score_overrides_gates_or_regressions(self):
        def decision(failed=(), browser='pass', score=100, human=True, device=True,
                     critical=False, delta=None, before=('spin',), source='new'):
            return v.decide(measurement('old', before), measurement(source, failed, browser),
                            delta or {}, dict(total=score), human, critical, device)
        for expected, kwargs in [
                ('repair', dict(failed=['S14'])), ('repair', dict(browser='fail')),
                ('reject', dict(failed=['gaze'])), ('reject', dict(critical=True)),
                ('reject', dict(delta={'incomparable': True})),
                ('continue', dict(before=['spin', 'gaze'], failed=['spin'])),
                ('stagnant', dict(failed=['spin'])), ('unverified', dict(browser='blocked')),
                ('unverified', dict(device=False)), ('unverified', dict(human=False)),
                ('unverified', dict(score=None)), ('no_change', dict(source='old', before=[])),
                ('accepted', dict(score=89)), ('target', dict(score=90))]:
            with self.subTest(case=kwargs):
                self.assertEqual(decision(**kwargs), (expected, expected in ('target', 'accepted')))

    def test_performance_directions_and_pairing(self):
        a = measurement('a')
        b = measurement('b', frame_p95_ms=125, cpu_seconds=121, readback_fps=79)
        self.assertEqual(set(v.slow(v.perf_compare(a, b))), {'cpu_seconds', 'readback_fps'})
        pair = dict(order=list('ABBAAB'), conditions=dict(a['conditions'], trials=1),
                    median=dict(A=a['perf'], B=a['perf']))
        self.assertFalse(v.slow(v.perf_compare(a, b, pair)))
        for bad in [dict(pair, order=list('AAABBB')), dict(pair, conditions={})]:
            with self.assertRaises(ValueError):
                v.perf_compare(a, b, bad)
        b['conditions']['sink'] = 'different'
        self.assertEqual(v.slow(v.perf_compare(a, b)), ['incomparable'])

    def test_recheck_cannot_erase_initial_failure_or_forge_median(self):
        a, b = measurement('a', ['spin']), measurement('b', cpu_seconds=150)
        self.mock(c, 'observation', side_effect=lambda path: a if path == self.base else b)
        self.mock(c, 'ratings', return_value=({'total': 99}, True, False))
        lab.write(self.out / 'manifest.json', {'proof': 'fixture'})
        lab.write(self.out / 'device.json', dict(source='b', reviewer='unit', signed_off=True,
                  windows=dict(ok=True, hours=8, refs=['windows-log.txt']),
                  macos=dict(ok=True, hours=8, refs=['macos-log.txt'])))
        lab.write(self.out / 'manifest.json', {'windows-log.txt': 'fixture', 'macos-log.txt': 'fixture',
                  'device.json': lab.digest(self.out / 'device.json')})
        folder = self.job / 'recheck'
        pair = dict(order=list('ABBAAB'), conditions=dict(a['conditions'], trials=1),
                    median=dict(A=a['perf'], B=a['perf']))
        for i, letter in enumerate(pair['order']):
            p = folder / (str(i)+letter)
            p.mkdir(parents=True)
            lab.write(p / 'perf.json', dict(conditions=pair['conditions'], trials=[a['perf']]))
        lab.write(folder / 'pairs.json', pair)
        args = (self.base, self.out, self.job, TASK, 1, 'unit')
        report = c.summary(*args)
        self.assertEqual((report['decision'], report['hard_gates_passed']), ('unverified', False))
        pair['median']['B'] = dict(a['perf'], cpu_seconds=80)
        lab.write(folder / 'pairs.json', pair)
        with self.assertRaises(ValueError):
            c.summary(*args)


class Drive(Sandbox):
    def simulate(self, outcomes, task=TASK):
        def observe(path):
            folder = path.parent
            index = 0 if folder.name == 'baseline' else int(folder.name.split('-')[1])
            return measurement(lab.fingerprint(lab.identity(folder / 'source')), outcomes[index])

        def edit(_, old, new):
            lab.snap(old, new)
            (new / PET).write_text((old / PET).read_text() + 'iteration\n')

        self.mock(c, 'assess', side_effect=lambda job, state, path: observe(path / 'evidence'))
        self.mock(c, 'observation', side_effect=observe)
        self.mock(c, 'select', return_value=task)
        self.edit = self.mock(c, 'implement', side_effect=edit)
        return c.drive(self.job, self.state)

    def test_eval_only_does_not_apply_patch(self):
        self.state['iterations'] = 0
        self.assertEqual(self.simulate([['spin']]), 'evaluation_only')
        self.edit.assert_not_called()
        self.assertFalse((self.job / 'round-01').exists())

    def test_two_rounds_pass_parent_forward_and_stop_before_release(self):
        self.assertEqual(self.simulate([['spin', 'gaze'], ['spin'], []]), 'unverified')
        self.assertEqual(self.edit.call_count, 2)
        self.assertEqual((self.job / 'round-02/source' / PET).read_text().count('iteration'), 2)
        self.assertIsNone(self.state['best_verified'])
        self.assertEqual((self.src / PET).read_text(), 'original\n')

    def test_rejected_candidate_does_not_advance(self):
        self.assertEqual(self.simulate([['spin'], ['gaze']]), 'reject')
        self.assertEqual(self.state['current'], 'baseline')
        self.assertIsNone(self.state['best_verified'])

    def test_stagnation(self):
        self.assertEqual(self.simulate([['spin']]*3), 'stagnation')
        self.assertEqual(self.edit.call_count, 2)

    def test_iteration_limit(self):
        self.state['iterations'] = 1
        self.assertEqual(self.simulate([['spin', 'story'], ['spin']]), 'iteration_limit')
        self.assertEqual(self.edit.call_count, 1)

    def test_no_recipe_fails_closed(self):
        self.assertEqual(self.simulate([['spin']], task=None), 'no_applicable_recipe')
        self.edit.assert_not_called()


if __name__ == '__main__':
    unittest.main()
