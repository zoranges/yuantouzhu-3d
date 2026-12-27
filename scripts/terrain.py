"""Regenerate the local DEM and vector layers. Dependencies: numpy scipy pillow shapely requests."""
import json, pathlib, xml.etree.ElementTree as ET
import requests
from PIL import Image, ImageDraw
import numpy as np
from scipy.ndimage import map_coordinates, distance_transform_edt, gaussian_filter
from shapely.geometry import Polygon, box, LineString
from shapely.ops import unary_union

cache = pathlib.Path('output/research')
out = pathlib.Path('public/data')
for folder in (cache, out): folder.mkdir(parents=True,exist_ok=True)
def source(name, url):
    path = cache/name
    if not path.exists():
        r=requests.get(url, timeout=180, headers={'User-Agent':'YuantouzhuTour/0.1 offline processing'})
        r.raise_for_status()
        path.write_bytes(r.content)
    return path
root=ET.parse(source("all.osm","https://api.openstreetmap.org/api/0.6/map?bbox=120.16,31.49,120.251,31.55")).getroot()
dem=np.array(Image.open(source("cop","https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N31_00_E120_00_DEM/Copernicus_DSM_COG_10_N31_00_E120_00_DEM.tif")))
# Local tangent plane, metres about the centre of the bridge. Positive Z faces south.
lon, lat, mx, mz=120.211785,31.528573,94970,110880
ns={e.get('id'):(round((float(e.get('lon'))-lon)*mx,2),round((lat-float(e.get('lat')))*mz,2)) for e in root.findall('node')}
ways={int(e.get('id')):([ns[n.get('ref')] for n in e.findall('nd')], {i.get("k"):i.get("v") for i in e.findall("tag")}) for e in root.findall('way')}
def polygon(i):return Polygon(ways[i][0]).buffer(0)
bounds=box(-4600,-2260,3600,3460)
main=box(-2650,-620,2110,1490)
lake=Polygon(ways[4557604][0]+[(12500,18000),(-12000,18000)]).buffer(0)
land=bounds.difference(lake)
waters=[polygon(i) for i in [480006852,265208326,221154718,683840380,742414448,246087465,236157950,236157087]]
paths, houses, piers=[],[],[]
for i,(nodes,t) in ways.items():
    if t.get('natural')=='water' and len(nodes)>2: waters.append(polygon(i))
    if not main.contains(LineString(nodes).centroid): continue
    if 'highway' in t and t['highway'] not in ('proposed','construction'):
        width={'footway':2.4,'path':1.6,'steps':2,'service':4,'tertiary':7,'secondary':8,'track':3}.get(t['highway'],4.5)
        paths.append([width,nodes])
    if t.get('building') and len(nodes)>=4: houses.append([i,nodes[:-1]])
    if t.get('man_made')=='pier': piers.append(nodes)
land=land.difference(unary_union(waters)).union(unary_union([polygon(i) for i in [4546752,4546755,4546760]]))
# The lower rim of the arch is open water. Provide an unobstructed channel.
land=land.difference(Polygon([(-7,-5),(10,-2),(7,5),(-10,2)]))
# This mask is a distance field, with a finer sampling interval at the causeway.
def distance(x0,z0,x1,z1,res):
    mask=Image.new('L',(int((x1-x0)/res)+1,int((z1-z0)/res)+1))
    draw=ImageDraw.Draw(mask)
    def ring(co): return [((x-x0)/res,(z-z0)/res) for x,z in co.coords]
    parts=sorted(land.geoms,key=lambda g:-g.area)
    for poly in parts:
        draw.polygon(ring(poly.exterior),fill=1)
        for hole in poly.interiors:draw.polygon(ring(hole),fill=0)
    a=np.asarray(mask)>0
    d=gaussian_filter((distance_transform_edt(a)-distance_transform_edt(~a))*res,.68)
    return lambda x,z: map_coordinates(d,[(z-z0)/res,(x-x0)/res],order=1,mode='nearest')
far=distance(-4600,-2260,3600,3460,4)
near=distance(-300,-270,300,280,.5)
def axis(segments):
    return np.concatenate([np.arange(a[0],b[0],a[1]) for a,b in zip(segments,segments[1:])]).astype('<f4')
xs=axis([(-4580,32),(-2480,7),(-2000,38),(-350,6),(-175,1.4),(-20,.65),(50,2),(170,7),(1700,16),(3590,0)])
zs=axis([(-2250,26),(-550,8),(-160,2),(-70,.8),(90,1.8),(165,8),(1380,22),(3450,0)])
x,z=np.meshgrid(xs,zs)
weight=np.clip((215-np.hypot(x,z))/45,0,1)
d=far(x,z)*(1-weight)+near(x,z)*weight
raw=map_coordinates(dem,[(32-lat+z/mz)*3600,(lon-120+x/mx)*3600],order=3)
# Remove part of the canopy bias and grade the lake margin. The mesh is relative to water level.
rise=np.maximum(0,raw-8)*np.clip((d-2)/28,0,1)
h=np.where(d<0,np.maximum(-5,d*.9),np.minimum(1.45,d*1.1)+rise)
# Level small architectural sites.
for cx,cz,r in [(739,82,15),(1126,166,15),(-2257,1194,19),(-133,90,5)]:
    k=np.clip(2-np.hypot(x-cx,z-cz)/r,0,1)
    h=h*(1-k)+max(1.45,h[np.argmin(abs(zs-cz)),np.argmin(abs(xs-cx))])*k
with (out/'relief.bin').open('wb') as f:
    for v in (np.array([len(xs),len(zs)],'<u4'),xs,zs,np.round(h*100).astype('<i2')): f.write(v.tobytes())
def rings(p):
    for g in getattr(p,'geoms',[p]):
        if not isinstance(g,Polygon): continue
        yield [list(r.coords) for r in [g.exterior,*g.interiors]]
vector={'shore':list(rings(land.simplify(1.2))),'paths':paths,'houses':houses,'piers':piers,'ferry':ways[245979268][0]}
(out/'park.json').write_text(json.dumps(vector,separators=(',',':')))
print(h.shape, len(paths),len(houses),len(piers))
for cx,cz in [(0,0),(0,10),(-133,90),(-2257,1194),(739,82),(1126,166),(800,-90),(1600,600),(-1800,0)]:
    print(cx,cz, round(h[np.argmin(abs(zs-cz)),np.argmin(abs(xs-cx))],1))
