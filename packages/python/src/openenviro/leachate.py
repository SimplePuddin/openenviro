"""Explicit conceptual landfill water, load and treatment balances.

This is not an implementation of EPA HELP. Water volumes are m3 per supplied
calendar period, concentrations mg/L and constituent loads kg. Fractions are
0..1. Drainage fraction acts once per period; monthly and annual assumptions
are never converted. All scientific inputs are required, including zeros.

The JSON-friendly public functions use snake_case keys, matching the Python
SDK. The TypeScript engine uses corresponding camelCase keys. Neither engine
infers treatment performance, pollutant chemistry, climate or cover properties.
"""

from typing import Any, Final
from sys import float_info

from ._validation import finite_number as _finite, nonnegative as _nn, fraction as _fraction, year as _year, safe_integer as _integer
from .errors import ValidationError

LEACHATE_LIMITS: Final = {"periods": 1200, "surfaces": 32, "pollutants": 32, "cells": 12000}
_JS_WHITESPACE = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'


def _object(value: Any, keys: tuple[str, ...], label: str) -> None:
    if type(value) is not dict or set(value) != set(keys):
        raise ValidationError(f"{label} requires exactly: {', '.join(keys)}")


def _array(value: Any, maximum: int, label: str) -> None:
    if not isinstance(value, (list, tuple)) or not 1 <= len(value) <= maximum:
        raise ValidationError(f"{label} must contain 1 through {maximum} entries")


def _id(value: Any) -> str:
    if (not isinstance(value, str) or not value or value.strip(_JS_WHITESPACE) != value
            or any(ord(c) < 32 or ord(c) == 127 for c in value)
            or len(value.encode('utf-16-le', errors='surrogatepass')) // 2 > 80):
        raise ValidationError("Identifier must contain 1 through 80 trimmed, non-control characters")
    return value


def _sum(values, label: str) -> float:
    value = 0.0
    for item in values:
        value = _finite(value + item, label)
    return value


def _per_thousand_product(a: float, b: float, label: str) -> float:
    result = _nn((max(a, b) / 1000) * min(a, b), label)
    if a > 0 and b > 0 and result == 0:
        raise ValidationError(f'{label} is below numerical resolution')
    return result


def _year_days(year: int) -> int:
    return 366 if year % 4 == 0 and (year % 100 != 0 or year % 400 == 0) else 365


def _calendar(time_step: Any, periods: Any) -> list[int]:
    if time_step not in ('monthly', 'annual'):
        raise ValidationError("Time step must be monthly or annual")
    _array(periods, LEACHATE_LIMITS['periods'], 'Periods')
    previous = None
    days = []
    for period in periods:
        if type(period) is not dict or 'year' not in period or 'month' not in period:
            raise ValidationError("Every period requires year and month")
        year = _year(period['year'])
        month = period['month']
        if time_step == 'annual':
            if month is not None:
                raise ValidationError("Annual month must be null")
            serial = year
            count = _year_days(year)
        else:
            month = _integer(month, 'Month', minimum=1, maximum=12)
            serial = year * 12 + month - 1
            count = (31, _year_days(year) - 337, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)[month - 1]
        if previous is not None and serial != previous + 1:
            raise ValidationError("Periods must be consecutive and chronological")
        previous = serial
        days.append(count)
    return days


def _bounded_cells(periods: int, entities: int) -> None:
    if periods * entities > LEACHATE_LIMITS['cells']:
        raise ValidationError(f"Period/entity product cannot exceed {LEACHATE_LIMITS['cells']}")


def _entities(values: Any, expected: list[str] | None, maximum: int, label: str) -> list[dict]:
    _array(values, maximum, label)
    mapping = {}
    for value in values:
        if type(value) is not dict or 'id' not in value:
            raise ValidationError(f"{label} requires identifiers")
        key = _id(value['id'])
        if key in mapping:
            raise ValidationError(f"{label} identifiers must be unique")
        mapping[key] = value
    if expected is not None and (len(mapping) != len(expected) or any(key not in mapping for key in expected)):
        raise ValidationError(f"{label} identifiers must remain the same in every period")
    return [mapping[key] for key in (expected if expected is not None else mapping)]


def _year_groups(rows: list[dict]) -> list[list[dict]]:
    groups: list[list[dict]] = []
    for row in rows:
        if not groups or groups[-1][0]['year'] != row['year']:
            groups.append([])
        groups[-1].append(row)
    return groups


def _complete(time_step: str, rows: list[dict]) -> bool:
    return time_step == 'annual' or (len(rows) == 12 and rows[0]['month'] == 1 and rows[-1]['month'] == 12)


_WATER_FLOWS = (
    'precipitation_m3', 'runoff_m3', 'infiltration_m3', 'external_water_m3',
    'evapotranspiration_demand_m3', 'actual_evapotranspiration_m3', 'unmet_evapotranspiration_m3',
    'capacity_overflow_m3', 'controlled_drainage_m3', 'drainage_m3', 'collected_m3', 'leakage_m3',
)


def _water_error(value: dict) -> float:
    return _finite(value['initial_storage_m3'] + value['infiltration_m3'] + value['external_water_m3']
                   - value['actual_evapotranspiration_m3'] - value['collected_m3']
                   - value['leakage_m3'] - value['final_storage_m3'], 'Water balance error')


def _combine_water(values: list[dict], in_series: bool) -> dict:
    result = {key: _nn(_sum((v[key] for v in values), key), key) for key in _WATER_FLOWS}
    result['initial_storage_m3'] = values[0]['initial_storage_m3'] if in_series else _nn(_sum((v['initial_storage_m3'] for v in values), 'Initial storage'), 'Initial storage')
    result['final_storage_m3'] = values[-1]['final_storage_m3'] if in_series else _nn(_sum((v['final_storage_m3'] for v in values), 'Final storage'), 'Final storage')
    result['storage_change_m3'] = _finite(result['final_storage_m3'] - result['initial_storage_m3'], 'Storage change')
    result['balance_error_m3'] = _water_error(result)
    return result


def calculate_water_balance(input: dict) -> dict:
    """Run consecutive explicit surface buckets with permanent volume storage.

    Each surface starts from its previous ending m3, even if area becomes zero
    or state changes from active to closed. Rain runoff is removed before ET;
    actual ET is bounded by available water. Capacity excess drains first, then
    drainage_fraction of the retained bucket drains. collection_fraction splits
    drainage into collected and leakage water. Surface state is descriptive;
    it never changes any coefficient automatically.
    """
    _object(input, ('time_step', 'surfaces', 'periods'), 'Water balance')
    days = _calendar(input['time_step'], input['periods'])
    initial = _entities(input['surfaces'], None, LEACHATE_LIMITS['surfaces'], 'Surfaces')
    _bounded_cells(len(input['periods']), len(initial))
    ids = [s['id'] for s in initial]
    storage = {}
    for surface in initial:
        _object(surface, ('id', 'initial_storage_m3'), 'Initial surface')
        storage[surface['id']] = _nn(surface['initial_storage_m3'], 'Initial storage')
    rows = []
    for index, period in enumerate(input['periods']):
        _object(period, ('year', 'month', 'surfaces'), 'Water period')
        surfaces = []
        for s in _entities(period['surfaces'], ids, LEACHATE_LIMITS['surfaces'], 'Period surfaces'):
            _object(s, ('id', 'state', 'area_m2', 'precipitation_mm', 'runoff_fraction', 'evapotranspiration_demand_mm', 'external_water_m3', 'storage_capacity_m3', 'drainage_fraction', 'collection_fraction'), 'Period surface')
            if s['state'] not in ('active', 'closed'):
                raise ValidationError('Surface state must be active or closed')
            area = _nn(s['area_m2'], 'Surface area')
            rain = _per_thousand_product(_nn(s['precipitation_mm'], 'Precipitation depth'), area, 'Precipitation volume')
            runoff = _nn(rain * _fraction(s['runoff_fraction'], 'Runoff fraction'), 'Runoff volume')
            infiltration = _nn(rain - runoff, 'Infiltration volume')
            external = _nn(s['external_water_m3'], 'External water')
            start = storage[s['id']]
            available = _nn(_sum((start, infiltration, external), 'Available water'), 'Available water')
            demand = _per_thousand_product(_nn(s['evapotranspiration_demand_mm'], 'ET demand depth'), area, 'ET demand volume')
            actual = min(demand, available)
            unmet = _nn(demand - actual, 'Unmet ET')
            after_et = _nn(available - actual, 'Post-ET water')
            retained = min(after_et, _nn(s['storage_capacity_m3'], 'Storage capacity'))
            overflow = _nn(after_et - retained, 'Capacity overflow')
            controlled = _nn(retained * _fraction(s['drainage_fraction'], 'Drainage fraction'), 'Controlled drainage')
            end = _nn(retained - controlled, 'Final storage')
            drainage = _nn(overflow + controlled, 'Total drainage')
            collected = _nn(drainage * _fraction(s['collection_fraction'], 'Collection fraction'), 'Collected drainage')
            leakage = _nn(drainage - collected, 'Leakage')
            result = dict(id=s['id'], state=s['state'], area_m2=area,
                          precipitation_m3=rain, runoff_m3=runoff, infiltration_m3=infiltration, external_water_m3=external,
                          evapotranspiration_demand_m3=demand, actual_evapotranspiration_m3=actual, unmet_evapotranspiration_m3=unmet,
                          capacity_overflow_m3=overflow, controlled_drainage_m3=controlled, drainage_m3=drainage,
                          collected_m3=collected, leakage_m3=leakage,
                          initial_storage_m3=start, final_storage_m3=end, storage_change_m3=_finite(end - start, 'Storage change'))
            result['balance_error_m3'] = _water_error(result)
            storage[s['id']] = end
            surfaces.append(result)
        rows.append(dict(year=period['year'], month=period['month'], days=days[index], **_combine_water(surfaces, False), surfaces=surfaces))
    annual = [dict(year=group[0]['year'], days=_sum((r['days'] for r in group), 'Annual days'),
                   period_count=len(group), complete_year=_complete(input['time_step'], group), **_combine_water(group, True))
              for group in _year_groups(rows)]
    return dict(time_step=input['time_step'], rows=rows, annual=annual,
                totals=dict(days=_sum(days, 'Represented days'), period_count=len(rows), **_combine_water(rows, True)),
                final_storage=[dict(id=key, storage_m3=storage[key]) for key in ids])


def _load_kg(concentration_mg_l: float, volume_m3: float) -> float:
    return _per_thousand_product(_nn(concentration_mg_l, 'Concentration'), _nn(volume_m3, 'Water volume'), 'Pollutant load')


def _concentration(load: float, volume: float) -> float | None:
    if volume == 0:
        if load != 0:
            raise ValidationError('A non-zero pollutant load cannot be assigned to a zero-water stream')
        return None
    result = _nn((load * 1000) / volume if load <= float_info.max / 1000 else (load / volume) * 1000, 'Derived concentration')
    if load > 0 and result == 0:
        raise ValidationError('Derived concentration is below numerical resolution')
    return result


def _load_totals(rows: list[dict]) -> dict:
    volume = _nn(_sum((r['volume_m3'] for r in rows), 'Total water volume'), 'Total water volume')
    pollutants = []
    for index, p in enumerate(rows[0]['pollutants']):
        load = _nn(_sum((r['pollutants'][index]['load_kg'] for r in rows), 'Total pollutant load'), 'Total pollutant load')
        pollutants.append(dict(id=p['id'], load_kg=load, flow_weighted_concentration_mg_l=_concentration(load, volume)))
    return dict(volume_m3=volume, pollutants=pollutants)


def calculate_leachate_loads(input: dict) -> dict:
    """kg per period = mg/L * m3 per period / 1000, separately for each id.

    Pollutants are never summed across identifiers. They can be overlapping
    analytical metrics. The caller supplies a representative concentration for
    each volume; unknown concentrations are errors, not zero. Zero-volume
    weighted concentrations are undefined (None).
    """
    _object(input, ('time_step', 'periods'), 'Leachate loads')
    days = _calendar(input['time_step'], input['periods'])
    ids = None
    rows = []
    for index, period in enumerate(input['periods']):
        _object(period, ('year', 'month', 'volume_m3', 'pollutants'), 'Load period')
        volume = _nn(period['volume_m3'], 'Water volume')
        ordered = _entities(period['pollutants'], ids, LEACHATE_LIMITS['pollutants'], 'Pollutants')
        if ids is None:
            ids = [p['id'] for p in ordered]
            _bounded_cells(len(input['periods']), len(ids))
        pollutants = []
        for p in ordered:
            _object(p, ('id', 'concentration_mg_l'), 'Pollutant concentration')
            concentration = _nn(p['concentration_mg_l'], 'Concentration')
            pollutants.append(dict(id=p['id'], concentration_mg_l=concentration, load_kg=_load_kg(concentration, volume)))
        rows.append(dict(year=period['year'], month=period['month'], days=days[index], volume_m3=volume, pollutants=pollutants))
    annual = [dict(year=group[0]['year'], days=_sum((r['days'] for r in group), 'Annual days'),
                   period_count=len(group), complete_year=_complete(input['time_step'], group), **_load_totals(group))
              for group in _year_groups(rows)]
    return dict(time_step=input['time_step'], rows=rows, annual=annual,
                totals=dict(days=_sum(days, 'Represented days'), period_count=len(rows), **_load_totals(rows)))


_TREATMENT_WATER = ('influent_volume_m3', 'capacity_volume_m3', 'treated_volume_m3', 'bypass_volume_m3',
                    'recovered_volume_m3', 'concentrate_volume_m3', 'combined_effluent_volume_m3')
_TREATMENT_LOADS = ('influent_load_kg', 'treated_load_kg', 'bypass_load_kg', 'recovered_load_kg',
                    'concentrate_load_kg', 'residual_load_kg', 'combined_effluent_load_kg')


def _treatment_concentrations(p: dict, water: dict) -> dict:
    return dict(p, recovered_concentration_mg_l=_concentration(p['recovered_load_kg'], water['recovered_volume_m3']),
                concentrate_concentration_mg_l=_concentration(p['concentrate_load_kg'], water['concentrate_volume_m3']),
                bypass_concentration_mg_l=_concentration(p['bypass_load_kg'], water['bypass_volume_m3']),
                combined_effluent_concentration_mg_l=_concentration(p['combined_effluent_load_kg'], water['combined_effluent_volume_m3']))


def _treatment_totals(rows: list[dict]) -> dict:
    water = {key: _nn(_sum((r[key] for r in rows), key), key) for key in _TREATMENT_WATER}
    water['water_balance_error_m3'] = _finite(water['influent_volume_m3'] - water['bypass_volume_m3'] - water['recovered_volume_m3'] - water['concentrate_volume_m3'], 'Treatment water balance')
    pollutants = []
    for index, p in enumerate(rows[0]['pollutants']):
        result = dict(id=p['id'])
        for key in _TREATMENT_LOADS:
            result[key] = _nn(_sum((r['pollutants'][index][key] for r in rows), key), key)
        result['load_balance_error_kg'] = _finite(result['influent_load_kg'] - result['bypass_load_kg'] - result['recovered_load_kg'] - result['concentrate_load_kg'] - result['residual_load_kg'], 'Treatment load balance')
        pollutants.append(_treatment_concentrations(result, water))
    return dict(water, operating_days=_sum((r['operating_days'] for r in rows), 'Operating days'), pollutants=pollutants)


def screen_leachate_treatment(input: dict) -> dict:
    """Capacity-limited generic treatment accounting, with no efficiency defaults.

    operating_days is an explicit equivalent operating duration (0..calendar
    days, fractional durations allowed). Flow exceeding capacity bypasses
    treatment unchanged. water_recovery_fraction splits treated water between
    product and concentrate. removal_fraction diverts treated pollutant MASS
    from product; residual_transfer_fraction moves that removed mass to a
    separately tracked residual, the rest goes to concentrate. No destruction,
    reaction conversion or residual water volume is inferred. A nonzero load
    in a zero-volume aqueous stream is rejected. Combined effluent is the
    arithmetic product+bypass scenario; it is not a discharge authorization.
    """
    _object(input, ('time_step', 'periods'), 'Leachate treatment')
    days = _calendar(input['time_step'], input['periods'])
    ids = None
    rows = []
    for index, period in enumerate(input['periods']):
        _object(period, ('year', 'month', 'influent_volume_m3', 'capacity_m3_per_day', 'operating_days', 'water_recovery_fraction', 'pollutants'), 'Treatment period')
        influent = _nn(period['influent_volume_m3'], 'Influent volume')
        operating = _nn(period['operating_days'], 'Operating days')
        if operating > days[index]:
            raise ValidationError('Operating days cannot exceed the calendar period')
        capacity = _nn(_nn(period['capacity_m3_per_day'], 'Treatment capacity') * operating, 'Period capacity')
        treated = min(influent, capacity)
        bypass = _nn(influent - treated, 'Bypass volume')
        recovered = _nn(treated * _fraction(period['water_recovery_fraction'], 'Water recovery fraction'), 'Recovered water')
        concentrate = _nn(treated - recovered, 'Concentrate volume')
        combined = _nn(recovered + bypass, 'Combined effluent volume')
        water = dict(influent_volume_m3=influent, capacity_volume_m3=capacity, treated_volume_m3=treated,
                     bypass_volume_m3=bypass, recovered_volume_m3=recovered, concentrate_volume_m3=concentrate,
                     combined_effluent_volume_m3=combined,
                     water_balance_error_m3=_finite(influent - bypass - recovered - concentrate, 'Treatment water balance'))
        ordered = _entities(period['pollutants'], ids, LEACHATE_LIMITS['pollutants'], 'Treatment pollutants')
        if ids is None:
            ids = [p['id'] for p in ordered]
            _bounded_cells(len(input['periods']), len(ids))
        pollutants = []
        for p in ordered:
            _object(p, ('id', 'influent_concentration_mg_l', 'removal_fraction', 'residual_transfer_fraction'), 'Treatment pollutant')
            removal = _fraction(p['removal_fraction'], 'Pollutant mass removal fraction')
            residual_transfer = _fraction(p['residual_transfer_fraction'], 'Residual transfer fraction')
            influent_load = _load_kg(p['influent_concentration_mg_l'], influent)
            treated_load = _load_kg(p['influent_concentration_mg_l'], treated)
            bypass_load = _nn(influent_load - treated_load, 'Bypass load')
            removed = _nn(treated_load * removal, 'Removed mass')
            recovered_load = _nn(treated_load - removed, 'Recovered-water load')
            residual_load = _nn(removed * residual_transfer, 'Residual load')
            concentrate_load = _nn(removed - residual_load, 'Concentrate load')
            combined_load = _nn(recovered_load + bypass_load, 'Combined effluent load')
            result = dict(id=p['id'], influent_load_kg=influent_load, treated_load_kg=treated_load, bypass_load_kg=bypass_load,
                          recovered_load_kg=recovered_load, concentrate_load_kg=concentrate_load, residual_load_kg=residual_load,
                          combined_effluent_load_kg=combined_load,
                          load_balance_error_kg=_finite(influent_load - bypass_load - recovered_load - concentrate_load - residual_load, 'Treatment load balance'))
            pollutants.append(_treatment_concentrations(result, water))
        rows.append(dict(year=period['year'], month=period['month'], days=days[index], operating_days=operating, **water, pollutants=pollutants))
    annual = [dict(year=group[0]['year'], days=_sum((r['days'] for r in group), 'Annual days'),
                   period_count=len(group), complete_year=_complete(input['time_step'], group), **_treatment_totals(group))
              for group in _year_groups(rows)]
    return dict(time_step=input['time_step'], rows=rows, annual=annual,
                totals=dict(days=_sum(days, 'Represented days'), period_count=len(rows), **_treatment_totals(rows)))
