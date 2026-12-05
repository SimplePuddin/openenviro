"""Integrated city screening API and interoperability with web CityScenario v1.

Only shared city inputs are serialized. Engineering settings are explicit,
independent Python inputs; web exports do not contain live laboratory settings.
"""
from dataclasses import asdict, dataclass, field, replace
from datetime import datetime
from pathlib import Path
import json
import re
from ._validation import finite_number, nonnegative, fraction, represented_days, year, safe_integer
from .errors import ValidationError
from .annual_waste import AnnualWasteRow, WasteSchedule, project_landfill_schedule
from .fleet import HCSInput, SCSInput, TransferInput, HCSResult, SCSResult, calculate_hcs, calculate_scs, calculate_transfer
from .compost import (CompostAmendment, CompostMixResult, ConditioningResult, AerationSettings, AerationResult,
    calculate_compost_mix, sakarya_compost_feed, solve_moisture_target, calculate_compost_aeration, sakarya_aerobic_materials)
from .compost_facility import CompostFacilityInput, CompostFacilityResult, calculate_compost_facility
from .landfill import (LandfillGeometryInput, LandfillCapacityYear, calculate_landfill_geometry, calculate_landfill_capacity_schedule)
from .landfill_phases import LandfillPhaseYear, calculate_landfill_phases, landfill_phase_end_years
from .landfill_gas import LandfillGasWasteYear
from .gas_scenario import GasScenarioInput, calculate_gas_scenario

CITY_SCENARIO_SCHEMA_VERSION = 1
MAX_CITY_OPERATING_YEARS = 200
MAX_CITY_JSON_LENGTH = 2_000_000


def _record(obj, keys, label):
    if not isinstance(obj, dict) or set(obj) != set(keys):
        raise ValidationError(f'{label} has missing or unknown fields')
    return obj


def _text(value, label, maximum, empty=False):
    if not isinstance(value, str):
        raise ValidationError(f'{label} must be a string')
    value = value.strip().strip('\ufeff').strip()
    if (not empty and not value) or len(value.encode('utf-16-le', errors='surrogatepass'))//2 > maximum:
        raise ValidationError(f'Invalid {label} length')
    # Reject unpaired surrogates so exported UTF-8 is well formed.
    try:
        value.encode('utf-8')
    except UnicodeError as exc:
        raise ValidationError(f'Invalid Unicode in {label}') from exc
    return value


def _id(value, trim=True):
    if trim:
        value = _text(value, 'Scenario ID', 80)
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,79}', value):
        raise ValidationError('Invalid scenario ID')
    return value


def _version(value):
    if finite_number(value, 'Schema version') != 1:
        raise ValidationError('Unsupported schema version')


def _decode(text):
    if not isinstance(text, str) or len(text.encode('utf-16-le', errors='surrogatepass'))//2 > MAX_CITY_JSON_LENGTH:
        raise ValidationError('Invalid JSON text or size limit exceeded')
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValidationError(f'Duplicate JSON key: {key}')
            result[key] = value
        return result
    def constant(value):
        raise ValidationError(f'Non-finite JSON constant: {value}')
    try:
        return json.loads(text.removeprefix('\ufeff'), object_pairs_hook=pairs, parse_constant=constant)
    except (ValueError, RecursionError) as exc:
        raise ValidationError('Invalid scenario JSON') from exc


@dataclass(frozen=True, slots=True)
class CityProjection:
    base_year: int = 2025
    base_population: float = 1123693
    annual_population_growth: float = .016471447950239335
    start_year: int = 2031
    end_year: int = 2060
    base_waste_rate: float = 1.1
    annual_waste_rate_growth: float = 0
    recycling_fraction: float = .3
    compost_fraction_of_residual: float = .5
    compost_reject_fraction: float = 0
    days_in_year: int = 365

    def __post_init__(self):
        for key in ('base_year','start_year','end_year'):
            object.__setattr__(self,key,year(getattr(self,key),key))
        if not self.base_year <= self.start_year <= self.end_year:
            raise ValidationError('Require reference year <= start year <= end year')
        if self.end_year-self.start_year+1 > MAX_CITY_OPERATING_YEARS:
            raise ValidationError('City scenario supports up to 200 operating years')
        for key in ('base_population','base_waste_rate'):
            object.__setattr__(self,key,nonnegative(getattr(self,key),key))
        for key in ('annual_population_growth','annual_waste_rate_growth'):
            v=finite_number(getattr(self,key),key)
            if v < -1: raise ValidationError(f'{key} must be at least -1')
            object.__setattr__(self,key,v)
        for key in ('recycling_fraction','compost_fraction_of_residual','compost_reject_fraction'):
            object.__setattr__(self,key,fraction(getattr(self,key),key))
        object.__setattr__(self,'days_in_year',represented_days(self.days_in_year))

    def schedule(self) -> WasteSchedule:
        return project_landfill_schedule(**asdict(self))

    def to_dict(self) -> dict:
        return {web:getattr(self,py) for py,web in _PROJECTION_FIELDS.items()}

    @classmethod
    def from_dict(cls, value):
        r=_record(value,_PROJECTION_FIELDS.values(),'Projection')
        return cls(**{py:r[web] for py,web in _PROJECTION_FIELDS.items()})


_PROJECTION_FIELDS={
    'base_year':'baseYear','base_population':'basePopulation','annual_population_growth':'annualPopulationGrowth',
    'start_year':'startYear','end_year':'endYear','base_waste_rate':'baseWasteRate',
    'annual_waste_rate_growth':'annualWasteRateGrowth','recycling_fraction':'recyclingFraction',
    'compost_fraction_of_residual':'compostFractionOfResidual','compost_reject_fraction':'compostRejectFraction','days_in_year':'daysInYear',
}


@dataclass(frozen=True, slots=True)
class CityScenario:
    id: str
    name: str
    city_name: str
    country: str
    design_year: int
    projection: CityProjection
    origin: str = 'user-defined'
    note: str = ''

    def __post_init__(self):
        object.__setattr__(self,'id',_id(self.id))
        for key, limit in [('name',120),('city_name',120),('country',120),('note',2000)]:
            object.__setattr__(self,key,_text(getattr(self,key),key,limit,key=='note'))
        if self.origin not in ('reference','user-defined'):
            raise ValidationError('Unknown scenario origin')
        if not isinstance(self.projection,CityProjection):
            raise ValidationError('Expected CityProjection')
        object.__setattr__(self,'design_year',safe_integer(self.design_year,'Design year',minimum=self.projection.start_year,maximum=self.projection.end_year))
        self.projection.schedule()  # Validate numerical range at the boundary, like TS parseCityScenario.

    @classmethod
    def sakarya_reference(cls):
        return cls('sakarya-reference','Sakarya 2031-2060','Sakarya','T\u00fcrkiye',2060,CityProjection(),
            'reference','ENVE307 Sakarya reference scenario; geometric population projection with report-specific annual growth. Planning assumptions, not observed future data.')

    @classmethod
    def from_dict(cls,value):
        r=_record(value,('schemaVersion','id','name','city','designYear','projection','provenance'),'City scenario')
        _version(r['schemaVersion'])
        city=_record(r['city'],('name','country'),'City')
        p=_record(r['provenance'],('origin','note'),'Provenance')
        return cls(r['id'],r['name'],city['name'],city['country'],r['designYear'],CityProjection.from_dict(r['projection']),p['origin'],p['note'])

    def to_dict(self) -> dict:
        return dict(schemaVersion=1,id=self.id,name=self.name,city=dict(name=self.city_name,country=self.country),
            designYear=self.design_year,projection=self.projection.to_dict(),provenance=dict(origin=self.origin,note=self.note))

    @classmethod
    def from_json(cls,text):
        return cls.from_dict(_decode(text))

    def to_json(self) -> str:
        return json.dumps(self.to_dict(),ensure_ascii=False,allow_nan=False,indent=2)

    @classmethod
    def from_file(cls,path):
        return cls.from_json(_read_text(path))

    @classmethod
    def from_library_json(cls,text,record_id):
        """Read one entry by saved record ID (not the inner scenario ID)."""
        key=_id(record_id,trim=False)
        library=_record(_decode(text),('schemaVersion','records'),'Scenario library')
        _version(library['schemaVersion'])
        records=library['records']
        if not isinstance(records,list) or len(records)>100:
            raise ValidationError('Library supports up to 100 records')
        found=None; seen=set()
        for value in records:
            r=_record(value,('id','label','createdAt','updatedAt','scenario'),'Saved record')
            k=_id(r['id'],trim=False)
            if k in seen: raise ValidationError('Duplicate saved record ID')
            seen.add(k); _text(r['label'],'Label',120)
            created=_timestamp(r['createdAt']); updated=_timestamp(r['updatedAt'])
            if updated<created: raise ValidationError('Update precedes creation')
            scenario=cls.from_dict(r['scenario'])
            if k==key: found=scenario
        if found is None: raise ValidationError('Saved record not found')
        return found

    @classmethod
    def from_library_file(cls,path,record_id):
        return cls.from_library_json(_read_text(path),record_id)

    def simulate(self,settings=None):
        return simulate_city(self,settings)


def _read_text(path):
    # Bounded read; 4 bytes per UTF-16 unit is a conservative UTF-8 bound.
    try:
        with Path(path).open('rb') as f:
            raw=f.read(MAX_CITY_JSON_LENGTH*4+4)
        if len(raw)>MAX_CITY_JSON_LENGTH*4+3: raise ValidationError('JSON file too large')
        return raw.decode('utf-8-sig')
    except (OSError,UnicodeError) as exc:
        raise ValidationError('Unable to read UTF-8 scenario JSON') from exc


def _timestamp(value):
    if not isinstance(value,str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z',value):
        raise ValidationError('Invalid record timestamp')
    try: return datetime.fromisoformat(value.replace('Z','+00:00'))
    except ValueError as exc: raise ValidationError('Invalid record timestamp') from exc


@dataclass(frozen=True, slots=True)
class CityEngineeringSettings:
    """Reference screening settings; load fields in templates are replaced.

    HCS/SCS are alternative whole-city collection estimates. Transfer is a
    separate hypothetical final-landfill-feed transport service, not a route plan.
    Gas collection dates are relative to first and last operating year.
    """
    hcs: HCSInput = HCSInput(0,4,.9,5,5,25,1,.06,.042,20,.0022,.014,8,.15)
    scs: SCSInput = SCSInput(0,.8,.9,.25,20,2,10,3,3,1,15,20,.0022,.014,8,.15)
    transfer: TransferInput = TransferInput(0,20,.9,5,5,25,36,.0022,.014,8,.15)
    compost_target_moisture: float = .55
    compost_facility: CompostFacilityInput = CompostFacilityInput(0)
    aeration: AerationSettings = AerationSettings()
    compacted_density: float = .8
    cover_fraction: float = .2
    reserve_fraction: float = .2
    geometry: LandfillGeometryInput = LandfillGeometryInput()
    years_per_phase: int = 10
    gas_template: GasScenarioInput = field(default_factory=lambda: GasScenarioInput(()))
    collection_delay_years: int = 4
    collection_years_after_closure: int = 20


@dataclass(frozen=True, slots=True)
class CityFleetResult:
    hcs: HCSResult
    scs: SCSResult
    transfer: HCSResult
    collection_load: float
    transfer_load: float


@dataclass(frozen=True, slots=True)
class CityCompostResult:
    incoming_feed: float
    raw_mix: CompostMixResult
    conditioning: ConditioningResult
    facility: CompostFacilityResult | None
    aeration: AerationResult | None


@dataclass(frozen=True, slots=True)
class CityLandfillResult:
    total_mass: float
    capacity: dict
    geometry: dict
    phases: dict


@dataclass(frozen=True, slots=True)
class CitySimulationResult:
    scenario: CityScenario
    settings: CityEngineeringSettings
    schedule: WasteSchedule
    waste: AnnualWasteRow
    fleet: CityFleetResult
    compost: CityCompostResult
    landfill: CityLandfillResult
    gas_scenario: dict | None
    gas_error: str | None
    collection_start_year: int
    collection_end_year: int
    gas_end_year: int
    warnings: tuple[str,...]

    @property
    def population(self): return self.waste.population
    @property
    def daily_waste(self): return self.waste.daily_generated
    @property
    def gas(self): return None if self.gas_scenario is None else self.gas_scenario['gas']
    @property
    def energy(self): return None if self.gas_scenario is None else self.gas_scenario['energy']
    @property
    def climate(self): return None if self.gas_scenario is None else self.gas_scenario['climate']
    @property
    def metrics(self) -> dict:
        """16 shared M12.05 comparison metrics, in the web engine's units."""
        d=self.waste; t=self.schedule.totals; c=self.landfill.capacity; g=self.gas
        return dict(population=d.population,dailyWaste=d.daily_generated,dailyRecycled=d.daily_recycled,
            dailyCompostFeed=d.daily_compost_feed,dailyLandfill=d.daily_landfill,
            landfillShare=None if d.effective_landfill_fraction is None else d.effective_landfill_fraction*100,
            totalWaste=t.generated,totalLandfill=t.landfill,totalCompostRejects=t.compost_reject,
            occupiedAirspace=c['occupied_volume'],targetAirspace=c['target_airspace'],
            capacityUtilization=c['occupied_volume']/self.landfill.geometry['gross_volume']*100,
            peakGas=None if g is None else (g['peak']['total_gas_volume'] if g['peak'] else 0),
            netElectricity=None if self.energy is None else self.energy['totals']['net_electricity_mwh'],
            emittedMethane=None if self.climate is None else self.climate['totals']['emitted_methane_tonnes'],
            climateBenefit=None if self.climate is None else self.climate['totals']['net_climate_benefit_tco2e'])

    def to_dict(self) -> dict:
        """Result snapshot, NOT the editable web scenario interchange format."""
        data=asdict(self); data['scenario']=self.scenario.to_dict(); data['metrics']=self.metrics
        return data


def simulate_city(scenario: CityScenario, settings: CityEngineeringSettings | None = None) -> CitySimulationResult:
    if not isinstance(scenario,CityScenario): raise ValidationError('Expected CityScenario')
    a=CityEngineeringSettings() if settings is None else settings
    if not isinstance(a,CityEngineeringSettings): raise ValidationError('Expected CityEngineeringSettings')
    schedule=scenario.projection.schedule(); d=schedule.rows[scenario.design_year-schedule.start_year]
    warnings=[]
    if scenario.projection.days_in_year!=365:
        warnings.append('The annual waste schedule uses a nonstandard represented-day count; gas flow conversion still uses a nominal 8760-hour year.')
    if scenario.projection.compost_reject_fraction>0:
        warnings.append('Compost rejects are a fraction of allocated incoming wet MSW, not of the conditioned mixture or final compost.')
    fleet=CityFleetResult(calculate_hcs(replace(a.hcs,daily_waste=d.daily_generated)),
        calculate_scs(replace(a.scs,daily_waste=d.daily_generated)),calculate_transfer(replace(a.transfer,daily_waste=d.daily_landfill)),d.daily_generated,d.daily_landfill)
    for name,result in [('HCS',fleet.hcs),('SCS',fleet.scs),('Transfer',fleet.transfer)]:
        if not result.feasible: warnings.append(f'{name} reference service is infeasible with the selected engineering settings.')
    feed=sakarya_compost_feed(d.daily_compost_feed); raw=calculate_compost_mix(feed)
    condition=solve_moisture_target(feed,CompostAmendment('Wood chips',.2,.495,.002),a.compost_target_moisture)
    facility=None; aeration=None
    if condition.feasible and condition.mix is not None:
        facility=calculate_compost_facility(replace(a.compost_facility,conditioned_wet_mass=condition.mix.total_wet_mass,initial_moisture_fraction=condition.mix.moisture_fraction))
        aeration=calculate_compost_aeration(sakarya_aerobic_materials(d.daily_compost_feed,condition.amendment_mass),a.aeration)
    elif d.daily_compost_feed==0:
        # No recipe is defined, but zero feed needs zero infrastructure.
        facility=calculate_compost_facility(replace(a.compost_facility,conditioned_wet_mass=0,initial_moisture_fraction=a.compost_target_moisture))
        aeration=calculate_compost_aeration(sakarya_aerobic_materials(0,0),a.aeration)
    else:
        warnings.append(f'Compost conditioning unavailable: {condition.reason}')
    compost=CityCompostResult(d.daily_compost_feed,raw,condition,facility,aeration)
    geometry=calculate_landfill_geometry(a.geometry)
    capacity=calculate_landfill_capacity_schedule([LandfillCapacityYear(r.annual_landfill,a.compacted_density,a.cover_fraction,r.year) for r in schedule.rows],a.reserve_fraction,geometry['gross_volume'])
    phase_ends=landfill_phase_end_years(schedule.start_year,schedule.end_year,a.years_per_phase)
    phases=calculate_landfill_phases(a.geometry,[LandfillPhaseYear(r['year'],r['occupied_volume']) for r in capacity['rows']],phase_ends,a.reserve_fraction)
    landfill=CityLandfillResult(schedule.total_landfill_mass,capacity,geometry,phases)
    delay=safe_integer(a.collection_delay_years,'Collection delay',minimum=0,maximum=200)
    after=safe_integer(a.collection_years_after_closure,'Collection years after closure',minimum=0,maximum=200)
    post=safe_integer(a.gas_template.post_closure_years,'Post-closure years',minimum=0,maximum=200)
    start=schedule.start_year+delay; end=schedule.end_year+after; gas_end=schedule.end_year+post
    gas=None; error=None
    try:
        if gas_end>9999: raise ValidationError('Post-closure gas horizon exceeds year 9999.')
        gas=calculate_gas_scenario(replace(a.gas_template,waste=tuple(LandfillGasWasteYear(r.year,r.annual_landfill) for r in schedule.rows),collection_start_year=start,collection_end_year=end))
        warnings.extend(gas['warnings'])
    except ValidationError as exc:
        error=str(exc); warnings.append(f'Gas results unavailable: {error}')
    if not capacity['capacity_adequate']:
        warnings.append('Fixed reference landfill capacity is insufficient. Gas estimates use planned waste intake, not actual feasible acceptance.')
    elif not capacity['target_adequate']:
        warnings.append('Fixed reference landfill fits the waste but does not meet the target reserve.')
    return CitySimulationResult(scenario,a,schedule,d,fleet,compost,landfill,gas,error,start,end,gas_end,tuple(warnings))
