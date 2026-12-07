#!/usr/bin/env python3
"""Genuine end-to-end execution of the Creep Cushion work order via the served
page. Three browser contexts mirror the brief:
 P1 desktop normal homepage  -> first holds + one saved step per ticket
 P2 narrow phone page        -> ticket handoff to the end + seal + seat beat 1 saves
 P3 another narrow phone     -> seat readback + beat 2 + exports + comparison
All downloads are the real files produced by the page and are kept in
/workspace/artifacts/archives; observations are recorded to JSON.
"""
import json
import pathlib
from playwright.sync_api import sync_playwright

ART = pathlib.Path('/workspace/artifacts')
ARCH = ART / 'archives'
SHOT = ART / 'screenshots'
TAMP = ART / 'tamper'
for d in (ART, ARCH, SHOT, TAMP):
    d.mkdir(parents=True, exist_ok=True)

BASE = 'http://127.0.0.1:8000/'
IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0_0 like Mac OS X) '
             'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
obs = {'pages': {}, 'downloads': []}


def save_download(dl, name):
    path = ARCH / name
    dl.save_as(str(path))
    obs['downloads'].append({'suggested': dl.suggested_filename, 'saved': str(path)})
    return path


def row_cells(page, selector):
    return page.eval_on_selector(selector, 'tr => Array.from(tr.cells).map(c => c.textContent.trim())')


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)

    # ================= P1: desktop homepage =================
    ctx1 = browser.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True)
    p1 = ctx1.new_page()
    p1.on('pageerror', lambda e: obs['pages'].setdefault('p1_errors', []).append(str(e)))
    p1.goto(BASE, wait_until='networkidle')
    p1.wait_for_selector('.plan-card')

    # --- first real hold: Amber through the ORIGINAL press controls ---
    p1.select_option('#stock', 'amber')
    p1.click('#mount')
    p1.click('#commands button[data-move="hold"]')
    p1.wait_for_function("document.querySelectorAll('#rows tr').length === 1")
    obs['amber_hold_row'] = row_cells(p1, '#rows tr:first-child')
    with p1.expect_download() as di:
        p1.click('#save')
    amber_rec = save_download(di.value, 'amber-first-hold.press-record.json')
    with p1.expect_download() as di:
        p1.click('#legacy')
    save_download(di.value, 'cushion-old.png')
    p1.locator('#plate').screenshot(path=str(SHOT / 'plate-amber-after-hold.png'))

    # --- first real hold: Slate ---
    p1.select_option('#stock', 'slate')
    p1.click('#mount')
    p1.click('#commands button[data-move="hold"]')
    p1.wait_for_function("document.querySelectorAll('#rows tr').length === 1")
    obs['slate_hold_row'] = row_cells(p1, '#rows tr:first-child')
    with p1.expect_download() as di:
        p1.click('#save')
    slate_rec = save_download(di.value, 'slate-first-hold.press-record.json')
    p1.locator('#plate').screenshot(path=str(SHOT / 'plate-slate-after-hold.png'))

    # --- comparison panel (same core, both real runs) ---
    p1.click('#duel-all')
    p1.wait_for_function("document.querySelectorAll('#duel-rows tr').length === 2")
    obs['duel_status'] = p1.locator('#duel-status').inner_text()
    p1.screenshot(path=str(SHOT / '01-first-hold-duel.png'), full_page=True)

    def run_ticket_page1(page, radio_value, save_name, shot_name):
        page.check(f'input[name="ticket-choice"][value="{radio_value}"]')
        page.wait_for_selector('.plan-card.selected')
        page.click('#ticket-start')
        page.wait_for_selector('#ticket-step:not([disabled])')
        page.click('#ticket-step')  # exactly one appended real step
        page.wait_for_function("document.querySelectorAll('#rows tr').length === 2")
        progress = page.locator('#ticket-progress').inner_text()
        with page.expect_download() as di:
            page.click('#ticket-save')
        path = save_download(di.value, save_name)
        page.screenshot(path=str(SHOT / shot_name), full_page=True)
        return path, progress

    short_p1, obs['short_p1_progress'] = run_ticket_page1(
        p1, 'advance+shim', 'ticket-short-page1.json', '02-short-page1-one-step.png')
    p1.close()

    # Fresh desktop page for the second (low-peak) work order and the tight limits.
    p1b = ctx1.new_page()
    p1b.on('pageerror', lambda e: obs['pages'].setdefault('p1b_errors', []).append(str(e)))
    p1b.goto(BASE, wait_until='networkidle')
    p1b.wait_for_selector('.plan-card')

    # --- tight limits 2 / 18 => no route, lock start and seal ---
    p1b.click('#plan-tight')
    p1b.wait_for_selector('#ticket-lock:not([hidden])')
    obs['tight'] = {
        'cards': p1b.locator('.plan-card').count(),
        'lock_visible': p1b.locator('#ticket-lock').is_visible(),
        'start_disabled': p1b.locator('#ticket-start').is_disabled(),
        'seal_disabled': p1b.locator('#ticket-seal').is_disabled(),
        'status': p1b.locator('#ticket-status').inner_text(),
    }
    p1b.screenshot(path=str(SHOT / '04-tight-2-18-locked.png'), full_page=True)

    # Restore default limits and run the low-peak long ticket's first step.
    p1b.fill('#plan-max-beats', '5')
    p1b.fill('#plan-peak', '21')
    p1b.click('#plan-run')
    p1b.wait_for_selector('.plan-card')
    low_p1, obs['low_p1_progress'] = run_ticket_page1(
        p1b, 'advance+hold+shim', 'ticket-lowpeak-page1.json', '03-lowpeak-page1-one-step.png')
    ctx1.close()

    # ================= P2: narrow phone — ticket handoffs + seat beat 1 =================
    ctx2 = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True,
                                has_touch=True, user_agent=IPHONE_UA, accept_downloads=True)
    p2 = ctx2.new_page()
    p2.on('pageerror', lambda e: obs['pages'].setdefault('p2_errors', []).append(str(e)))
    p2.goto(BASE, wait_until='networkidle')

    # short ticket: open page1 original archive, finish to e=4/u>=2.5, seal, save
    p2.set_input_files('#ticket-open', str(short_p1))
    p2.wait_for_function("document.querySelector('#ticket-status').textContent.includes('原样读回')")
    obs['short_readback_status'] = p2.locator('#ticket-status').inner_text()
    assert 'shim' in p2.locator('#ticket-progress .next').inner_text()
    p2.click('#ticket-step')
    p2.wait_for_selector('#ticket-seal:not([disabled])')
    obs['short_final_rows'] = row_cells(p2, '#rows tr:last-child')
    p2.click('#ticket-seal')
    p2.wait_for_function("document.querySelector('#ticket-status').textContent.includes('签封完成')")
    with p2.expect_download() as di:
        p2.click('#ticket-save')
    short_sealed = save_download(di.value, 'ticket-short-sealed.json')
    p2.screenshot(path=str(SHOT / '05-short-narrow-sealed.png'), full_page=True)

    # low-peak ticket: open its page1, execute hold then shim, seal, save
    p2.set_input_files('#ticket-open', str(low_p1))
    p2.wait_for_function("document.querySelector('#ticket-status').textContent.includes('原样读回')")
    obs['low_readback_status'] = p2.locator('#ticket-status').inner_text()
    assert 'hold' in p2.locator('#ticket-progress .next').inner_text()
    p2.click('#ticket-step')  # relax hold
    p2.wait_for_function("document.querySelector('#ticket-progress .next')?.textContent.includes('shim')")
    p2.click('#ticket-step')  # final shim
    p2.wait_for_selector('#ticket-seal:not([disabled])')
    obs['low_final_rows'] = row_cells(p2, '#rows tr:last-child')
    p2.click('#ticket-seal')
    p2.wait_for_function("document.querySelector('#ticket-status').textContent.includes('签封完成')")
    with p2.expect_download() as di:
        p2.click('#ticket-save')
    low_sealed = save_download(di.value, 'ticket-lowpeak-sealed.json')

    # place the SAME short sealed piece on all three independent seats
    p2.set_input_files('#seat-source', str(short_sealed))
    p2.wait_for_function("document.querySelector('#seat-source-info').textContent.includes('2.6267')")
    obs['seat_source_info'] = p2.locator('#seat-source-info').inner_text()

    seat_beat1 = {}
    for sid in ('free', 'weight', 'covered'):
        card = f'.seat-card[data-seat="{sid}"]'
        p2.click(f'{card} [data-seat-action="beat"]')
        p2.wait_for_function(
            f"document.querySelector('{card} [data-role=b1-ruler]').textContent !== '—'")
        obs.setdefault('seat_beat1_p2', {})[sid] = {
            'instant': p2.locator(f'{card} [data-role="b1-instant"]').inner_text(),
            'u': p2.locator(f'{card} [data-role="b1-u"]').inner_text(),
            'ruler': p2.locator(f'{card} [data-role="b1-ruler"]').inner_text(),
            'status': p2.locator(f'{card} [data-role="seat-status"]').inner_text(),
        }
        with p2.expect_download() as di:
            p2.click(f'{card} [data-seat-action="save1"]')
        seat_beat1[sid] = save_download(di.value, f'seat-{sid}-beat1.json')
    p2.screenshot(path=str(SHOT / '06-three-seats-beat1-saved.png'), full_page=True)
    ctx2.close()

    # ================= P3: another narrow phone — readback + beat 2 =================
    ctx3 = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True,
                               has_touch=True, user_agent=IPHONE_UA, accept_downloads=True)
    p3 = ctx3.new_page()
    p3.on('pageerror', lambda e: obs['pages'].setdefault('p3_errors', []).append(str(e)))
    p3.goto(BASE, wait_until='networkidle')

    for sid in ('free', 'weight', 'covered'):
        card = f'.seat-card[data-seat="{sid}"]'
        p3.set_input_files('#seat-open', str(seat_beat1[sid]))
        p3.wait_for_function(
            "document.querySelector('.seat-card[data-seat=\"" + sid +
            "\"] [data-role=seat-status]').textContent.includes('原样读回')")
        readback_r1 = p3.locator(f'{card} [data-role="b1-ruler"]').inner_text()
        obs.setdefault('seat_readback_p3', {})[sid] = readback_r1
        # really execute the second one-beat
        p3.click(f'{card} [data-seat-action="beat"]')
        p3.wait_for_timeout(150)
        obs.setdefault('seat_beat2_p3', {})[sid] = {
            'instant': p3.locator(f'{card} [data-role="b2-instant"]').inner_text(),
            'u': p3.locator(f'{card} [data-role="b2-u"]').inner_text(),
            'ruler': p3.locator(f'{card} [data-role="b2-ruler"]').inner_text(),
            'status': p3.locator(f'{card} [data-role="seat-status"]').inner_text(),
        }
        # attempt sign under the 1.10 rule
        p3.click(f'{card} [data-seat-action="sign"]')
        obs['seat_beat2_p3'][sid]['after_sign'] = p3.locator(f'{card} [data-role="seat-status"]').inner_text()
        obs['seat_beat2_p3'][sid]['card_class'] = p3.locator(card).get_attribute('class')
        with p3.expect_download() as di:
            p3.click(f'{card} [data-seat-action="save-final"]')
        save_download(di.value, f'seat-{sid}-final.json')
        with p3.expect_download() as di:
            p3.click(f'{card} [data-seat-action="export"]')
        save_download(di.value, f'seat-{sid}-export.json')

    with p3.expect_download() as di:
        p3.click('#seat-export-all')
    save_download(di.value, 'seat-bundle.json')
    with p3.expect_download() as di:
        p3.click('#seat-export-csv')
    save_download(di.value, 'seat-records.csv')

    # comparison: load the low-peak sealed piece on the Free first beat
    p3.set_input_files('#compare-source', str(low_sealed))
    p3.wait_for_function("document.querySelector('#compare-output').textContent.includes('1.1180')")
    obs['comparison_text'] = p3.locator('#compare-output').inner_text()
    p3.screenshot(path=str(SHOT / '07-free-comparison-lowpeak.png'), full_page=True)
    p3.click('#compare-run')
    p3.wait_for_timeout(200)
    p3.screenshot(path=str(SHOT / '08-seats-final-narrow.png'), full_page=True)
    ctx3.close()
    browser.close()

(ART / 'e2e-observations.json').write_text(json.dumps(obs, ensure_ascii=False, indent=2))
print('E2E OK')
print('downloads:', len(obs['downloads']))
for key in ('p1_errors', 'p1b_errors', 'p2_errors', 'p3_errors'):
    if obs['pages'].get(key):
        print('PAGE ERRORS', key, obs['pages'][key])
