from pathlib import Path
from hashlib import sha256
import json
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from refresh import parse_observation


class FixedEdition(unittest.TestCase):
    def test_held_swob_files(self):
        folder=ROOT/'web/data'
        data=json.loads((folder/'seas.json').read_text())
        self.assertEqual(len(data['archived']),35)
        records={r[-2]:r for r in data['rows']}
        self.assertEqual(len(records),2296)
        for revision,digest in data['archived'].items():
            site,stamp,wind,direction,wave,_,url=records[revision]
            raw=(folder/'swob'/(revision+'.xml')).read_bytes()
            self.assertEqual(sha256(raw).hexdigest(),digest)
            o=parse_observation(raw,{'id':site},url,data['captured'])
            self.assertEqual(o['id'],revision)
            self.assertEqual(o['observedAt'][:16].replace('-','').replace(':','').replace('T',''),stamp)
            for key,value in zip(data['fields'],[wind,direction,wave]):
                self.assertEqual(o['fields'][key],data['fields'][key])
                self.assertEqual(o['qa'][key],'100')
                self.assertEqual(o['measurements'][key],value)
