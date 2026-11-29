"""Extract only solar join IDs, districts and exact geometry from existing MVTs.

Preserves feature IDs, type, geometry command bytes, extent and layer names.
All energy, height and use attributes are omitted. Uses only Python stdlib.
"""
from pathlib import Path
import argparse
import hashlib
import json

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT.parent/'outputs/building_energy_3d/use_cnn/energy_export'
DEST=ROOT/'public/data/philadelphia/solar-footprints'
KEEP={'id','d'}

def varint(data,pos=0):
    value=0;shift=0
    while pos<len(data):
        b=data[pos];pos+=1;value|=(b&127)<<shift
        if b<128:return value,pos
        shift+=7
        if shift>70:raise ValueError('Malformed varint')
    raise ValueError('Truncated varint')

def vint(value):
    out=bytearray()
    while value>127:out.append((value&127)|128);value>>=7
    out.append(value);return bytes(out)

def fields(data):
    pos=0
    while pos<len(data):
        start=pos;key,pos=varint(data,pos);wire=key&7
        if wire==0:value,pos=varint(data,pos)
        elif wire in (1,5):
            n=8 if wire==1 else 4;value=data[pos:pos+n];pos+=n
        elif wire==2:
            n,pos=varint(data,pos);value=data[pos:pos+n];pos+=n
        else:raise ValueError(f'Unsupported wire {wire}')
        if pos>len(data):raise ValueError('Truncated field')
        yield key>>3,wire,value,data[start:pos]

def packed(data):
    pos=0;values=[]
    while pos<len(data):v,pos=varint(data,pos);values.append(v)
    return values

def message(field,data):return vint((field<<3)|2)+vint(len(data))+data

def layer(data):
    parts=list(fields(data))
    keys=[v.decode() for n,w,v,_ in parts if n==3]
    values=[v for n,w,v,_ in parts if n==4]
    kept=[i for i,k in enumerate(keys) if k in KEEP]
    keymap={old:new for new,old in enumerate(kept)}
    valuemap={};new_values=[];features=[]
    for n,w,feature,_ in parts:
        if n!=2:continue
        result=[]
        for field,wire,value,raw in fields(feature):
            if field!=2:result.append(raw);continue
            tags=packed(value);new=[]
            if len(tags)%2:raise ValueError('Odd tags')
            for k,v in zip(tags[::2],tags[1::2]):
                if k not in keymap:continue
                if v not in valuemap:valuemap[v]=len(new_values);new_values.append(values[v])
                new.extend((keymap[k],valuemap[v]))
            if new:result.append(message(2,b''.join(map(vint,new))))
        features.append(message(2,b''.join(result)))
    metadata=[raw for n,w,v,raw in parts if n not in (2,3,4)]
    return b''.join(metadata+features+[message(3,keys[i].encode()) for i in kept]+[message(4,v) for v in new_values])

def strip_tile(data):
    return b''.join(message(n,layer(v)) if n==3 else raw for n,w,v,raw in fields(data))

def signature(data):
    """Independent extraction for before/after ID, geometry and kept-tag checks."""
    result=[]
    for n,w,l,_ in fields(data):
        if n!=3:continue
        f=list(fields(l));keys=[v.decode() for n,w,v,_ in f if n==3];values=[v for n,w,v,_ in f if n==4]
        features=[]
        for n,w,v,_ in f:
            if n!=2:continue
            props={};body=[]
            for k,t,value,raw in fields(v):
                if k==2:
                    tags=packed(value)
                    props.update({keys[a]:values[b] for a,b in zip(tags[::2],tags[1::2]) if keys[a] in KEEP})
                else:body.append(raw)
            features.append((tuple(body),props))
        result.append((tuple(raw for n,w,v,raw in f if n not in (2,3,4)),features))
    return result

def sync(source=SOURCE,dest=DEST):
    if dest.exists() and any(dest.iterdir()):raise ValueError('Use a new or empty destination')
    meta=json.loads((source/'summary.json').read_text())['tiles']
    dest.mkdir(parents=True,exist_ok=True);receipts={};count=0
    for p in sorted((source/'tiles').rglob('*.pbf')):
        old=p.read_bytes();new=strip_tile(old)
        assert signature(old)==signature(new),str(p)
        for n,w,l,_ in fields(new):
            if n==3:assert all(v.decode() in KEEP for k,t,v,_ in fields(l) if k==3)
        target=dest/p.relative_to(source);target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(new)
        receipts[str(p.relative_to(source))]={'source_sha256':hashlib.sha256(old).hexdigest(),'sha256':hashlib.sha256(new).hexdigest()}
        count+=1
    if not count:raise ValueError('No source tiles')
    summary=dict(**meta,source_layer='buildings',properties=sorted(KEEP),tile_count=count,
                 purpose='Footprint outlines and roof-area lookup for rooftop solar',geometry_identical=True)
    (dest/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
    (dest/'provenance.json').write_text(json.dumps(dict(source=str(source.relative_to(ROOT.parent)) if source.is_relative_to(ROOT.parent) else source.name,verification='Every feature ID, geometry command and id/d property equals the source',files=receipts),indent=2)+'\n')
    print(f'Extracted and verified {count} geometry-only tiles to {dest}',flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--source',type=Path,default=SOURCE);p.add_argument('--dest',type=Path,default=DEST);a=p.parse_args();sync(a.source,a.dest)
