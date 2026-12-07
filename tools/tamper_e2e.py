#!/usr/bin/env python3
"""Open each rehashed tampered archive through the REAL page file inputs and
record that the running app rejects it (and never merges the forged state)."""
import json
import pathlib
from playwright.sync_api import sync_playwright

TAMP = pathlib.Path('/workspace/artifacts/tamper')
SHOT = pathlib.Path('/workspace/artifacts/screenshots')
UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0_0 like Mac OS X) '
      'AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1')

CASES = [
    ('tamper-seat-rename.json', '#seat-open', '#seat-source-info', '座位读回被拒'),
    ('tamper-seat-name-field.json', '#seat-open', '#seat-source-info', '座位读回被拒'),
    ('tamper-seat-reading.json', '#seat-open', '#seat-source-info', '座位读回被拒'),
    ('tamper-covered-fill.json', '#seat-open', '#seat-source-info', '座位读回被拒'),
    ('tamper-ticket-prefix.json', '#ticket-open', '#ticket-status', '读回被拒'),
    ('tamper-ticket-jump.json', '#ticket-open', '#ticket-status', '读回被拒'),
]

results = []
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True,
                             has_touch=True, user_agent=UA)
    for fname, input_sel, status_sel, expect_prefix in CASES:
        page = ctx.new_page()
        page.goto('http://127.0.0.1:8000/', wait_until='networkidle')
        page.wait_for_selector('.seat-card')
        page.set_input_files(input_sel, str(TAMP / fname))
        try:
            page.wait_for_function(
                f"document.querySelector('{status_sel}') && document.querySelector('{status_sel}').textContent.includes('被拒')",
                timeout=8000)
            rejected = True
        except Exception:
            rejected = False
        text = page.locator(status_sel).inner_text()
        page.locator(status_sel).scroll_into_view_if_needed()
        shot = SHOT / f'tamper-{fname.replace(".json",".png")}'
        page.locator(status_sel).screenshot(path=str(shot))
        # For seat attacks, confirm no seat card shows forged data on this fresh page.
        forged_visible = page.eval_on_selector_all(
            '.seat-card [data-role="b1-ruler"], .seat-card [data-role="b2-ruler"]',
            'els => els.map(e => e.textContent.trim()).filter(t => t === "0.9900")')
        results.append({'file': fname, 'input': input_sel, 'rejected': rejected,
                        'statusText': text, 'forgedReadingVisible': bool(forged_visible),
                        'screenshot': str(shot)})
        print(('REJECTED ' if rejected else 'NOT-REJECTED ') + fname + ' :: ' + text[:160])
        page.close()
    browser.close()

(TAMP / 'ui-tamper-results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2))
ok = all(r['rejected'] and not r['forgedReadingVisible'] for r in results)
print('UI TAMPER ALL REJECTED:', ok)
raise SystemExit(0 if ok else 1)
