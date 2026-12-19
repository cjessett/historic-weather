"""Extract simplified regional borders from the Natural Earth data in QGIS."""
import json, os, subprocess, gzip
source = os.getenv('WORLD_MAP','/usr/share/qgis/resources/data/world_map.gpkg')
def lines(layer):
    raw = subprocess.check_output(['ogr2ogr','-f','GeoJSON','/vsistdout/',source,layer,'-spat','-180','14','-59','76','-simplify','.06','-lco','COORDINATE_PRECISION=2'])
    for feature in json.loads(raw)['features']:
        g = feature['geometry']
        if not g:
            continue
        for poly in g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]:
            if not poly: continue
            line=[]
            for x,y in poly[0]:
                if -180<=x<=-58 and 13<=y<=77:
                    line.extend([x,y])
                else:
                    if len(line)>3: yield line
                    line=[]
            if len(line)>3: yield line
data = [list(lines(l)) for l in ['states_provinces','countries']]
open('public/coast.bin','wb').write(gzip.compress(json.dumps(data,separators=(',',':')).encode(),mtime=0))
