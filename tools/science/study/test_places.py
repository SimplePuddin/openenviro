import unittest
from places import arc,reference,world_bank,geography

class Access(unittest.TestCase):
    def test_ods_observation(self):
        rec=reference()
        self.assertEqual(rec['managed']['total'],122540)
        self.assertEqual(rec['conflictingTonnes'],1)
        self.assertEqual(rec['householdSeparate']['total'],116098)
        self.assertIsNone(rec['householdLandfill'])
        self.assertFalse(rec['autoImport'])

    def test_national_context_preserves_null(self):
        r=[dict(pages=1,lastupdated='fixture'),[dict(indicator={'id':'SP.POP.TOTL'},
            countryiso3code='TUR',date='2023',value=None)]]
        def check(c):return world_bank(r,'SP.POP.TOTL',c,2023,'CC-BY-4.0','fixture')
        self.assertEqual(check('TUR')['scale'],'country')
        self.assertIsNone(check('TUR')['value'])
        with self.assertRaises(ValueError):check('WLD')

    def test_no_implied_road(self):
        self.assertAlmostEqual(arc([0,0],[90,0]),10007.543398,5)
        self.assertLess(arc([179.9,0],[-179.9,0]),23)
        n=dict(loads=[dict(id='S',material='m',km={'P':None})],options=[dict(id='P',site='a',accepts=['m'])])
        g=dict(scope='synthetic',sources={'S':[0,0]},sites={'a':[.1,.1]},disposal={'a':0},
               exclusion=[],maxAirKm=20,roadBasis='declared loaded km')
        self.assertFalse(geography(n,g)[0])
        n['loads'][0]['km']['P']=18
        self.assertTrue(geography(n,g)[0])
        g['exclusion']=[[.1,.1,.2,.2]]
        self.assertFalse(geography(n,g)[0])
