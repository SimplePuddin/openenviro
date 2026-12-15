import unittest
from decimal import Decimal as D, localcontext
from bounds import level_payment_factor, response, parse, num

class Numeric(unittest.TestCase):
    def test_present_value_cancellation(self):
        with localcontext() as c:
            c.prec=65
            r=D('1e-12')
            ref=float(sum((1+r)**-t for t in range(1,51)))
        self.assertGreater(abs((1-(1+float(r))**-50)/float(r)-ref),.001)
        self.assertAlmostEqual(level_payment_factor(1e-12,50),ref,places=12)
        self.assertEqual(level_payment_factor(0,50),50)

    def test_bounds(self):
        for v in [float('nan'),float('inf'),True,None,1e-38,-1,1e58]:
            with self.assertRaises(ValueError):num(v)
        for b in (b'1e309',b'1e-999',b'NaN',b'Infinity',b'9007199254740992',b'{"a":0,"a":1}',b'{"__proto__":0}',b'['*60+b']'*60):
            with self.assertRaises(ValueError):parse(b)

    def test_age_quadrature(self):
        for k in [0,1e-12,.057,.2,1.,5.]:
            exact=response(k,'integral')
            for n in [1,10,1000]:
                right=response(k,'right',n)
                left=response(k,'left',n)
                self.assertLessEqual(right,exact+2e-16)
                self.assertGreaterEqual(left,exact-2e-16)
                self.assertAlmostEqual(left-right,k/n*exact,places=13)
        with self.assertRaises(ValueError):response(1,'unknown')
