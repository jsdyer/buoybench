"""Build the December comparison from a reviewed ledger and five sets of SWOB files."""
import argparse
from datetime import datetime, timedelta
from hashlib import sha256
import json
from pathlib import Path
import re

from refresh import parse_observation

ROOT = Path(__file__).resolve().parents[1]
EDITION = 'f5211fe2e09b2b69c1e068949efe2a3317ffbd38'
TIMES = {
    '4400150': ['202612082305', '202612171405', '202612242205'],
    '4600146': ['202612100405', '202612110405'],
}
FIELDS = {'windKmh':'avg_wnd_spd_pst10mts', 'windDirection':'avg_wnd_dir_pst10mts',
          'waveM':'avg_sig_wave_hgt_pst20mts'}
SOURCE = re.compile(r'https://dd\.weather\.gc\.ca/(\d{8})/WXO-DD/observations/swob-ml/marine/moored-buoys/\1/\d+/.+\.xml')


def snapshot(ledger, originals):
    if ledger['capturedAt']!='2026-12-25T00:52:01Z':
        raise ValueError('Use the original December edition')
    stations = {s['id']:s['name'] for s in ledger['stations']}
    featured = {(s, datetime.strptime(t, '%Y%m%d%H%M') - timedelta(hours=n))
                for s, times in TIMES.items() for t in times for n in range(7)}
    selected = {}
    for o in sorted(ledger['observations'], key=lambda r:r['capturedAt']):
        if o['observedAt'].startswith('2026-12-') and o['observedAt'][:10] <= '2026-12-24':
            stamp = datetime.strptime(o['observedAt'],'%Y-%m-%dT%H:%M:00.000Z')
            selected[o['stationId'],stamp] = o
    rows, xml = [], {}
    for (station,stamp),r in sorted(selected.items()):
        if not SOURCE.fullmatch(r['source']) or any(r['fields'][k]!=field for k,field in FIELDS.items()):
            raise ValueError('Review the source fields')
        if (station,stamp) in featured:
            raw = (originals/(r['id']+'.xml')).read_bytes()
            if parse_observation(raw,{'id':station},r['source'],r['capturedAt'])!=r:
                raise ValueError('ECCC record differs from the receipt')
            xml[r['id']] = sha256(raw).hexdigest()
        values = [r['measurements'][k] if r['qa'].get(k)=='100' else None for k in FIELDS]
        rows.append([station,stamp.strftime('%Y%m%d%H%M'),*values,r['id'],r['source']])
    if len(xml)!=len(featured):
        raise ValueError('Missing featured observation')
    return dict(commit=EDITION, captured=ledger['capturedAt'], stations=stations, fields=FIELDS,
                columns=['station','utc',*FIELDS,'revision','source'], archived=xml, rows=rows)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger',type=Path)
    args=parser.parse_args()
    data=ROOT/'web/data'
    out=snapshot(json.loads(args.ledger.read_text()),data/'swob')
    (data/'seas.json').write_text(json.dumps(out, separators=(',',':'))+'\n')
    print('Kept',len(out['rows']),'station times and',len(out['archived']),'verified files')
