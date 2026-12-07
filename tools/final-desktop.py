from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(headless=True)
    pg=b.new_page(viewport={'width':1440,'height':1000})
    errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('console:'+m.text) if m.type=='error' and 'favicon' not in m.text else None)
    pg.goto('http://127.0.0.1:8000/?v=final', wait_until='networkidle')
    pg.wait_for_selector('.plan-card')
    # default plan visible
    assert pg.locator('.plan-card').count()==4
    pg.locator('#ticket-title').scroll_into_view_if_needed()
    pg.wait_for_timeout(300)
    pg.screenshot(path='/workspace/artifacts/screenshots/final-desktop-tickets.png')
    pg.locator('#seat-title').scroll_into_view_if_needed()
    pg.wait_for_timeout(300)
    pg.screenshot(path='/workspace/artifacts/screenshots/final-desktop-seats.png')
    # load the genuine short sealed piece and run all seats beat1 to see populated desktop cards
    pg.set_input_files('#seat-source','/workspace/artifacts/archives/ticket-short-sealed.json')
    pg.wait_for_function("document.querySelector('#seat-source-info').textContent.includes('2.6267')")
    for sid in ('free','weight','covered'):
        pg.click(f'.seat-card[data-seat="{sid}"] [data-seat-action="beat"]')
    pg.locator('#seat-title').scroll_into_view_if_needed()
    pg.wait_for_timeout(300)
    pg.screenshot(path='/workspace/artifacts/screenshots/final-desktop-seats-beat1.png')
    print('pageerrors/console errors:', errs)
    print('free r1:', pg.locator('.seat-card[data-seat=free] [data-role=b1-ruler]').inner_text())
    print('weight r1:', pg.locator('.seat-card[data-seat=weight] [data-role=b1-ruler]').inner_text())
    print('covered r1:', pg.locator('.seat-card[data-seat=covered] [data-role=b1-ruler]').inner_text())
    b.close()
