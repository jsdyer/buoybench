"""Inspect every listed edition in the UTC month-end window. Retain original bytes."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from html.parser import HTMLParser
from http.client import HTTPException
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

from refresh import BASE, month_end_time

# The bilingual sample from the December 2026 inquiry, including both Atlantic
# areas in the regular ledger. Multiple buoys can use the same forecast area.
AREAS = {
    'atlantic': {f'm{x:07d}' for x in (11, 13, 15, 17, 18, 21, 30, 34, 35, 46,
                                      53, 60, 81, 82, 90, 92, 93, 122, 142, 154)},
    'pacific': {'m0000028'},
}
PRODUCT = re.compile(r'[0-9]{8}T[0-9]{6}(?:\.[0-9]{1,6})?Z_MSC_MarineWeather_(m[0-9]{7})_(en|fr)\.xml')
SECTIONS = ('regularForecast', 'waveForecast', 'extendedForecast', 'warnings/location/event')
HOUR = timedelta(hours=1)
DAY = timedelta(days=1)


def iso(when):
    return when.astimezone(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def window_day(now):
    """Archive the previous month on UTC days 1–7, even after a delayed run."""
    today = now.astimezone(timezone.utc).date()
    if today.day <= 7:
        return today.replace(day=1) - DAY
    if (today + DAY).day == 1 and now.astimezone(timezone.utc).hour >= 21:
        return today
    return None


def inspect_xml(raw: bytes, last_day: date):
    """Detection is independent of whether the anomalous time can be resolved."""
    if b'<!DOCTYPE' in raw.upper():
        raise ValueError('Unexpected XML document type')
    root = ET.fromstring(raw)
    if root.tag != 'marineData' or not root.findtext('area'):
        raise ValueError('Expected an ECCC marine area')
    issues = []
    stamps = 0
    malformed = False
    for tag in SECTIONS:
        for section in root.findall(tag):
            for utc in section.findall('dateTime'):
                name = utc.get('name')
                if utc.get('zone') != 'UTC' or name not in ('Issued', 'Émis'):
                    continue
                raw_utc = (utc.findtext('timeStamp') or '').strip()
                if not re.fullmatch('[0-9]{12}', raw_utc):
                    malformed = True
                    continue
                stamps += 1
                if raw_utc[:6] != last_day.strftime('%Y%m') or int(raw_utc[6:8]) <= last_day.day:
                    continue
                local = [e for e in section.findall('dateTime')
                         if e.get('name') == name and e.get('zone') not in (None, 'UTC')]
                evidence = month_end_time(section, raw_utc, name)
                if not evidence:
                    e = local[0] if len(local) == 1 else ET.Element('dateTime')
                    evidence = dict(rawUtc=raw_utc, local=e.findtext('timeStamp'),
                                    zone=e.get('zone'), utcOffset=e.get('UTCOffset'), resolvedUtc=None)
                if tag == 'warnings/location/event':
                    issues.append(dict(section='warning', event=section.get('name'), **evidence))
                else:
                    issues.append(dict(section=tag, **evidence))
    if not stamps or (malformed and not issues):
        raise ValueError('Missing or malformed UTC issue fields')
    return root.findtext('area'), issues


class Links(HTMLParser):
    def __init__(self, data):
        super().__init__()
        self.names = set()
        self.feed(data.decode('utf-8'))
        self.close()
        if not self.names:
            raise ValueError('Empty listing')

    def handle_starttag(self, tag, attrs):
        if tag == 'a' and dict(attrs).get('href'):
            self.names.add(dict(attrs)['href'])


def download(url):
    """A short, bounded retry here. Later cycles fill any remaining gaps."""
    if not url.startswith(BASE):
        raise ValueError('Unexpected archive host')
    for attempt in range(2):
        try:
            req = Request(url, headers={'User-Agent': 'CoolCode-BuoyBench/1.0 (+https://github.com/jsdyer/buoybench)'})
            with urlopen(req, timeout=12) as response:
                data = response.read(4_000_001)
                if len(data) > 4_000_000:
                    raise ValueError('Oversized source')
                return data
        except OSError as exc:
            if attempt or isinstance(exc, HTTPError) and exc.code < 500:
                raise
            time.sleep(1)


def write_json(path, value):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temp.replace(path)


def store_original(dest, last_day, url, raw, saved_at, *, saved_domain=None):
    """No XML reserialization, newline conversion, or invented issue dates."""
    area, issues = inspect_xml(raw, last_day)
    if not issues:
        return None
    # Earlier saved files have filenames but no verified download URLs.
    if saved_domain is not None:
        match = PRODUCT.fullmatch(url)
        if not match or match[1] not in AREAS.get(saved_domain, set()):
            raise ValueError('Unexpected saved marine product')
        domain, area_id, language = saved_domain, *match.groups()
    else:
        area_id, language = PRODUCT.fullmatch(url.rsplit('/', 1)[1]).groups()
        domain = url.split('/')[-3]
    digest = sha256(raw).hexdigest()
    relative = f'{last_day:%Y-%m}/{digest}.xml.txt'
    path = dest / relative
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise RuntimeError(f'Archive integrity check failed for {relative}')
    entry = dict(areaId=area_id, area=area, language=language, domain=domain,
                 source=url, sha256=digest, path=relative, savedAt=saved_at, issues=issues)
    if saved_domain is not None:
        entry['origin'] = 'saved-file'
    return entry


def scan(dest: Path, now: datetime, fetch=download, areas=AREAS, *, samples=None, budget=360):
    """Re-list both days on subsequent passes. Cache successful, named editions."""
    now = now.astimezone(timezone.utc)
    last = window_day(now)
    if not last:
        return
    month = last.strftime('%Y-%m')
    boundary = datetime.combine(last + DAY, datetime.min.time(), timezone.utc)
    index = dest / 'index.json'
    history = json.loads(index.read_text(encoding='utf-8'))['months'] if index.exists() else []
    months = {entry['month']: entry for entry in history}
    prior = months.get(month, {})
    if prior.get('status') in ('complete', 'sample'):
        return
    directory = dest / month
    directory.mkdir(parents=True, exist_ok=True)
    audit = directory / 'audit.json'
    state = json.loads(audit.read_text(encoding='utf-8')) if audit.exists() else {}
    files = {f['source']: f for f in prior.get('files', [])}
    checked = set(state.get('checkedSources', [])) | files.keys()
    products = set(state.get('pendingSources', []))
    failed = set()
    stop = time.monotonic() + budget
    blocked = False

    def get(url):
        nonlocal blocked
        if blocked or time.monotonic() >= stop:
            return None
        try:
            return fetch(url)
        except (OSError, HTTPException, ValueError) as exc:
            if isinstance(exc, HTTPError) and exc.code in (401, 403, 429):
                blocked = True
            print(f'Pending {url}: {exc}')
            return None

    def listing(url, pattern):
        data = get(url)
        if data is not None:
            try:
                names = {s for s in Links(data).names if pattern.fullmatch(s)}
                if names:
                    return names
            except ValueError:
                pass
        failed.add(url)
        return set()

    # Only include samples from the same dated folders as the audit. A
    # routine forecast from day 2 or later cannot fill a gap at the boundary.
    samples = samples or {}
    for domain, ids in areas.items():
        for offset in range(-3, 12):
            slot = boundary + offset * HOUR
            if slot > now:
                continue
            prefix = f'{BASE}{slot:%Y%m%d}/WXO-DD/marine_weather/{domain}/{slot:%H}/'
            for url in samples:
                match = PRODUCT.fullmatch(url[len(prefix):]) if url.startswith(prefix) else None
                if match and match.group(1) in ids:
                    products.add(url)

    # Use the actual directory for the URL. An issue generated at 00:56
    # can be filed in 01/, and the filename need not match the issue time.
    for domain, ids in areas.items():
        for day in (last, last + DAY):
            if day > now.date():
                continue
            base = f'{BASE}{day:%Y%m%d}/WXO-DD/marine_weather/{domain}/'
            for hour in sorted(listing(base, re.compile(r'(?:[01][0-9]|2[0-3])/'))):
                slot = datetime.combine(day, datetime.min.time(), timezone.utc) + int(hour[:2]) * HOUR
                if not boundary - 3*HOUR <= slot < boundary + 12*HOUR or slot > now:
                    continue
                for filename in listing(base + hour, PRODUCT):
                    if PRODUCT.fullmatch(filename).group(1) in ids:
                        products.add(base + hour + filename)

    unseen = sorted(products - checked)

    def read(url):
        return samples[url] if url in samples else get(url)

    with ThreadPoolExecutor(max_workers=4) as pool:
        for url, raw in zip(unseen, pool.map(read, unseen)):
            if raw is None:
                continue
            try:
                record = store_original(dest, last, url, raw, iso(now))
            except (ValueError, ET.ParseError, LookupError) as exc:
                print(f'Pending XML {url}: {exc}')
                continue
            checked.add(url)
            if record:
                files[url] = record

    # A service outage or an incomplete listing must not look like a clean month.
    pairs = {(area, lang) for ids in areas.values() for area in ids for lang in ('en', 'fr')}
    for url in checked:
        pairs.discard(PRODUCT.fullmatch(url.rsplit('/', 1)[-1]).groups())
    outstanding = products - checked
    missing = len(outstanding) + len(failed) + len(pairs)
    status = 'checking' if now < boundary + DAY else ('partial' if missing else 'complete')
    report = dict(month=month, lastDay=last.isoformat(), checkedAt=iso(now), status=status,
                  checked=len(checked), pending=missing,
                  files=sorted(files.values(), key=lambda r: (r['areaId'], r['language'], r['source'])))
    months[month] = report
    write_json(audit, dict(checkedSources=sorted(checked), pendingSources=sorted(outstanding),
                           failedDirectories=sorted(failed), missingAreaLanguages=sorted(pairs)))
    write_json(index, {'months': [months[key] for key in sorted(months, reverse=True)]})
    print(f"Month end {month}: {len(checked)} files checked, {len(files)} affected, {missing} pending ({status})")
    if status == 'partial':
        print('::warning::Month-end XML coverage incomplete. See the dated audit for gaps.')
    return report
