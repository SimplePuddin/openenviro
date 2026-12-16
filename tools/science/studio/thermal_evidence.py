"""Independent fixture oracle for actual WtE download. No solver invocation."""
from hashlib import sha256
from math import fsum
from bounds import parse, near, need
from gate_evidence import archive_members
from profile_evidence import FILES
from thermal_review import restore, example


def verify_thermal(study_raw, thermal_raw):
    data=archive_members(study_raw,FILES,8*1024*1024)
    parent=parse(data['study/study-results.json'],8*1024*1024);b=parse(data['profile-binding.json'])
    q=restore(thermal_raw,parent,b)
    need(q['plan']==parent['plans'][0]['id'] and q['material']=='Food' and q['technology']=='wte' and q['fraction']==.5 and q['capacityTDay']==40 and q['settings']==example() and not q['acknowledged'],'WtE fixture query')
    r=parse(thermal_raw,2*1024*1024)['result'];rows=r['annual'];total=r['totals']
    need(r['status']=='SCREENING' and r['basis']=='REPRESENTED_DAY_AVERAGE_PRE_DECAY' and r['scientificAcceptance']=='NOT_ASSERTED' and r['projectWritten'] is False and r['baselineChanged'] is False and len(rows)==25,'WtE scope')
    # Independently compute annual quantities from declared teaching fractions.
    days=365;mass=40*days;dry=.4*mass;wet_lhv=20*.4-2.442*.6
    kwh=mass*1000*wet_lhv/3.6;net=kwh*.8*.3-mass*20;heat=kwh*.8*.4*.5
    c,h,o,n,s,cl=(dry*f/a for f,a in zip((.45,.06,.35,.025,.002,.003),(12.01,1.008,16,14.01,32.06,35.45),strict=True))
    co2=c*44.01;air=(c+(h-cl)/4+s-o/2)*1.6*(32+79/21*28.02)
    ash=dry*.11;bottom=ash*.8;dust=ash*.2*.01
    hcl_captured=cl*.9;so2_captured=s*.8
    reagent=mass*3/1000
    consumed=(hcl_captured/2+so2_captured)*74.094
    apc=ash*.2*.99+hcl_captured/2*110.978+so2_captured*120.138+reagent-consumed
    for i,a in enumerate(rows):
        available=91250*1.01**i*.35;stored=91250*1.01**i-240*.35*days
        need(a['year']==2030+i and a['days']==days,'WtE year identity')
        expected=dict(availableT=available,requestedT=available*.5,processedT=mass,capacityBypassT=available*.5-mass,unselectedT=available*.5,otherResidueT=stored-available,residualOutsideProcessT=stored-mass,feedDryT=dry,feedWaterT=mass*.6,wetLhv=wet_lhv,feedEnergyKWh=kwh,netElectricKWh=net,usefulHeatKWh=heat,auxElectricKWh=mass*20,unusedEnergyKWh=kwh*(1-.8*.3-.8*.4*.5),airT=air,reagentT=reagent,bottomAshT=bottom,apcResidueT=apc,stackDustT=dust,stackGasT=mass+air+reagent-bottom-apc-dust,fossilCo2T=0,biogenicCo2T=co2,stackSo2T=s*.2*64.06,stackHclT=cl*.1*36.458,bottomTreatmentT=bottom*.6,bottomDisposalT=bottom*.25,bottomUnresolvedT=bottom*.15,apcTreatmentT=apc*.1,apcDisposalT=apc*.7,apcUnresolvedT=apc*.2)
        need(set(a)=={'year','days',*expected},'WtE row fields')
        for k,v in expected.items():near(a[k],v,'independent WtE '+k,1e-5)
    need(set(total)==set(rows[0])-{'year','days','wetLhv'},'WtE total fields')
    for k,v in total.items():near(v,fsum(a[k] for a in rows),'WtE annual total '+k,1e-5)
    return dict(status='PASS',scope='ISSUED_WTE_RECORD_VERIFICATION',studyBinding=parent['binding'],thermalSha256=sha256(thermal_raw).hexdigest(),processedT=total['processedT'],bottomAshT=total['bottomAshT'],apcResidueT=total['apcResidueT'],netElectricKWh=total['netElectricKWh'],projectWritten=False,baselineChanged=False,scientificAcceptance='NOT_ASSERTED')
