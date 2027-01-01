"""Exercise the built starter at a project subpath in Chromium."""
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_month_end(page, root):
    # Model a non-leap February, a clean January and an empty incomplete month.
    original = b'<marineData><timeStamp>202702290000</timeStamp></marineData>\r\n'
    archive = root / 'example-tool/data/month-end'
    digest = sha256(original).hexdigest()
    relative = '2027-02/' + digest + '.xml.txt'
    (archive / relative).parent.mkdir(exist_ok=True, parents=True)
    (archive / relative).write_bytes(original)
    name = '20270228T235135.005Z_MSC_MarineWeather_m0000011_en.xml'
    item = dict(areaId='m0000011', area='Lurcher', language='en', domain='atlantic',
                path=relative, savedAt='2027-03-01T00:20:01Z', sha256=digest,
                source='https://dd.weather.gc.ca/20270228/WXO-DD/marine_weather/atlantic/23/' + name,
                issues=[dict(section='regularForecast', rawUtc='202702290000',
                             local='202702282000', zone='AST', utcOffset='-4',
                             resolvedUtc='2027-03-01T00:00:00Z')])
    duplicate = dict(item, source=item['source'].replace('235135.005', '235119.636'))
    reports = [
        dict(month='2027-02', lastDay='2027-02-28', checkedAt='2027-03-01T08:00:00Z',
             status='checking', checked=5, pending=1, files=[item,duplicate]),
        dict(month='2027-01', lastDay='2027-01-31', checkedAt='2027-02-02T00:00:00Z',
             status='complete', checked=42, pending=0, files=[]),
        dict(month='2026-12', lastDay='2026-12-31', checkedAt='2027-01-02T00:00:00Z',
             status='partial', checked=0, pending=42, files=[]),
    ]
    (archive / 'index.json').write_text(json.dumps(dict(months=reports)))
    page.set_viewport_size({'width': 320, 'height': 844})
    page.click('.modes a[href="#month-end"]')
    page.locator('#month-files article > div a[download]').wait_for(timeout=4000)
    assert not page.is_visible('#observations') and not page.is_visible('#waves')
    assert page.locator('.modes a[aria-current="page"]').get_attribute('href') == '#month-end'
    assert page.locator('#month-files article').count()==1
    assert '2 identical copies' in page.inner_text('#month-files')
    assert '2027-02-28 23:51:35 UTC' in page.inner_text('#month-files')
    assert '2027-02-29 00:00' in page.inner_text('#month-files')
    assert '2027-03-01 00:00' in page.inner_text('#month-files')
    page.click('#month-files summary')
    assert digest in page.inner_text('#month-files')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    with page.expect_download() as saved:
        page.click('#month-files article > div a[download]')
    assert saved.value.suggested_filename == name and saved.value.path().read_bytes() == original
    with page.expect_download() as copy:
        page.click('#month-files details a[download]')
    assert copy.value.suggested_filename == duplicate['source'].split('/')[-1]
    assert copy.value.path().read_bytes() == original
    page.select_option('#month-language','fr')
    assert 'No files match' in page.inner_text('#month-files')
    page.select_option('#month-date','2027-01')
    assert 'Check complete' in page.inner_text('#month-report')
    assert 'No invalid UTC dates' in page.inner_text('#month-files')
    page.select_option('#month-date','2026-12')
    assert 'Partial coverage' in page.inner_text('#month-report')
    assert 'No invalid UTC dates' not in page.inner_text('#month-files')
    page.reload()
    page.locator('#month-date').wait_for(timeout=4000)
    assert page.input_value('#month-date')=='2026-12'
    page.select_option('#month-date','2027-02')
    page.locator('#month-files article > div a[download]').wait_for(timeout=4000)
    page.click('.modes a[href="#observations"]')
    page.locator('#station').wait_for(timeout=4000)


def check_saved_november(page, home):
    for width in (320, 1100):
        page.set_viewport_size({'width':width,'height':900})
        page.goto(home+'#month-end?month=2026-11')
        page.locator('#month-files article > div a[download]').first.wait_for(timeout=4000)
        assert page.input_value('#month-date')=='2026-11'
        assert 'Historical sample' in page.inner_text('#month-report')
        assert '3 distinct XMLs' in page.inner_text('#month-report')
        assert page.locator('#month-files article').count()==3
        assert page.inner_text('#month-files').count('Gale warning')==3
        assert page.inner_text('#month-files').count('2026-11-31 00:00')==6
        assert page.inner_text('#month-files').count('2026-12-01 00:00')==6
        assert page.locator('#month-files a[download]').count()==5
        assert not page.locator('#month-files a[href^="http"]').count()
        page.locator('#month-files summary').first.click()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.click('#month-end a[href="#month-end?month=2026-12"]')
        page.wait_for_function("document.getElementById('month-date').value==='2026-12'")


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / "example-tool")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=temporary))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=__import__("os").getenv("CHROME_BIN"))
                page = browser.new_page(viewport={"width": 1280, "height": 1000})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                home=f"http://127.0.0.1:{server.server_port}/example-tool/"
                for width in (320,1100):
                    page.set_viewport_size({"width":width,"height":910})
                    page.goto(home+'?sea=4400150.202612082305.202612171405#seas')
                    page.wait_for_selector('#sea-answer:not(:empty)')
                    assert '3.6 m' in page.inner_text('#sea-answer')
                    assert page.inner_text('#sea-wind-a')==page.inner_text('#sea-wind-b')
                    assert page.locator('#seas svg').count()==2
                    page.locator('#sea-earlier').press('Enter')
                    assert '72.4 km/h' in page.inner_text('#sea-wind-b')
                    assert '46.4 km/h' in page.inner_text('#sea-wind-a')
                    page.reload()
                    page.wait_for_selector('#sea-answer:not(:empty)')
                    assert page.input_value('#sea-offset')=='-6'
                    page.locator('#sea-offset').press('End')
                    assert '3.6 m' in page.inner_text('#sea-answer')
                    page.click('#sea-third')
                    assert '5.6 m' in page.inner_text('#sea-answer')
                    page.click('#sea-west')
                    assert '1.1 m' in page.inner_text('#sea-answer')
                    page.click('#sea-proof summary')
                    assert page.locator('#sea-records a[href*="/swob/"]').count()==2
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                    page.select_option('#sea-site','4400258')
                    page.select_option('#sea-filter','direction')
                    assert page.locator('#sea-pair option').count()==5
                    page.select_option('#sea-filter','clock')
                    assert page.locator('#sea-pair option').count()==52
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                page.set_viewport_size({"width":1280,"height":1000})
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/")
                page.get_by_role("heading", name="Halibut Bank", exact=True).wait_for()
                assert page.locator("#metrics .metric-card").count() == 4
                last_capture = page.input_value("#capture")
                if not page.is_disabled("#earlier"):
                    page.click("#earlier")
                    assert page.input_value("#capture") != last_capture
                    page.click("#latest")
                    assert page.input_value("#capture") == last_capture
                page.click("#swap")
                assert page.input_value("#station") == "4400258"
                assert page.input_value("#compare") == "4600146"
                page.click("#swap")
                page.locator("#station").select_option("4400258")
                assert page.locator("#station-name").inner_text() == "Halifax Harbour"
                page.locator("#metric").select_option("waterC")
                assert page.locator("#chart svg").count() == 1
                assert "forecast" in page.locator("#forecast-text").inner_text().lower() or page.locator("#forecast-text h3").count() == 1
                page.locator("#highest").click()
                assert "Halifax Harbour" in page.inner_text("#readings")
                assert page.locator("#readings a").first.get_attribute("href").startswith("https://dd.weather.gc.ca/")
                page.locator("#instant").press("Home")
                assert page.is_disabled("#prev-reading")
                with page.expect_download() as download:
                    page.locator("#save").click()
                assert download.value.suggested_filename == "buoybench-receipt.json"
                page.locator("#station").select_option("4600146")
                page.screenshot(path=str(screenshots / "desktop.png"), full_page=True)
                page.set_viewport_size({"width": 390, "height": 844})
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                page.click('a[href="#waves"]')
                page.locator('#wave-index').wait_for(timeout=4000)
                page.select_option('#wave-buoy','4400258')
                page.select_option('#wave-lead','12')
                page.click('#wave-worst')
                assert 'Buoy' in page.inner_text('#wave-read')
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.screenshot(path=str(screenshots / "wave.png"), full_page=True)
                page.reload()
                page.locator('#wave-index').wait_for(timeout=4000)
                assert page.locator('#wave-buoy').input_value() == '4400258'
                page.click('a[href="#observations"]')
                page.locator('#station').wait_for(timeout=4000)
                # An imported capture can include both a recovered UTC month
                # rollover and another file skipped for an unresolvable date.
                receipt = json.loads((ROOT / 'dist/data/ledger.json').read_text())
                receipt['captures'][-1]['dateIssues'] = [
                    {'action':'skipped', 'stationId':'4400150'},
                    {'action':'skipped', 'areaId':'m0000046'},
                ]
                edition = next(f for f in reversed(receipt['forecasts']) if f['areaId']=='m0000046')
                edition['issueTimeEvidence'] = [dict(section='regularForecast',
                    rawUtc='202612320000',resolvedUtc='2027-01-01T00:00:00Z')]
                test_file = Path(temporary) / 'test-receipt.json'
                test_file.write_text(json.dumps(receipt))
                page.set_input_files('#import',str(test_file))
                page.wait_for_function("document.getElementById('status').textContent.includes('Imported receipt')")
                page.select_option('#station','4400150')
                page.select_option('#forecast',edition['id'])
                assert 'invalid UTC date (202612320000)' in page.inner_text('#forecast-text')
                assert 'skipped a forecast' in page.inner_text('#status')
                assert 'omitted buoy readings' in page.inner_text('#status')
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                page.select_option('#station','4600146')
                assert 'skipped a forecast' not in page.inner_text('#status')
                # Isolate the published index from the synthetic replay's HTTP cache.
                saved_page = browser.new_page()
                saved_page.on("pageerror", lambda error: errors.append(str(error)))
                check_saved_november(saved_page, home)
                saved_page.close()
                check_month_end(page, Path(temporary))
                assert not errors, errors
                browser.close()
            print("Browser checks passed: buoy comparison, metric selection, receipt download and mobile layout")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
