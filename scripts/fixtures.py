"""Rebuild the pinned storm with an independent decoder (Python 3.12).
Install numpy, numcodecs, requests. Global source chunks are cached outside Git.
"""
import datetime as dt
import gzip
import os
import struct
from pathlib import Path
from urllib.parse import quote

import numcodecs.blosc as blosc
import numpy as np
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

cache = Path(os.getenv("STORM_CACHE", ".cache"))
cache.mkdir(exist_ok=True)
session = requests.Session()
session.mount("https://", HTTPAdapter(max_retries=Retry(total=4, backoff_factor=1, status_forcelist=[429,502,503,504])))
era = 'gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3/'
normal = 'weatherbench2/datasets/era5-hourly-climatology/1990-2019_6h_1440x721.zarr/'
anchor = (dt.datetime(2023,1,9,18) - dt.datetime(1900,1,1)) // dt.timedelta(hours=1)

def read(k, loc, start=0, end=None):
    file = cache / k
    if file.exists():
        return file.read_bytes()
    bucket, key = loc.split('/',1)
    url = f"https://storage.googleapis.com/storage/v1/b/{bucket}/o/{quote(key, safe='')}?alt=media"
    response = session.get(url, headers={'Range':f'bytes={start}-{end}'} if end else {}, timeout=90)
    response.raise_for_status()
    if end and len(response.content) != end-start+1:
        raise ValueError('unexpected range response')
    file.write_bytes(response.content)
    return response.content

def height(t):
    key = 'g'+str(t)
    loc = era+f'geopotential/{t}.0.0.0'
    data = read(key+'.head',loc,0,2047)
    start = 21*721*1440*4
    block = int.from_bytes(data[8:12], 'little')
    lo, hi = start//block, (start+721*1440*4-1)//block+1
    ix = np.frombuffer(data[16:],'<u4')
    # Rebuild the Blosc header for just the contiguous 500 hPa blocks.
    assert np.all(ix[lo+1:hi+1] > ix[lo:hi])
    vals = read(key+'.range',loc,int(ix[lo]),int(ix[hi]-1))
    offsets = ix[lo:hi]-ix[lo]+16+(hi-lo)*4
    cut = data[:4]+struct.pack('<III',block*(hi-lo),block,len(vals)+16+(hi-lo)*4)+offsets.tobytes()+vals
    return np.frombuffer(blosc.decompress(cut),'<f4')[start//4-lo*block//4:][:721*1440].reshape(721,1440)

def write(layer,t,fields,scale):
    grids = np.stack(fields)[:,60:301,720:1201]
    packed = np.round(grids*scale)
    assert np.isfinite(packed).all() and np.abs(packed).max()<32767
    delta = np.diff(packed.astype('<i2'),axis=2,prepend=np.zeros_like(packed[:,:,:1],dtype='<i2'))
    Path(f'public/storm/{layer}-{t}.bin').write_bytes(gzip.compress(delta.tobytes(),mtime=0))

def surface(name,t):
    data = read(name+str(t),era+name+f'/{t}.0.0')
    return np.frombuffer(blosc.decompress(data),'<f4').reshape(721,1440)

if __name__=='__main__':
    for t in range(anchor-18,anchor+30,6):
        day, slot = (t-anchor+18)//24+8, t%24//6
        loc = normal+f'geopotential/{slot//3}.{day//3}.7.0.0'
        data = read('clim'+str(slot//3)+'-'+str(day//3),loc)
        ref = np.frombuffer(blosc.decompress(data),'<f4').reshape(3,3,721,1440)[slot%3,day%3]
        write('height',t,[height(t)/9.80665,ref/9.80665],1)
    write('wind',anchor,[surface('10m_'+k+'_component_of_wind',anchor) for k in 'uv'],10)
    hours = [np.maximum(0,surface('total_precipitation',anchor-j)) for j in range(24)]
    for n in [6,24]:
        write('rain'+str(n),anchor,[sum(hours[:n])*1000],100)
