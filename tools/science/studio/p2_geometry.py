"""Local Cartesian metres. The design plane is above a piecewise planar surveyed bed."""
from collections import Counter
from math import hypot, fsum, isclose
from bounds import need

def tetra(a,b,c):
    return (a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])
            +a[2]*(b[0]*c[1]-b[1]*c[0]))/6

def closed(vertices,faces,reference):
    edges=Counter((i,j) for a,b,c in faces for i,j in ((a,b),(b,c),(c,a)))
    need(all(n==edges[j,i]==1 for (i,j),n in edges.items()),'mesh')
    o=vertices[0]
    xyz=[tuple(a-b for a,b in zip(v,o)) for v in vertices]
    vol=fsum(tetra(xyz[i],xyz[j],xyz[k]) for i,j,k in faces)
    need(vol>0 and isclose(vol,reference,rel_tol=1e-9,abs_tol=1e-7),'volume')
    return dict(vertices=vertices,faces=faces,volume=vol,integral=reference,closed=True)

def mesh(x,y,w,h,n,bed,top):
    def layer(z): return [[x+i*w/n,y+j*h/n,z[k]] for k in range((n+1)**2) for j,i in [divmod(k,n+1)]]
    count=(n+1)**2
    vertices=layer(bed)+layer([top]*count)
    faces=[]
    v=0.
    for j in range(n):
        for i in range(n):
            a=j*(n+1)+i
            b,c,d=a+1,a+n+2,a+n+1
            for t in ((a,b,c),(a,c,d)):
                faces.append([k+count for k in t])
                faces.append(list(t[::-1]))
            v+=w*h/(6*n*n)*(6*top-2*bed[a]-bed[b]-2*bed[c]-bed[d])
    rim=[*range(n),*(j*(n+1)+n for j in range(n)),
         *(count-1-i for i in range(n)),*((n-j)*(n+1) for j in range(n))]
    for i,a in enumerate(rim):
        b=rim[(i+1)%len(rim)]
        faces.extend([[a,b,b+count],[a,b+count,a+count]])
    return closed(vertices,faces,v)

def terrain(c):
    w,h,t=c['width'],c['depth'],c['top']
    z=c['elevations']
    dx,dy=w/4,h/4
    need(len(z)==25 and all(v is None or 0.1<=t-v<=500 for v in z),'elevations')
    missing=0
    partial=0.
    slopes=[]
    for j in range(4):
        for i in range(4):
            a=5*j+i
            u,b,d,e=[z[k] for k in (a,a+1,a+5,a+6)]
            if None in (u,b,d,e):
                missing+=1
                continue
            partial+=dx*dy*(t-(2*u+b+d+2*e)/6)
            slopes.extend([100*hypot((b-u)/dx,(e-b)/dy),100*hypot((e-d)/dx,(d-u)/dy)])
    site=dict(area=w*h,step=[dx,dy],missing=missing,missingArea=missing*dx*dy,knownVolume=partial,
              datum=c['datum'],survey=c['survey'],slope=max(slopes,default=None),sensitivity=w*h*.1,
              width=w,depth=h,top=t,bed=z,ready=not missing)
    if missing:return site
    fine=mesh(0,0,w,h,4,z,t)
    coarse=mesh(0,0,w,h,2,[z[5*j+i] for j in (0,2,4) for i in (0,2,4)],t)
    need(isclose(partial,fine['volume'],rel_tol=1e-9),'volume')
    plant=mesh(w+max(3,w*.08),0,c['hallW'],c['hallD'],1,[t]*4,t+c['hallH'])
    need(isclose(plant['volume'],c['hallW']*c['hallD']*c['hallH'],rel_tol=1e-9),'volume')
    site.update(fine=fine,hall=plant,coarse=coarse['volume'],delta=fine['volume']-coarse['volume'],
                slopeExceeded=site['slope']>c['slopeLimit'])
    return site

def lines(site):
    """One plan unit = 1 m. Elevation profile is offset in model space below the plan."""
    need(site['ready'],'elevations')
    w,h,t=site['width'],site['depth'],site['top']
    def ring(name,pts):
        for a,b in zip(pts,pts[1:]+pts[:1]):yield (name,a,b)
    yield from ring('CELL',[[0,0,t],[w,0,t],[w,h,t],[0,h,t]])
    for i in range(1,4):yield ('DRAINS',[w*i/4,0,t],[w*i/4,h,t])
    v=site['hall']['vertices']
    yield from ring('PLANT',[v[i] for i in (0,1,3,2)])
    v=site['fine']['vertices']
    for j in range(5):
        for i in range(5):
            k=j*5+i
            if i<4: yield ('BED',v[k],v[k+1])
            if j<4: yield ('BED',v[k],v[k+5])
    off=-10.
    section=[[i*w/4,off+site['bed'][10+i]-t,0] for i in range(5)]
    yield from ring('SECTION',[[0,off,0],*section,[w,off,0]])
    yield ('SCALE',[0,h+5,0],[10,h+5,0])

def dxf(site):
    records=list(lines(site))
    data=[]
    def put(*pairs):
        for key,value in pairs:
            data.extend([str(key),format(value,'.12f') if type(value) is float else str(value)])
    put((0,'SECTION'),(2,'HEADER'),(9,'$ACADVER'),(1,'AC1015'),(9,'$INSUNITS'),(70,6),
        (9,'$MEASUREMENT'),(70,1),(0,'ENDSEC'),(0,'SECTION'),(2,'TABLES'),(0,'TABLE'),(2,'LAYER'),(5,'2'),(330,'0'),(100,'AcDbSymbolTable'),(70,7))
    for i,k in enumerate(['0','CELL','DRAINS','PLANT','BED','SECTION','SCALE']):
        put((0,'LAYER'),(5,format(16+i,'X')),(330,'2'),(100,'AcDbSymbolTableRecord'),(100,'AcDbLayerTableRecord'),(2,k),(70,0),(62,7-i),(6,'CONTINUOUS'))
    put((0,'ENDTAB'),(0,'ENDSEC'),(0,'SECTION'),(2,'ENTITIES'))
    for k,a,b in records:
        put((0,'LINE'),(100,'AcDbEntity'),(8,k),(100,'AcDbLine'),
            (10,a[0]),(20,a[1]),(30,a[2]),(11,b[0]),(21,b[1]),(31,b[2]))
    put((0,'ENDSEC'),(0,'EOF'))
    return '\r\n'.join(data)+'\r\n'
