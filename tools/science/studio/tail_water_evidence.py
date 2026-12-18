"""Replay an annual single-surface screen from the saved settings alone."""
from decimal import Decimal as D, localcontext
import re
import sys

_KEYS = ('area rain evap runoff external initial storage drain collection '
         'capacity days recovery cod removal transfer specific tariff fee').split()
_PERCENT = {'runoff', 'drain', 'collection', 'recovery', 'removal', 'transfer'}
_NUMBER = re.compile(r'(?:[0-9]{1,7}(?:[.,][0-9]{1,6})?|[.,][0-9]{1,6})')


def _settings(w):
    if type(w) is not dict or set(w) != set(_KEYS):
        raise ValueError('Water inputs')
    values = {}
    for k in _KEYS:
        raw = w[k]
        if type(raw) is not str or not _NUMBER.fullmatch(raw):
            raise ValueError('Water number ' + k)
        value = D(raw.replace(',', '.'))
        if k == 'days' and (not 1 <= value <= 365 or value != int(value)):
            raise ValueError('Water treatment calendar')
        if value > (100 if k in _PERCENT else 1_000_000):
            raise ValueError('Water range ' + k)
        values[k] = value / 100 if k in _PERCENT else value
    return values


def water_rows(w, years):
    """Water volumes in m³, COD loads in kg, site treatment cost in EUR."""
    if not 1 <= len(years) <= 200 or any(
        type(y) is not int or not 1 <= y <= 9999 or y != years[0] + i
        for i, y in enumerate(years)
    ):
        raise ValueError('Water years')
    # Each annual carry can add eight decimal places. Keep the whole carry
    # for exact zero and capacity decisions even after long dry periods.
    with localcontext() as context:
        context.prec = 100 + 8 * len(years)
        v = _settings(w)
        rain = v['area'] * v['rain'] / 1000
        runoff = rain * v['runoff']
        demand = v['area'] * v['evap'] / 1000
        external = v['external']
        capacity = v['days'] * v['capacity']
        concentration = v['cod'] / 1000  # mg/L to kg/m³
        stored = v['initial']
        result = []
        for year in years:
            initial = stored
            available = initial + rain - runoff + external
            evap = min(demand, available)
            retained = min(v['storage'], available - evap)
            stored = retained * (1 - v['drain'])
            drainage = available - evap - stored
            collected = drainage * v['collection']
            leakage = drainage - collected
            treated = min(capacity, collected)
            bypass = collected - treated
            if bypass * 2**49 <= collected:
                bypass = D(0)
                treated = collected
            recovered = treated * v['recovery']
            concentrate = treated - recovered
            cod_in = collected * concentration
            cod_bypass = bypass * concentration
            treated_load = cod_in - cod_bypass
            removed = treated_load * v['removal']
            cod_recovered = treated_load - removed
            cod_residual = removed * v['transfer']
            cod_concentrate = removed - cod_residual
            if (not recovered and cod_recovered) or (not concentrate and cod_concentrate):
                raise ValueError('COD assigned to an empty water stream')
            if initial + rain + external != runoff + evap + stored + leakage + recovered + concentrate + bypass:
                raise ValueError('Surface and treatment water balance')
            if cod_in != cod_bypass + cod_recovered + cod_residual + cod_concentrate:
                raise ValueError('Treatment COD balance')
            kwh = treated * v['specific']
            power = kwh * v['tariff']
            total = treated * v['fee'] + power
            row = dict(year=year, initial=initial, rain=rain, runoff=runoff, evap=evap,
                       external=external, stored=stored, collected=collected, leakage=leakage,
                       capacity=capacity, treated=treated, bypass=bypass, recovered=recovered,
                       concentrate=concentrate, codIn=cod_in, codBypass=cod_bypass,
                       codRecovered=cod_recovered, codConcentrate=cod_concentrate,
                       codResidual=cod_residual, kwh=kwh, power=power, total=total)
            surface = (initial, evap, stored, collected, leakage, bypass)
            if any(x and float(x) < sys.float_info.min for x in surface) or any(
                x and not float(x) for x in row.values()
            ):
                raise ValueError('Water below numerical resolution')
            result.append(row)
        return result
