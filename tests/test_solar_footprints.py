"""Geometry and solar join fields survive removal of the energy attributes."""
import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location('footprints',Path(__file__).resolve().parents[1]/'scripts/sync-solar-footprints.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class FootprintTest(unittest.TestCase):
    def test_reindexes_keys_and_values_without_modifying_geometry_or_feature_id(self):
        keys=['e','id','h','d','u']
        values=[m.message(1,x.encode()) for x in ['123.4','phl-42','18','CTR','office']]
        geometry=bytes([9,2,4,26,4,0,0,4,3,0,15])
        feature=m.vint(8)+m.vint(42)+m.message(2,b''.join(m.vint(x) for x in [0,0,1,1,2,2,3,3,4,4]))+m.vint(24)+m.vint(3)+m.message(4,geometry)
        layer=m.message(1,b'buildings')+m.message(2,feature)+b''.join(m.message(3,k.encode()) for k in keys)+b''.join(m.message(4,v) for v in values)+m.vint(40)+m.vint(4096)+m.vint(120)+m.vint(2)
        old=m.message(3,layer);new=m.strip_tile(old)
        self.assertEqual(m.signature(old),m.signature(new))
        l=list(m.fields(new))[0][2];fs=list(m.fields(l))
        self.assertEqual([v.decode() for k,w,v,_ in fs if k==3],['id','d'])
        self.assertEqual(len([1 for k,w,v,_ in fs if k==4]),2)
        self.assertNotIn(b'office',new)
        self.assertEqual(m.strip_tile(new),new)
    def test_invalid_protobuf_is_rejected(self):
        for data in [b'\x80',b'\x1a\x10x']:
            with self.assertRaises(ValueError):m.strip_tile(data)

if __name__=='__main__':unittest.main()
