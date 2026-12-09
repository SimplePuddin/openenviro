"""Explicit single terminal stream adapter. Same canonical JSON as TypeScript.
Only known MRF property names are converted to the existing Python API.
"""
from .anaerobic_digestion import calculate_anaerobic_digestion, _object, _fraction
from .mrf import calculate_mrf
from .errors import ValidationError

# IDs are data, never interpreted as mapping keys or transformed.
_MRF_NAMES = {'periodDays':'period_days','wetMass':'wet_mass','waterMass':'water_mass','dryMass':'dry_mass','elementMasses':'element_masses','uncharacterizedDryMass':'uncharacterized_dry_mass','biodegradableDryMass':'biodegradable_dry_mass','remainingDryMass':'remaining_dry_mass','capacityTonnesPerHour':'capacity_tonnes_per_hour','operatingHours':'operating_hours','availabilityFraction':'availability_fraction','targetComponentIds':'target_component_ids','componentId':'component_id','otherOutflow':'other_outflow'}


def _mrf_json(value):
    if type(value) is list:
        return [_mrf_json(x) for x in value]
    if type(value) is dict:
        out = {}
        for k,v in value.items():
            if k in _MRF_NAMES.values():
                raise ValidationError('MRF adapter requires canonical camelCase fields')
            name = _MRF_NAMES.get(k,k)
            if name in out:
                raise ValidationError('MRF duplicate field after mapping')
            out[name] = _mrf_json(v)
        return out
    return value


def calculate_ad_from_mrf(input: dict) -> dict:
    _object(input, ('process','streamKey','declarations','settings'), 'MRF AD link')
    if type(input['streamKey']) is not str or len(input['streamKey'].encode('utf-16-le',errors='surrogatepass'))//2>1024 or type(input['settings']) is not dict or 'feeds' in input['settings']:
        raise ValidationError('Explicit stream and settings required')
    mrf=calculate_mrf(_mrf_json(input['process']))
    stream=next((s for s in mrf['terminal_streams'] if s['key']==input['streamKey']),None)
    if stream is None: raise ValidationError('Unknown MRF terminal stream')
    declarations=input['declarations']; days=mrf['period_days']
    if type(declarations) is not list or len(declarations)!=len(stream['components']):
        raise ValidationError('Every selected stream component requires an ordered AD declaration')
    feeds=[]; rows=[]
    for row,d in zip(stream['components'],declarations):
        _object(d,('id','routeFraction','volatileFractionOfSolids','degradableFractionOfVs','conversionFraction','substrate','source'),'declaration')
        if row['id']!=d['id']:raise ValidationError('Component order mismatch')
        route=_fraction(d['routeFraction'],'route fraction')
        available=row['wet_mass']*1000/days; routed=available*route
        feeds.append({**{k:v for k,v in d.items() if k!='routeFraction'},'wetKgPerDay':routed,'totalSolidsFraction':0. if row['wet_mass']==0 else min(1.,row['dry_mass']/row['wet_mass'])})
        rows.append({'id':row['id'],'routeFraction':route,'availableWetKgPerDay':available,'routedWetKgPerDay':routed,'remainingWetKgPerDay':available-routed,
                     'routedSolidsKgPerDay':row['dry_mass']*1000/days*route,'routedElementKgPerDay':{e:row['element_masses'][e]*1000/days*route for e in 'CHONSP'},
                     'availableBiodegradableKgPerDay':row['biodegradable_dry_mass']*1000/days*route})
    ad_input={**input['settings'],'feeds':feeds}; result=calculate_anaerobic_digestion(ad_input)
    for i,row in enumerate(rows):
        eligible=result['feeds'][i]['eligibleVsKgPerDay']; available=row.pop('availableBiodegradableKgPerDay')
        def enough(a,b):return a<=b+1e-8*max(a,b)
        if not enough(eligible,available):raise ValidationError('AD eligible VS exceeds declared MRF biodegradable dry inventory')
        for e in 'CHONS':
            if not enough(eligible*feeds[i]['substrate'][e],row['routedElementKgPerDay'][e]):raise ValidationError('AD substrate exceeds routed MRF element inventory')
        row['eligibleVsKgPerDay']=eligible
    return {'modelId':'mrf-terminal-to-ad-v1','streamKey':stream['key'],'streamKind':stream['kind'],'periodDays':days,'allocations':rows,'adInput':ad_input,'result':result,
            'warnings':['ONE_EXPLICIT_TERMINAL_STREAM_ONLY','VS_AND_SUBSTRATE_ARE_DECLARED_NOT_INFERRED','BIODEGRADABLE_LEDGER_IS_A_CONSERVATIVE_INVENTORY_CAP_NOT_BMP','NO_AUTOMATIC_WRITEBACK_OR_DIVERSION_CREDIT']}
