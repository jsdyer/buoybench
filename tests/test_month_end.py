"""Offline month-end replays, independent of Datamart's retention window."""
import hashlib
import json
from datetime import date, datetime, timezone
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from month_end import inspect_xml, scan, store_original


def forecast(utc='202702290000', local='202702282000', *, french=False,
             section='regularForecast'):
    name, zone = ('Émis', 'HNA') if french else ('Issued', 'AST')

    def stamp(zone, offset, value):
        return (f'<dateTime name="{name}" zone="{zone}" UTCOffset="{offset}">'
                f'<day>{value[6:8]}</day><timeStamp>{value}</timeStamp></dateTime>')

    stamps = stamp('UTC', 0, utc) + (stamp(zone, -4, local) if local else '')
    return (f'<?xml version="1.0" encoding="UTF-8"?>\r\n<marineData>\r\n'
            f'<area>Southwestern Shore</area><{section}>{stamps}</{section}>\r\n'
            '</marineData>\r\n').encode()


def listing(*links):
    return ''.join(f'<a href="{link}">{link}</a>\n' for link in ('../', '?C=N', *links)).encode()


class MonthEnd(unittest.TestCase):
    def test_calendar_boundaries(self):
        for end, invalid in [('2026-11-30', '20261131'), ('2026-12-31', '20261232'),
                             ('2027-02-28', '20270229'), ('2028-02-29', '20280230')]:
            with self.subTest(end=end):
                last = date.fromisoformat(end)
                wall = last.strftime('%Y%m%d')
                _, issues = inspect_xml(forecast(invalid + '0000', wall + '2000'), last)
                self.assertEqual(issues[0]['rawUtc'], invalid + '0000')
                self.assertEqual(inspect_xml(forecast(wall + '0000'), last)[1], [])
        self.assertEqual(inspect_xml(forecast(), date(2027, 3, 31))[1], [])

    def test_preserve_unsupported_issue_without_guessing(self):
        for section, local in [('waveForecast', None), ('extendedForecast', '202702281900')]:
            with self.subTest(section=section):
                _, issues = inspect_xml(forecast(local=local, section=section, french=True),
                                        date(2027, 2, 28))
                self.assertEqual(issues[0]['section'], section)
                self.assertIsNone(issues[0]['resolvedUtc'])

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dest = Path(tmp.name) / 'archive'
        self.requests = []
        self.pages = {}

    def fetch(self, url):
        self.requests.append(url)
        if url not in self.pages:
            raise OSError('unavailable')
        return self.pages[url]

    def collect(self, month, day, hour=12):
        now = datetime(2027, month, day, hour, tzinfo=timezone.utc)
        scan(self.dest, now, self.fetch, {'atlantic': {'m0000046'}})

    def result(self):
        return json.loads((self.dest / 'index.json').read_text())['months'][0]

    def test_no_network_outside_scan_window(self):
        self.collect(2, 27, 23)
        self.collect(2, 28, 20)
        self.collect(3, 8, 0)
        self.assertEqual(self.requests, [])

    def test_warning_only_overflow_is_detected_and_preserved(self):
        good = forecast('202703010000')
        event = forecast(french=True, section='event').split(b'<event>')[1].split(b'</event>')[0]
        warnings = (b'<warnings><location><event name="Vent">' + event +
                    b'</event></location></warnings>')
        raw = good.replace(b'</marineData>', warnings + b'</marineData>')
        last = date(2027, 2, 28)
        name = '20270228T235135.597Z_MSC_MarineWeather_m0000046_fr.xml'
        saved = store_original(self.dest, last, name, raw, '2027-03-01T05:00:00Z',
                               saved_domain='atlantic')
        self.assertEqual((self.dest / saved['path']).read_bytes(), raw)
        self.assertEqual(saved['origin'], 'saved-file')
        self.assertEqual(len(saved['issues']), 1)
        issue = saved['issues'][0]
        self.assertEqual((issue['section'], issue['event'], issue['resolvedUtc']),
                         ('warning', 'Vent', '2027-03-01T00:00:00Z'))
        for source, domain in [('../' + name, 'atlantic'), (name, 'pacific')]:
            with self.assertRaisesRegex(ValueError, 'Unexpected saved'):
                store_original(self.dest, last, source, raw, saved['savedAt'], saved_domain=domain)

    def test_live_samples_are_scoped_to_the_window(self):
        prefix = 'https://dd.weather.gc.ca/{}/WXO-DD/marine_weather/atlantic/23/'
        name = '{}T235129.630Z_MSC_MarineWeather_m0000046_{}.xml'
        feb = prefix.format('20270228') + name.format('20270228', 'en')
        late = prefix.format('20270302') + name.format('20270302', 'fr')
        # Both listings failed, but a live sample from the window is still useful.
        scan(self.dest, datetime(2027, 3, 3, tzinfo=timezone.utc), self.fetch,
             {'atlantic': {'m0000046'}}, samples={feb: forecast(), late: forecast(french=True)})
        self.assertEqual(self.result()['checked'], 1)
        self.assertEqual(self.result()['files'][0]['source'], feb)
        self.assertEqual(self.result()['status'], 'partial')
        self.assertNotIn(feb, self.requests)
        self.assertNotIn(late, self.requests)
        audit = json.loads((self.dest / '2027-02/audit.json').read_text())
        self.assertEqual(audit['missingAreaLanguages'], [['m0000046', 'fr']])
        self.assertEqual(len(audit['failedDirectories']), 2)

    def test_clean_month_needs_both_languages(self):
        apr = 'https://dd.weather.gc.ca/20270430/WXO-DD/marine_weather/atlantic/'
        may = apr.replace('20270430', '20270501')
        en = '20270430T235129.630Z_MSC_MarineWeather_m0000046_en.xml'
        fr = en.replace('_en.', '_fr.')
        self.pages = {apr: listing('23/'), may: listing('12/'), apr + '23/': listing(en),
                      apr + '23/' + en: forecast('202705010000', '202704302000')}
        self.collect(5, 2)
        self.assertEqual(self.result()['status'], 'partial')
        self.pages[apr + '23/'] = listing(en, fr)
        self.pages[apr + '23/' + fr] = forecast('202705010000', '202704302000', french=True)
        self.collect(5, 3)
        self.assertEqual(self.result()['status'], 'complete')
        self.assertEqual(self.result()['files'], [])
        self.assertEqual(list(self.dest.rglob('*.xml.txt')), [])

    def test_february_revisions_retry_and_original_bytes(self):
        feb = 'https://dd.weather.gc.ca/20270228/WXO-DD/marine_weather/atlantic/'
        mar = feb.replace('20270228', '20270301')
        first = '20270228T235129.630Z_MSC_MarineWeather_m0000046_en.xml'
        revision = first.replace('235129.630', '235553.1000')
        corrected = first.replace('235129.630', '235949.123')
        late = '20270301T005649.830Z_MSC_MarineWeather_m0000046_fr.xml'
        self.pages = {
            feb: listing('20/', '23/'),
            feb + '23/': listing(first, revision, corrected, first.replace('0046', '0015')),
            feb + '23/' + first: forecast(),
            feb + '23/' + revision: forecast(local=None),
            feb + '23/' + corrected: forecast('202703010000'),
            mar: listing('01/', '12/'),
            mar + '01/': listing(late),
        }
        self.collect(2, 28, 23)
        self.assertEqual(self.result()['status'], 'checking')
        self.collect(3, 2)
        self.assertEqual(self.result()['status'], 'partial')
        self.assertGreater(self.result()['pending'], 0)
        self.assertEqual(len(self.result()['files']), 2)

        self.pages[mar + '01/' + late] = forecast(french=True)
        self.collect(3, 7)
        self.collect(3, 7, 18)
        result = self.result()
        self.assertEqual((result['month'], result['lastDay']), ('2027-02', '2027-02-28'))
        self.assertEqual((result['checked'], result['pending'], result['status']), (4, 0, 'complete'))
        self.assertCountEqual([item['source'] for item in result['files']],
                              [feb + '23/' + first, feb + '23/' + revision, mar + '01/' + late])
        self.assertEqual(self.requests.count(feb + '23/' + first), 1)
        self.assertFalse(set(self.requests) - self.pages.keys())
        for item in result['files']:
            raw = self.pages[item['source']]
            digest = hashlib.sha256(raw).hexdigest()
            self.assertEqual(item['sha256'], digest)
            self.assertEqual(item['path'], f'2027-02/{digest}.xml.txt')
            self.assertEqual((self.dest / item['path']).read_bytes(), raw)
        french = next(item for item in result['files'] if item['language'] == 'fr')
        self.assertEqual(french['issues'][0]['resolvedUtc'], '2027-03-01T00:00:00Z')


class PublishedArchive(unittest.TestCase):
    def test_november_sample_originals_and_repeat_refresh(self):
        root = Path(__file__).resolve().parents[1] / 'web/data/month-end'
        index = (root / 'index.json').read_bytes()
        sample = next(m for m in json.loads(index)['months'] if m['month'] == '2026-11')
        self.assertEqual((sample['status'], sample['checked'], len(sample['files'])), ('sample', 5, 5))
        originals = {
            '235313.597': 'd52ad829fb37633be3ee0fb3fdce995716359b486a0c8e4d4e5c3e38a2f31b54',
            '235623.640': 'e4018dbd2d3405fce54a40b810a45bb51ebf3ac1dbb336e69b9fb72b8e0faafe',
            '235630.911': 'e4018dbd2d3405fce54a40b810a45bb51ebf3ac1dbb336e69b9fb72b8e0faafe',
            '235633.643': '55c24e1d7d7c57e8044d752889b296a246945af8c10d97e9318625b8f38e3c52',
            '235640.916': '55c24e1d7d7c57e8044d752889b296a246945af8c10d97e9318625b8f38e3c52',
        }
        self.assertEqual(originals, {f['source'][9:19]:f['sha256'] for f in sample['files']})
        for entry in sample['files']:
            self.assertEqual(entry['origin'], 'saved-file')
            self.assertEqual([i['section'] for i in entry['issues']], ['regularForecast', 'warning'])
            self.assertEqual(entry['issues'][1]['event'], 'Gale warning')
            for issue in entry['issues']:
                self.assertEqual((issue['rawUtc'], issue['local'], issue['resolvedUtc']),
                                 ('202611310000', '202611302000', '2026-12-01T00:00:00Z'))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'index.json'
            path.write_bytes(index)
            scan(path.parent, datetime(2026,12,2,tzinfo=timezone.utc), self.fail)
            self.assertEqual(path.read_bytes(), index)
            def unavailable(url):
                raise OSError('offline')
            scan(path.parent, datetime(2027,3,2,tzinfo=timezone.utc), unavailable)
            self.assertEqual(json.loads(path.read_bytes())['months'][1:], json.loads(index)['months'])

    def test_every_saved_file_matches_its_receipt(self):
        root = Path(__file__).resolve().parents[1] / 'web/data/month-end'
        months = json.loads((root / 'index.json').read_text(encoding='utf-8'))['months']
        self.assertEqual(len({m['month'] for m in months}), len(months))
        for month in months:
            last = date.fromisoformat(month['lastDay'])
            folder = month['month']
            self.assertEqual(folder, last.strftime('%Y-%m'))
            audit = json.loads((root / folder / 'audit.json').read_text(encoding='utf-8'))
            checked = set(audit['checkedSources'])
            self.assertEqual(len(checked), month['checked'])
            self.assertFalse(checked.intersection(audit['pendingSources']))
            self.assertEqual(month['pending'], sum(len(audit[k]) for k in
                             ('pendingSources', 'failedDirectories', 'missingAreaLanguages')))
            if month['status'] == 'complete':
                self.assertEqual(month['pending'], 0)
            self.assertEqual(len(month['files']), len({f['source'] for f in month['files']}))
            for file in month['files']:
                self.assertIn(file['source'], checked)
                raw = (root / file['path']).read_bytes()
                digest = hashlib.sha256(raw).hexdigest()
                self.assertEqual(file['path'], f'{folder}/{digest}.xml.txt')
                self.assertEqual(file['sha256'], digest)
                area, issues = inspect_xml(raw, last)
                self.assertTrue(issues)
                self.assertEqual((area, issues), (file['area'], file['issues']))


if __name__ == '__main__':
    unittest.main()
