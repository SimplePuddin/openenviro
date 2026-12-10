import json,os,re,shutil,tempfile,time,unittest
from pathlib import Path
from unittest.mock import patch
from task_runner import worker_budget,run_tasks,validate

class BudgetTests(unittest.TestCase):
    def test_small_machine(self):self.assertEqual(worker_budget(2,1024**3),1)
    def test_bounded(self):self.assertEqual(worker_budget(128,128*1024**3),4)
    def test_memory_limit(self):self.assertEqual(worker_budget(16,4*1024**3),1)
    def test_cpu_limit(self):self.assertEqual(worker_budget(4,64*1024**3),2)
    def test_unknown_memory(self):
        with patch('task_runner.available_memory',return_value=None):self.assertEqual(worker_budget(16),1)
    def test_bad_task(self):
        for argv in [['python','-c','print(1)'],['node','-e','1'],['node','tsc','--emitDeclarationOnly']]:
            with self.assertRaises(RuntimeError):validate([{'id':'a','argv':argv,'timeout':1}])
    def test_duplicate(self):
        t={'id':'a','argv':['node','--test','a.mjs'],'timeout':1}
        with self.assertRaises(RuntimeError):validate([t,t])

@unittest.skipUnless(shutil.which('node'),'Node needed for real task tests')
class ProcessTests(unittest.TestCase):
    def setUp(self):
        self.t=tempfile.TemporaryDirectory();self.base=Path(self.t.name);self.root=self.base/'repo';self.root.mkdir()
        self.env=os.environ.copy();self.env.pop('NODE_OPTIONS',None)
    def tearDown(self):self.t.cleanup()
    def task(self,ident,code,timeout=10):
        p=self.root/(ident+'.mjs');p.write_text(code,encoding='utf-8');return {'id':ident,'argv':['node','--test','--test-reporter=tap',str(p)],'timeout':timeout}
    def test_real_serial_parallel_equivalence(self):
        tasks=[self.task(f't-{i}',"import test from 'node:test';import assert from 'node:assert/strict';test('valid',async()=>{await new Promise(r=>setTimeout(r,100));assert.equal(2+2,4)})") for i in range(4)]
        a=run_tasks(tasks,self.root,self.base/'a',self.env,workers=1);b=run_tasks(tasks,self.root,self.base/'b',self.env,workers=2)
        self.assertEqual([x['id'] for x in a['tasks']],[x['id'] for x in b['tasks']]);self.assertEqual([x['status'] for x in a['tasks']],[x['status'] for x in b['tasks']]);self.assertFalse(b['cacheUsed'])
        for label,report in (('a',a),('b',b)):
            self.assertEqual(report['status'],'PASS');self.assertFalse(report['cacheUsed'])
            self.assertEqual(len(report['tasks']),len(tasks))
            for row in report['tasks']:
                self.assertEqual(row['returnCode'],0)
                self.assert_one_tap((self.base/label/row['log']).read_text(encoding='utf-8'))
    def assert_one_tap(self,text):
        # Do not infer a pass from the exit code or a human-oriented spec reporter.
        for field,expected in (('tests',1),('pass',1),('fail',0),('cancelled',0),('skipped',0),('todo',0)):
            self.assertEqual(re.findall(r'^# '+field+r' (\d+)[ \t]*$',text,re.M),[str(expected)])
        self.assertEqual(re.findall(r'^ok 1 - valid[ \t]*$',text,re.M),['ok 1 - valid'])
    def test_reporter_is_explicit_and_spec_is_not_a_tap_receipt(self):
        task=self.task('reporter',"import test from 'node:test';test('valid',()=>{})")
        self.assertEqual(task['argv'][1:3],['--test','--test-reporter=tap'])
        spec=dict(task,argv=['node','--test','--test-reporter=spec',task['argv'][-1]])
        bad=run_tasks([spec],self.root,self.base/'spec',self.env,workers=1)
        self.assertEqual(bad['tasks'][0]['returnCode'],0)
        spec_text=(self.base/'spec'/bad['tasks'][0]['log']).read_text(encoding='utf-8')
        with self.assertRaises(AssertionError):self.assert_one_tap(spec_text)
        good=run_tasks([task],self.root,self.base/'tap',self.env,workers=1)
        text=(self.base/'tap'/good['tasks'][0]['log']).read_text(encoding='utf-8')
        self.assert_one_tap(text)
        for malformed in (text.replace('# fail 0','# fail 1'),text.replace('# skipped 0','# skipped 1'),text.replace('# pass 1','# pass 0'),text+'\n# pass 1\n',text.replace('ok 1 - valid','not ok 1 - valid')):
            with self.assertRaises(AssertionError):self.assert_one_tap(malformed)
    def test_fail_stops_queue(self):
        tasks=[self.task('bad',"throw Error('intentional');"),self.task('later','')]
        with self.assertRaises(RuntimeError):run_tasks(tasks,self.root,self.base/'fail',self.env,workers=1)
        r=json.loads((self.base/'fail/report.json').read_text());self.assertEqual([x['status'] for x in r['tasks']],['FAIL','NOT_STARTED_AFTER_FAILURE']);self.assertFalse((self.base/'fail/later.log').exists())
    def test_timeout_blocks(self):
        task=self.task('slow','await new Promise(r=>setTimeout(r,5000))',timeout=1)
        with self.assertRaises(RuntimeError):run_tasks([task],self.root,self.base/'slow',self.env,workers=1)
        self.assertEqual(json.loads((self.base/'slow/report.json').read_text())['tasks'][0]['status'],'TIMEOUT')
    def test_refuse_in_repo_logs(self):
        with self.assertRaises(RuntimeError):run_tasks([self.task('test','')],self.root,self.root/'bad',self.env,workers=1)
