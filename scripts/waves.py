"""Keep dated ECMWF WAM runs and extract matching ECCC measurements."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ENDPOINT = 'https://single-runs-api.open-meteo.com/v1/forecast'
LEADS = (6,12,24)

def iso(d):
    return d.isoformat(timespec='seconds').replace('+00:00','Z')

def request_url(run, points):
    return ENDPOINT+'?'+urlencode(dict(
        latitude=','.join(str(p[0]) for p in points.values()),
        longitude=','.join(str(p[1]) for p in points.values()),
        models='ecmwf_wam', hourly='wave_height', run=run.strftime('%Y-%m-%dT%H:00'),
        cell_selection='sea', forecast_days=2))

def parse(run, points, raw, accessed):
    rows = raw if isinstance(raw,list) else [raw]
    if len(rows)!=len(points): raise ValueError('Missing grid')
    forecasts = {}
    for (sid,(lat,lon)),row in zip(points.items(),rows):
        if row['hourly_units']['wave_height']!='m' or row['utc_offset_seconds']!=0:
            raise ValueError('Unexpected marine units')
        if abs(row['latitude']-lat)>.25 or abs(row['longitude']-lon)>.4:
            raise ValueError('Grid too far from buoy')
        hours = row['hourly']
        if hours['time'][0]!=run.strftime('%Y-%m-%dT%H:00'):
            raise ValueError('Unexpected initial time')
        pairs = {}
        for lead in LEADS:
            target = run + timedelta(hours=lead)
            if hours['time'][lead]!=target.strftime('%Y-%m-%dT%H:00'):
                raise ValueError('Unexpected forecast hour')
            m = hours['wave_height'][lead]
            if type(m) in (float,int) and 0 <= m <= 50:
                pairs[str(lead)] = {'valid':iso(target),'prediction':m}
        if pairs:
            forecasts[sid] = {'buoy':[lat,lon],'grid':[row['latitude'],row['longitude']],'leads':pairs}
    if not forecasts: raise ValueError('No wave predictions')
    return {'run':iso(run),'downloaded':accessed,'url':request_url(run,points),'stations':forecasts}

def match(runs, observations):
    readings = {}
    for o in observations:
        when = datetime.fromisoformat(o['observedAt'])
        hour = (when+timedelta(minutes=30)).replace(minute=0,second=0,microsecond=0)
        delta = abs((hour-when).total_seconds())
        if delta>600: continue
        key = (o['stationId'],iso(hour))
        old = readings.get(key)
        if old is None or delta<old[0] or (delta==old[0] and old[1]['capturedAt']<o['capturedAt']):
            readings[key] = (delta,o)
    count=0
    for run in runs:
        for sid,station in run['stations'].items():
            for pair in station['leads'].values():
                if (sid,pair['valid']) in readings:
                    o = readings[sid,pair['valid']][1]
                    m = o['measurements'].get('waveM')
                    if m is not None and m>=0 and o['qa'].get('waveM')=='100':
                        pair.update(measured=m,observed=o['observedAt'],source=o['source'])
                    else:
                        for field in ['measured','observed','source']: pair.pop(field,None)
                count += 'measured' in pair
    return count

def update(path, ledger, config, backfill_days=3, cache=None):
    now = datetime.now(timezone.utc)
    previous = json.loads(path.read_text()) if path.exists() else {'runs':[]}
    runs = {r['run']:r for r in previous['runs']}
    obs = ledger['observations']
    latest = {o['stationId']:(o['latitude'],o['longitude']) for o in obs}
    points = {s['id']:latest[s['id']] for s in config['stations'] if s['id'] in latest}
    if not points: return
    start = now.replace(hour=0,minute=0,second=0,microsecond=0)
    for step in range(1,-backfill_days*2,-1):
        run = start + timedelta(hours=12*step)
        if run>now-timedelta(hours=7) or iso(run) in runs: continue
        url = request_url(run,points)
        try:
            if cache:
                accessed,original,raw=json.loads((cache/run.strftime('p%Y%m%d%H')).read_text())
                if original!=url: raise ValueError('Cache request mismatch')
            else:
                with urlopen(url,timeout=25) as r:
                    raw=json.loads(r.read(1000000))
                accessed=iso(datetime.now(timezone.utc))
            runs[iso(run)] = parse(run,points,raw,accessed)
        except (OSError, ValueError, TypeError, KeyError, IndexError) as err:
            print('Wave run unavailable',iso(run),err)
            if getattr(err,'code',None) in (403,429): break
    if not runs: return
    ordered = sorted(runs.values(), key=lambda r:r['run'])
    matched = match(ordered,obs)
    data = {'model':'ECMWF WAM','stations':{s['id']:s['name'] for s in ledger['stations']},
            'matched':matched,'runs':ordered}
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,separators=(',',':'))+'\n')
    tmp.replace(path)
    print(len(ordered),'wave runs,',matched,'matched predictions')

if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser()
    p.add_argument('--days',type=int,default=3)
    p.add_argument('--cache',type=Path)
    args=p.parse_args()
    web=Path(__file__).resolve().parents[1]/'web'
    update(web/'data/waves.json', json.loads((web/'data/ledger.json').read_text()),
           json.loads((web/'config.json').read_text()),args.days,args.cache)
