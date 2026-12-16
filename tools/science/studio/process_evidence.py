"""Independent analytic checks of actual process downloads, without a solver."""
from hashlib import sha256
from math import fsum,ceil
from bounds import parse, near, need
from gate_evidence import archive_members
from profile_evidence import FILES
from process_review import restore,examples


def verify_processes(study_raw,compost_raw,ad_raw):
    data=archive_members(study_raw,FILES,8*1024*1024)
    parent=parse(data['study/study-results.json'],8*1024*1024);b=parse(data['profile-binding.json'])
    plan=parent['plans'][0]['id'];n=25;days=365;d=40
    def inspect(raw,kind):
        q=restore(raw,parent,b)
        need(q['plan']==plan and q['material']=='Food' and q['technology']==kind and q['fraction']==.5 and q['capacityTDay']==40 and q['settings']==examples()[kind] and not q['acknowledged'],'Process fixture query')
        r=parse(raw,2*1024*1024)['result'];a=r['annual'];t=r['totals']
        need(r['status']=='SCREENING' and r['basis']=='REPRESENTED_DAY_AVERAGE_PRE_DECAY' and r['scientificAcceptance']=='NOT_ASSERTED' and r['projectWritten'] is False and r['baselineChanged'] is False and len(a)==n,'Process scope')
        for i,row in enumerate(a):
            available=91250*1.01**i*.35;processed=days*d;stored=91250*1.01**i-240*.35*days
            need(row['year']==2030+i and row['days']==days,'Process year identity')
            for k,v in dict(availableT=available,requestedT=available*.5,processedT=processed,capacityBypassT=available*.5-processed,unselectedT=available*.5,otherResidueT=stored-available,residualOutsideProcessT=stored-processed,feedDryT=processed*.4,feedWaterT=processed*.6).items():near(row[k],v,'independent '+kind+' '+k,1e-5)
        for k,v in t.items():near(v,fsum(x[k] for x in a),'annual total '+k,1e-5)
        near(t['processedT'],n*days*d,'lifetime capacity')
        return r,a,t
    c,rows,ct=inspect(compost_raw,'compost')
    area=(ceil(d/.55*30/300)+ceil(d/.55*.6*30/300))*7.5*62*1.3
    for x in rows:
        dry=d*days*.4;product=dry*.7/.6
        for k,v in dict(wetProductT=product,productDryT=dry*.7,apparentDryLossT=dry*.3,apparentWaterRemovalT=d*days*.6-product*.4,addedWaterT=0,areaM2=area,windrows=13).items():near(x[k],v,'independent compost '+k,1e-5)
        near(x['processedT']+x['addedWaterT'],x['wetProductT']+x['apparentDryLossT']+x['apparentWaterRemovalT'],'compost closure')
    near(c['peak']['areaM2'],area,'Compost peak');need(c['peak']['windrows']==13,'Windrow count')
    ad,rows,at=inspect(ad_raw,'ad')
    converted=d*days*.4*.8*.5*.7;mass=converted*1000
    C,H,O,N,S=(mass*f/a for f,a in zip((.49,.07,.4,.035,.005),(12.01,1.008,16,14.01,32.06),strict=True))
    ch4=(4*C+H-2*O-3*N-2*S)/8;co2=C-ch4;volume=ch4*22.414
    ox=volume*.95*.85*.98;electric=ox*9.97*.35-d*12*days;heat=ox*9.97*.4-(d*1200*4.18*15/3600+d*10)*days
    reactor=max(d*1200/1000*25,d*1000*.4*.8/3)/.8
    for x in rows:
        for k,v in dict(convertedVsT=converted,methaneNm3=volume,methaneT=ch4*(12.01+4*1.008)/1000,carbonDioxideT=co2*(12.01+32)/1000,netElectricKWh=electric,netHeatKWh=heat,reactorM3=reactor,addedWaterT=d*days*.2).items():near(x[k],v,'independent AD '+k,1e-5)
        near(x['processedT']+x['addedWaterT'],fsum(x[k] for k in ('cakeT','liquidT','methaneT','carbonDioxideT','ammoniaSideT','sulfideSideT')),'AD mass')
        need(x['methaneEmittedT']>0 and x['otherCapturedNm3']==0,'Methane management fixture')
    near(ad['peak']['reactorM3'],reactor,'AD peak')
    return dict(status='PASS',scope='ISSUED_PROCESS_RECORD_VERIFICATION',studyBinding=parent['binding'],compostSha256=sha256(compost_raw).hexdigest(),adSha256=sha256(ad_raw).hexdigest(),processedT=ct['processedT'],compostWetT=ct['wetProductT'],methaneNm3=at['methaneNm3'],projectWritten=False,baselineChanged=False,scientificAcceptance='NOT_ASSERTED')
