"""Reproduce the ECCC issue-time bug independently of live directory retention."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from test_refresh import FORECAST, obs
from refresh import parse_forecast, refresh, ROOT, SourceDateError

AREA = {'id': 'm0000046', 'name': 'Southwestern Shore', 'domain': 'atlantic'}


def rollover(raw='202612320000', wall='202612312000', offset='-4'):
    local = (f'<dateTime name="Issued" zone="AST" UTCOffset="{offset}">'
             f'<timeStamp>{wall}</timeStamp></dateTime>')
    return FORECAST.replace(b'202601010000', raw.encode()).replace(
        b'</dateTime>', b'</dateTime>' + local.encode())


class SourceDates(unittest.TestCase):
    def test_local_issue_must_corroborate_rollover(self):
        # 20261231T235129.630Z_MSC_MarineWeather_m0000046_en.xml
        record = parse_forecast(rollover(), AREA, 'source', '2027-01-01T02:00:00Z')
        self.assertEqual(record['issuedAt'], '2027-01-01T00:00:00Z')
        self.assertEqual(record['issueTimeEvidence'], [dict(
            section='regularForecast', rawUtc='202612320000', local='202612312000',
            zone='AST', utcOffset='-4', resolvedUtc=record['issuedAt'])])
        pacific = rollover('202612320430', '202612312130', '-7').replace(b'AST', b'PCT')
        result = parse_forecast(pacific, AREA, 'pacific', '2027-01-01T07:41:52Z')
        self.assertEqual(result['issuedAt'], '2027-01-01T04:30:00Z')
        # A valid republication with the same content remains one edition.
        clean = parse_forecast(rollover('202701010000'), AREA, 'later', 'later')
        self.assertEqual(clean['id'], record['id'])
        self.assertNotIn('issueTimeEvidence', clean)
        for day, last, expected in [('20261131', '20261130', '2026-12-01'),
                                    ('20240230', '20240229', '2024-03-01'),
                                    ('20260229', '20260228', '2026-03-01')]:
            with self.subTest(day=day):
                xml = rollover(day + '0000', last + '2000')
                self.assertEqual(parse_forecast(xml, AREA, 's', 'c')['issuedAt'], expected + 'T00:00:00Z')

    def test_never_guess_an_uncorroborated_issue_time(self):
        for data in [rollover(offset=''), rollover(offset='0'), rollover(wall='202612311900'),
                     rollover(wall='202612322000'), rollover(raw='202612330000'),
                     rollover(raw='202612320001'), rollover(raw='20261232000'),
                     rollover(raw='202612312560'), rollover(raw=''), rollover(raw='n/a'),
                     rollover().replace(b'zone="AST"', b'zone="UTC"')]:
            with self.subTest(xml=data), self.assertRaises(SourceDateError):
                parse_forecast(data, AREA, '20261231T235129.xml', '2027-01-01T00:00:00Z')

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.output = Path(tmp.name) / 'ledger.json'
        self.config = self.output.with_name('config.json')
        c = json.loads((ROOT / 'web/config.json').read_text())
        c.update(lookbackDays=1, stations=c['stations'][:1], forecasts=[c['forecasts'][0], AREA])
        self.config.write_text(json.dumps(c))

    def collect(self, forecast, samples):
        def source(url):
            if url.endswith('swob.xml'):
                return samples[url.split('/')[-1]]
            return forecast if AREA['id'] in url else FORECAST

        def listing(url, pattern):
            if 'moored-buoys' in url:
                return list(samples)
            if url.endswith('23/'):
                return ['x_m0000028_en.xml', 'x_m0000046_en.xml']
            return ['23/']

        with patch('refresh.listing', side_effect=listing), patch('refresh.fetch', side_effect=source):
            refresh(self.config, self.output)
        return json.loads(self.output.read_text())

    def test_partial_capture_preserves_previous_data_and_recovers(self):
        good = {'a-swob.xml': obs()}
        first = self.collect(FORECAST, good)
        second = self.collect(rollover(wall='bad'), {**good,
            'b-swob.xml': obs().replace(b'2026-01-01', b'2026-11-31'),
            'c-swob.xml': obs('21')})
        self.assertEqual(first['forecasts'], second['forecasts'])
        self.assertEqual(len(second['observations']), 2)
        capture = second['captures'][-1]
        self.assertEqual(capture['stationResults'][0]['status'], 'partial')
        self.assertEqual([i['field'] for i in capture['dateIssues']], ['date_tm', 'regularForecast.Issued'])
        status = self.output.with_name('status.json')
        self.assertEqual(json.loads(status.read_text())['dateIssues'], capture['dateIssues'])
        third = self.collect(rollover(), good)
        self.assertEqual(third['captures'][-1]['dateIssues'][0]['action'], 'local-offset')
        self.assertEqual(len(third['forecasts']), 3)
        last = self.collect(FORECAST, good)
        self.assertNotIn('dateIssues', json.loads(status.read_text()))
        self.assertEqual(last['captures'][1], capture)

    def test_whole_station_loss_and_unrelated_errors_still_fail_closed(self):
        self.collect(FORECAST, {'a-swob.xml': obs()})
        original = self.output.read_bytes()
        for sample, forecast, error in [
            (obs().replace(b'2026-01-01', b'2026-12-32'), FORECAST, 'No station'),
            (obs(unit='m/s'), FORECAST, 'units'),
            (obs(), b'<unexpected/>', 'Wrong forecast')]:
            with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                self.collect(forecast, {'b-swob.xml': sample})
            self.assertEqual(self.output.read_bytes(), original)
