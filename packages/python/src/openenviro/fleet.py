"""Collection and transfer fleet sizing, ported from the TypeScript core.

Mass in tonnes, distance in km, time in hours unless named *_minutes.
SCS maximizes bins served by uniform whole trips, not route optimization.
"""
from dataclasses import dataclass, fields
from math import ceil, floor
from sys import float_info
from collections.abc import Sequence
from ._validation import finite_number, nonnegative, positive, fraction, safe_integer
from .errors import ValidationError


def _snap(value: float) -> float:
    value = finite_number(value, 'Count ratio')
    nearest = round(value)
    tolerance = min(1e-9, 8 * float_info.epsilon * max(1, abs(value)))
    return float(nearest) if nearest > 0 and abs(value-nearest) <= tolerance else value


def _ceil(value: float) -> int:
    return safe_integer(ceil(_snap(value)), 'Count', minimum=0)


def _floor(value: float) -> int:
    return safe_integer(floor(_snap(value)), 'Count', minimum=0)


def _finite(*values: float) -> None:
    for value in values:
        finite_number(value, 'Calculated result')


def _validate(input) -> None:
    for f in fields(input):
        nonnegative(getattr(input, f.name), f.name)


@dataclass(frozen=True)
class HCSInput:
    daily_waste: float
    nominal_payload: float
    utilization: float
    pickup_minutes: float
    unloading_minutes: float
    site_minutes: float
    local_distance_km: float
    local_a: float
    local_b: float
    haul_one_way_km: float
    haul_a: float
    haul_b: float
    shift_hours: float
    off_route_fraction: float
    depot_minutes: float = 0


@dataclass(frozen=True)
class HCSResult:
    payload: float
    local_hours: float
    pickup_hours: float
    round_trip_km: float
    haul_hours: float
    trip_hours: float
    available_hours: float
    required_trips: int
    trips_per_vehicle: int
    feasible: bool
    required_vehicles: int | None
    capacity_per_vehicle: float
    required_route_km_per_day: float


def calculate_hcs(p: HCSInput) -> HCSResult:
    _validate(p)
    positive(p.nominal_payload, 'Nominal payload')
    positive(fraction(p.utilization, 'Utilization'), 'Utilization')
    positive(p.shift_hours, 'Shift hours')
    fraction(p.off_route_fraction, 'Off-route fraction')
    payload = p.nominal_payload * p.utilization
    local = p.local_a + p.local_b * p.local_distance_km
    pickup = (p.pickup_minutes + p.unloading_minutes) / 60 + local
    distance = 2 * p.haul_one_way_km
    haul = p.haul_a + p.haul_b * distance
    trip = pickup + p.site_minutes / 60 + haul
    available = max(0, p.shift_hours * (1-p.off_route_fraction) - p.depot_minutes/60)
    positive(payload, 'Calculated payload')
    positive(trip, 'Trip duration')
    _finite(distance, available)
    required = 0 if p.daily_waste == 0 else max(1, _ceil(p.daily_waste/payload))
    per_vehicle = _floor(available/trip)
    feasible = required == 0 or per_vehicle > 0
    vehicles = 0 if required == 0 else _ceil(required/per_vehicle) if feasible else None
    capacity = per_vehicle * payload
    route = required * (distance+p.local_distance_km)
    _finite(capacity, route)
    return HCSResult(payload, local, pickup, distance, haul, trip, available,
                     required, per_vehicle, feasible, vehicles, capacity, route)


@dataclass(frozen=True)
class SCSInput:
    daily_waste: float
    container_volume: float
    utilization: float
    loose_density: float
    vehicle_volume: float
    compaction_factor: float
    max_payload: float
    service_minutes: float
    between_minutes: float
    between_distance_km: float
    site_minutes: float
    haul_one_way_km: float
    haul_a: float
    haul_b: float
    shift_hours: float
    off_route_fraction: float
    depot_minutes: float = 0


@dataclass(frozen=True)
class SCSResult:
    bin_volume: float
    bin_mass: float
    loose_vehicle_volume: float
    volume_limit: int
    mass_limit: int
    max_bins: int
    required_bins: int
    round_trip_km: float
    haul_hours: float
    available_hours: float
    bins_per_trip: int
    trips_per_vehicle: int
    bins_per_vehicle: int
    trip_hours: float | None
    full_load_volume: float
    full_load_mass: float
    required_trips: int | None
    required_vehicles: int | None
    daily_route_km: float | None
    last_trip_bins: int | None
    feasible: bool


def calculate_scs(p: SCSInput) -> SCSResult:
    _validate(p)
    for field in ('container_volume','loose_density','vehicle_volume','max_payload','shift_hours'):
        positive(getattr(p,field),field)
    positive(fraction(p.utilization,'Utilization'),'Utilization')
    fraction(p.off_route_fraction,'Off-route fraction')
    if p.compaction_factor < 1:
        raise ValidationError('Compaction factor must be at least one')
    bv = p.container_volume*p.utilization
    bm = bv*p.loose_density
    lv = p.vehicle_volume*p.compaction_factor
    distance = 2*p.haul_one_way_km
    haul = p.haul_a+p.haul_b*distance
    available = max(0,p.shift_hours*(1-p.off_route_fraction)-p.depot_minutes/60)
    def time(bins):
        return bins*(p.service_minutes/60)+(bins-1)*(p.between_minutes/60)+p.site_minutes/60+haul
    positive(bv,'Bin volume'); positive(bm,'Bin mass'); positive(time(1),'Trip duration')
    _finite(lv,distance,haul,available)
    vl, ml = _floor(lv/bv), _floor(p.max_payload/bm)
    max_bins = min(vl,ml)
    if max_bins > 100000:
        raise ValidationError('Bin count exceeds model limits')
    required = 0 if p.daily_waste == 0 else max(1,_ceil(p.daily_waste/bm))
    bins_per_trip = trips = served = 0
    trip = None
    for bins in range(1,max_bins+1):
        hours = time(bins)
        positive(hours,'Trip duration')
        n = _floor(available/hours)
        if n == 0:
            break
        capacity = safe_integer(bins*n,'Shift capacity',minimum=0)
        if capacity >= served:
            bins_per_trip,trips,served,trip = bins,n,capacity,hours
    feasible = required == 0 or bins_per_trip > 0
    req_trips = 0 if required == 0 else _ceil(required/bins_per_trip) if feasible else None
    vehicles = 0 if required == 0 else _ceil(required/served) if feasible else None
    route = None if req_trips is None else req_trips*distance+(required-req_trips)*p.between_distance_km
    last = None if req_trips is None else 0 if req_trips == 0 else required-(req_trips-1)*bins_per_trip
    if route is not None:
        _finite(route)
    _finite(bins_per_trip*bv,bins_per_trip*bm)
    return SCSResult(bv,bm,lv,vl,ml,max_bins,required,distance,haul,available,bins_per_trip,trips,served,trip,
                     bins_per_trip*bv,bins_per_trip*bm,req_trips,vehicles,route,last,feasible)


@dataclass(frozen=True)
class TransferInput:
    daily_waste: float
    nominal_payload: float
    utilization: float
    loading_minutes: float
    unloading_minutes: float
    site_minutes: float
    haul_one_way_km: float
    haul_a: float
    haul_b: float
    shift_hours: float
    off_route_fraction: float
    depot_minutes: float = 0


def calculate_transfer(p: TransferInput) -> HCSResult:
    return calculate_hcs(HCSInput(p.daily_waste,p.nominal_payload,p.utilization,p.loading_minutes,
        p.unloading_minutes,p.site_minutes,0,0,0,p.haul_one_way_km,p.haul_a,p.haul_b,p.shift_hours,
        p.off_route_fraction,p.depot_minutes))


@dataclass(frozen=True)
class TransferRoute:
    name: str
    input: TransferInput


@dataclass(frozen=True)
class TransferRouteResult(HCSResult):
    name: str
    daily_waste: float


@dataclass(frozen=True)
class TransferNetworkResult:
    routes: tuple[TransferRouteResult,...]
    total_daily_waste: float
    total_required_trips: int
    total_required_vehicles: int | None
    total_required_route_km_per_day: float
    feasible: bool


def calculate_transfer_network(routes: Sequence[TransferRoute]) -> TransferNetworkResult:
    names = set()
    rows = []
    for route in routes:
        if not isinstance(route.name,str) or not route.name.strip() or route.name.strip().lower() in names:
            raise ValidationError('Route names must be unique and non-empty')
        name = route.name.strip()
        names.add(name.lower())
        result = calculate_transfer(route.input)
        rows.append(TransferRouteResult(**{f.name:getattr(result,f.name) for f in fields(result)},name=name,daily_waste=route.input.daily_waste))
    mass = sum(r.daily_waste for r in rows)
    trips = safe_integer(sum(r.required_trips for r in rows),'Network trips',minimum=0)
    distance = sum(r.required_route_km_per_day for r in rows)
    feasible = all(r.feasible for r in rows)
    vehicles = safe_integer(sum(r.required_vehicles or 0 for r in rows),'Network vehicles',minimum=0) if feasible else None
    _finite(mass,distance)
    return TransferNetworkResult(tuple(rows),mass,trips,vehicles,distance,feasible)
