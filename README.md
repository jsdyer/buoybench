# Buoy Bench

Compare real ECCC buoy observations in the Pacific and Atlantic, retain marine forecast editions, and review observations made after an edition was saved. The public browser app runs from static files at https://coolcode.ca/buoybench/ and needs no account or API key.

<!-- coolcode:guide -->
At La Have Bank off Nova Scotia, two reports show 42.5 km/h winds from 282°. Significant wave height was 3.9 m in one report and 7.5 m in the other. Step back six hours, try a third day or check the original buoy reports.
Choose a buoy, comparison buoy and dated capture. Wind is shown in knots, significant wave height in metres, and water temperature in °C; each plotted point is a source observation. Select a retained forecast edition to read what ECCC issued and inspect the later observations. Forecasts describe areas while buoys measure points, so this is a manual comparison rather than an accuracy score. First-run forecasts correctly show that later observations are still awaited. Save a receipt JSON to keep the record outside this tab.
Open Wave accuracy. Pick La Have Bank and choose a forecast lead. Slide through the paired heights or find the largest miss. Compare 6 and 24 hours from initialization. This view uses individual ECMWF WAM model runs, separate from the ECCC area text.
Open Month-end XML to compare November 31 and December 32 in ECCC marine forecasts. Check the original issue time, local offset and UTC conversion, or download the unchanged XML. November is a five-file sample from two Atlantic areas.
<!-- /coolcode:guide -->

## Same wind speed. Same waves?

[Two observations off Nova Scotia](https://coolcode.ca/buoybench/?sea=4400150.202612082305.202612171405#seas) from ECCC’s La Have Bank station 4400150 match at the published precision of the ten-minute wind speed **and** direction. Significant wave height is an average of the highest third of waves over the reporting interval. It can differ from the tallest wave.

| UTC in December 2026 | Mean wind speed | From | Significant wave height | Wind six hours earlier |
| --- | ---: | ---: | ---: | ---: |
| Dec 8 at 23:05 | 42.5 km/h | 282° | 3.9 m | 46.4 km/h |
| Dec 17 at 14:05 | 42.5 km/h | 282° | 7.5 m | 72.4 km/h |
| Dec 24 at 22:05 | 42.5 km/h | 126° | 1.9 m | 40.0 km/h |

Use **6 h earlier** or move the slider. The two clocks step back in parallel from their own matches. Wind duration, distance over water and swell from other places can matter. The records cannot assign a cause. [ECCC discusses wind waves and swell](https://www.canada.ca/en/environment-climate-change/services/science-technology/changing-climate-report-2026/cccr-chapter-7-en.html). The drawing scales the trough-to-crest span equally on both sides. Its spacing and appearance are illustrative.

Try [a third day](https://coolcode.ca/buoybench/?sea=4400150.202612171405.202612242205#seas) or [two B.C. readings exactly 24 hours apart](https://coolcode.ca/buoybench/?sea=4600146.202612100405.202612110405#seas). Choose any of the four buoys, then narrow the matches to the same recorded direction or the same UTC clock time. Each option compares two distinct times at one buoy. The largest absolute height gaps appear first. Each observation can appear in many pairs. The 5,162 pairs are examples, not an independent sample of sea conditions.

### Fixed edition and reproducibility

The comparison is separate from the rolling 90-day ledger and from any imported receipt. Its snapshot stores 2,296 distinct station times from December 1–24, 2026 UTC. It uses the latest revision for each station and time in the [saved December 25 capture](https://github.com/jsdyer/buoybench/blob/f5211fe2e09b2b69c1e068949efe2a3317ffbd38/web/data/ledger.json). The browser accepts only pairs with matching source wind speed and both significant wave heights present. Each displayed field requires qa_summary 100. No interpolation or rounded knot values enter the pairing.

The three fields are avg_wnd_spd_pst10mts (km/h), avg_wnd_dir_pst10mts (degrees) and avg_sig_wave_hgt_pst20mts (m). [ECCC](https://eccc-msc.github.io/open-data/msc-data/obs_station/readme_obs_insitu_swobdatamart_en/) may retire the original XML URLs. Each of the five featured times has its exact XML and the preceding six hourly files saved locally in web/data/swob. The December ledger remains the evidence for other times. ECCC attribution and licence below apply to these files too.

To rebuild this fixed edition with the original ledger, use a clone containing the referenced commit. These steps run locally without changing the rolling archive.

```sh
git show f5211fe2e09b2b69c1e068949efe2a3317ffbd38:web/data/ledger.json > /tmp/buoybench-december-2026.json
python3 scripts/pin_seas.py /tmp/buoybench-december-2026.json
git diff --exit-code -- web/data/seas.json
```

The script reparses all 35 XML files against their ledger rows. For a future edition, retain the current links and source files, review field definitions and revision history, then add a separate edition with its own snapshot identifier and regression checks.

## Use it

- The initial watchlist contains **Halibut Bank**, **Sentry Shoal**, **Halifax Harbour** and **La Have Bank**. Change either buoy selector to compare coastal readings. The times need not match; the latest times are visible.
- **Swap buoys** exchanges the inspected station and its comparison. **Earlier capture**, **Later capture** and **Latest capture** move between retained editions without changing the selected pair or measurement.
- Tap the observation chart or use the slider and arrow keys to read the original measurements at a particular time. **Lowest** and **Highest** find the inspected station’s extreme values within the current capture and window. Ties go to the earliest time. Values are shown together only when the observation timestamps match exactly. Follow each **ECCC XML** link for the corresponding source file, where available.
- Choose a measurement and observation window. Missing measurements stay missing, and chart lines break across missing values or gaps longer than three hours. Mean wind is converted from km/h to knots using 1 knot = 1.852 km/h. A 20-minute significant wave height is not the maximum wave height.
- The forecast panel retains the narrative wording, issue time, first capture time and exact source URL. Where the marine area includes subregions, the configured subregion narrows the displayed regular forecast. Extended forecasts can apply more broadly.
- **Observed after we saved it** only includes observations whose measurement time is later than the forecast's first capture and issue time. The displayed ranges cover all subsequently retained observations, even beyond the narrative period; they are not automatically paired forecast errors. This avoids claiming predictive evidence from a forecast downloaded after conditions occurred.
- **Save receipt JSON** downloads the complete retained ledger. **Import a saved receipt** validates and displays one local ledger, replacing only this tab's view. **Export observations CSV** exports all observations matching the selected buoy, capture and window.
- Source observations may be corrected. Distinct normalized revisions are retained; each dated capture uses the newest revision available at that capture. Counts on the page label revisions explicitly.

## Data, retention and meaning

Data Source: **Environment and Climate Change Canada**. Contains information licenced under the [Data Server End-use Licence of ECCC](https://eccc-msc.github.io/open-data/licence/readme_en/). This project is independent and is not endorsed by ECCC.

Primary sources:

- [Marine SWOB observation documentation](https://eccc-msc.github.io/open-data/msc-data/obs_station/readme_obs_insitu_swobdatamart_en/)
- [SWOB quality-assessment flag guide](https://dd.weather.gc.ca/today/observations/doc/SWOB-ML_Product_User_Guide_v8.17_e.pdf)
- [Marine station catalogue](https://api.weather.gc.ca/collections/swob-marine-stations/items?f=json&limit=10000)
- [Marine forecast XML documentation](https://eccc-msc.github.io/open-data/msc-data/marine-weather/readme_marine-weather-datamart_en/)
- [Forecast area catalogue](https://dd.weather.gc.ca/today/marine_weather/regionList.xml)
- [Current official forecasts and warnings](https://weather.gc.ca/marine/)

The GitHub workflow requests collection every six hours at minute 17. GitHub schedules can be late or disabled after prolonged repository inactivity. The page labels the actual capture time and flags a published collection older than 18 hours.

The collector reads the last two UTC dates by default, at most 24 files per station per day, and selects the most recently published file for each configured forecast area. Datamart dated archives use `/YYYYMMDD/WXO-DD/`; the `/today/` aliases are documentation/discovery links. Requests use a descriptive User-Agent and a maximum of four concurrent observation downloads. Network failures and HTTP 5xx responses retry after 5, 25 and 60 seconds. Access denials and rate limits stop collection immediately. An absent dated directory can have no files yet. A failed required retrieval or parse never replaces the saved ledger or live deployment. A station with no files in the selected date range is explicitly recorded; other stations can still update. Each published forecast edition must have a dated regular forecast.

**When an ECCC date is invalid.** Some marine forecasts give the UTC issue day as the last day of the month plus one. For example, the [Southwestern Shore XML](https://dd.weather.gc.ca/20261231/WXO-DD/marine_weather/atlantic/23/20261231T235129.630Z_MSC_MarineWeather_m0000046_en.xml) gave `202612320000` alongside December 31 at 20:00 AST (UTC−4). Buoy Bench uses January 1 at 00:00 UTC only because the paired local issue time and explicit offset establish that instant. Both the month boundary and clock must agree. The forecast panel labels the conversion and the receipt keeps the evidence in `issueTimeEvidence`. Issue times never come from the filename or download time.

The January 1, 2027 capture includes the Strait of Georgia edition issued at 04:30 UTC (the file gave `202612320430` alongside December 31 at 21:30 with offset −7). It also restores the midnight UTC editions for Southwestern Shore and Halifax Harbour and Approaches. Their first saved times reflect recovery on January 1. Earlier capture views remain unchanged.

Other invalid timestamps cause just that file to be skipped. The selected capture flags affected stations and retains earlier editions on their original dates. The capture in the receipt and the latest `data/status.json` record the source URL, original value and action in `dateIssues`. A complete loss of usable observation files still stops publication, as do unexpected formats, stations, units and failed downloads.

`web/data/ledger.json` contains observations, forecast editions and capture metadata. The default rolling retention is 90 days. Older versions remain in Git history; download JSON for your own longer archive. Identical forecast republications are deduplicated; changed content becomes a new edition even with the same issue time. The ledger capture date marks completion of a successful collection. Each newly retrieved observation and forecast has its own first-retrieval timestamp. A record capture is when the project first knew that record, not when a forecast was issued or a buoy measured it. Existing observations are not fetched repeatedly by source URL; differently named correction files are new candidates. An upstream change made in place at the same URL is not guaranteed to be detected.

Observations are provisional. Values with a provider `qa_summary` other than `100` are excluded from comparison and the quality code is retained. Fields without a supplied summary are not represented as provider-certified. Missing and unavailable fields stay null. Original units are validated before conversion. Buoys can be seasonal, offline or geographically unrepresentative of an entire forecast area. Forecast text is retained for research; this is not a navigation, current-warning or safety service.

## [Month-end XML archive](https://coolcode.ca/buoybench/#month-end)

The regular six-hour refresh also inspects UTC issue dates in regular, wave and extended forecasts and embedded marine warnings. It follows the 21 areas in the [December 2026 check](https://coolcode.ca/buoybench/#month-end?month=2026-12) (20 Atlantic areas and the Strait of Georgia), in English and French.

The [November 2026 sample](https://coolcode.ca/buoybench/#month-end?month=2026-11) predates systematic monitoring. Five saved English ECCC files cover Halifax Harbour and Approaches (three filenames) and Southwestern Shore (two). Every file says `202611310000` twice, once for a gale warning and once for the regular forecast. Both local stamps give 20:00 AST on November 30, which converts to 00:00 UTC on December 1. Two pairs of files are byte-identical. The two distinct Halifax XMLs differ only in the XML creation time fields.

For this sample, the [index](web/data/month-end/index.json) and [audit](web/data/month-end/2026-11/audit.json) identify each source by its original filename. The ZIP contained no original URLs or confirmed retrieval times. Entries marked `origin: saved-file` retain XML creation times and ZIP member times (time zone unknown). Their `savedAt` and `checkedAt` mark import into this archive. The `sample` status keeps the 40 unobserved area/language pairs separate from active checks. These files cannot establish how common the problem was in November.

The first run after midnight UTC looks back at the previous evening. Through day 1 it checks for new editions in the Datamart folders from 21:00 UTC on the final day through 11:59 UTC the following day, including superseded editions still listed. For February 28, 2027 this covers 17:00 AST on February 28 to just before 08:00 AST on March 1. A valid February 29 in a leap year is accepted.

On day 2 the collector rechecks the listings and marks coverage complete if every listed edition in scope was checked, all directories were readable and both languages were represented for each area. Gaps are retried through day 7 UTC and recorded in each month's `audit.json`. These checks describe the files available from ECCC during collection. An edition removed before collection could be missed.

The checked and affected counts refer to source URLs for automated checks and to filenames for the November sample. ECCC sometimes publishes the same bytes under multiple filenames. The archive groups these copies by area, language and SHA-256 digest, with each source and filename still available.

A UTC day beyond the month's last day triggers a byte-for-byte save, even when a local conversion cannot be confirmed. Each automated entry records its source URL, original timestamp, any corroborating local time and offset, and SHA-256 digest. Git retains the files under `web/data/month-end/YYYY-MM/` outside the rolling 90-day ledger. The `.xml.txt` suffix serves them as plain text. **Download XML** restores the original filename without rewriting the contents.

## Expand or customize

Edit **`web/config.json`**. Presets are a watchlist, not an application limit. Add a station using the extended 5–7 digit identifier from the Datamart marine directory. Example additional station:

```json
{"id":"4600206","name":"La Perouse Bank","coast":"Pacific","forecastId":"","forecastLocation":""}
```

Fields:

| Field | Meaning |
| --- | --- |
| `id` | Datamart station directory ID; e.g. `4600146`, which corresponds to Halibut Bank's five-digit WMO ID `46146` |
| `name` | Display name |
| `coast` | Display grouping |
| `forecastId` | Optional reference to an entry in `forecasts`; blank means observation-only |
| `forecastLocation` | Exact subregion name in forecast XML; blank keeps all locations |

Add forecast areas under `forecasts`, with `id`, `domain` and `name` from the official area catalogue. A forecast-area association is your explicit research choice; this app does not automatically claim a buoy is representative of it. Set `defaultStation` and `compareStation` to existing IDs. Tune `retentionDays` (7–365), `lookbackDays` (1–3) and `maxFilesPerStationPerDay` (1–48). Safeguards cap one collection at 50 stations. The UI derives lists and counts from actual retained data; removing a station from the current watchlist does not invalidate earlier captures.

After saving config, push it to main, then run **Buoy Bench · Check and publish** in GitHub Actions with **Refresh source data** checked. A normal source push rebuilds the saved dataset without fetching. Scheduled runs refresh automatically. Locally:

```sh
python3 scripts/refresh.py
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
```

Commit changed `web/data/` files together with configuration when collecting locally. The workflow also commits its successful refresh, then tests/builds/deploys that exact commit. Invalid refreshes fail before data replacement. Changing configuration alone does not create new observations.

## Architecture and privacy

`web/model.mjs` contains transformations; `web/app.mjs` renders text safely. No secrets, external tiles, fonts or browser API requests are needed. The browser reads only published CoolCode files; source links contact the publisher only when clicked. Imports stay in tab memory and no preferences or uploads are saved automatically. The shared CoolCode visit counter handles aggregate usage independently of inputs.

The Python standard-library collector parses official XML, stores normalized source data and provenance, and atomically replaces the ledger only after validation. The static build is offline. Browser CI checks station selection, measurement selection, receipt download, safe rendering and mobile width. Source metadata and template build checks are also tested.

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [pages.yml](.github/workflows/pages.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/buoybench/actions) with the [published freshness data](https://coolcode.ca/buoybench/data/status.json).
<!-- /schedule-reliability -->

## [Wave accuracy](https://coolcode.ca/buoybench/#waves)

The existing six-hour job also calls [Open-Meteo Single Runs](https://open-meteo.com/en/docs/single-runs-api) at the moored buoys in `web/config.json` with readings. The exact requested URLs and retrieval dates are in `web/data/waves.json`. Model `ecmwf_wam` at the selected sea cell, 00 and 12 UTC initializations, `wave_height` in metres at +6, +12 and +24 hours. These are archived forecasts. Initialization precedes public availability. Some captures, including the first backfill from November 2026, postdate verification. We retain individual runs and matched measurements beyond the rolling observation receipt. Missing model runs within the last three days are retried after a seven-hour release allowance. To extend this window manually use `python scripts/waves.py --days 7` against retained observations. No key is needed.

Match station ID and target UTC hour to the nearest ECCC observation within ten minutes. A wave QA of 100 is required. Missing observations stay unscored. The newest revision wins ties at the same timestamp. Average absolute miss is the mean of absolute differences. Signed bias is model minus observed. The month is the forecast target month. No adjustment is made for local bathymetry, distance to grid centre or wave sampling period. The model comparison is independent of imported receipts. Forecast URLs may require continued provider archive availability. ECCC files may expire.

Contains modified ECMWF information via [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source [ECMWF](https://www.ecmwf.int/en/forecasts/datasets/open-data). Data Source: Environment and Climate Change Canada, [MSC Datamart licence](https://eccc-msc.github.io/open-data/licence/readme_en/). This is historical comparison only.
