from pathlib import Path
import unittest,sys,json
from datetime import datetime
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import waves
class TestWaves(unittest.TestCase):
    def test_keep_historical_only_pair_passing_measurements(self):
        pair={'valid':'2026-12-10T06:00:00Z','prediction':1}
        runs=[{'stations':{'a':{'leads':{'6':pair}}}}]
        o={'observedAt':'2026-12-10T06:11:00Z','stationId':'a','qa':{'waveM':'100'},'measurements':{'waveM':0},'source':'record'}
        self.assertEqual(waves.match(runs,[o]),0)
        o['observedAt']='2026-12-10T06:05:00Z'
        self.assertEqual(waves.match(runs,[o]),1)
        self.assertEqual(waves.match(runs,[]),1)
        o['qa']['waveM']='200'
        self.assertEqual(waves.match(runs,[o]),0)
    def test_data(self):
        archive=json.loads((Path(__file__).resolve().parents[1]/'web/data/waves.json').read_text())
        self.assertGreater(archive['matched'],0)
        for run in archive['runs']:
            for s in run['stations'].values():
                for k,pair in s['leads'].items():
                    d=datetime.fromisoformat(pair['valid'])
                    self.assertEqual((d-datetime.fromisoformat(run['run'])).total_seconds(),int(k)*3600)
                    if 'measured' in pair:self.assertLessEqual(abs((d-datetime.fromisoformat(pair['observed'])).total_seconds()),600)
