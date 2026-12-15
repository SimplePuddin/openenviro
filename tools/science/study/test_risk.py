import unittest
from unittest.mock import patch
from risk import screen
from test_planning import tiny
from assessment import Study

class Stress(unittest.TestCase):
    def setUp(self):
        self.st=Study(*tiny())
        self.plans=[{'built':['bypass']},{'built':['bypass','compact']}]
        self.rows=[dict(name='stop',changes={'outage':dict(year=2031,plant='compact',fractionOnline=0)})]

    def test_finite_regret(self):
        r=screen(self.st,self.plans,self.rows)
        # On outage: first year 3 sorted, 1 bypassed, second year all 5 bypassed.
        self.assertEqual(r['policies'][1]['npc'],[28,40])
        self.assertEqual(r['policies'][0]['worst'],17)
        self.assertEqual(r['minimax']['worst'],0)
        self.assertEqual(r['screening'],[])

    def test_no_fake_zero(self):
        self.rows[0]['changes']['outage']['plant']='bypass'
        r=screen(self.st,self.plans,self.rows)
        self.assertEqual(r['status'],'INCOMPLETE')
        self.assertIsNone(r['minimax'])
        self.assertTrue(all(p['worst'] is None for p in r['policies']))
        with patch('risk.solve',return_value=dict(status='TIME_LIMIT',plan=None)):
            self.assertIsNone(screen(self.st,self.plans,self.rows)['minimax'])

    def test_contract(self):
        for rows in [self.rows*2,[dict(name='abc',changes={'guess':1})],[]]:
            with self.assertRaises(ValueError):screen(self.st,self.plans,rows)
