import sys
from playwright.sync_api import sync_playwright
w,h,tag=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":w,"height":h}); pg.set_default_timeout(90000); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto("http://localhost:3100"); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_timeout(3000)
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(3000)
    pg.locator("button:has-text('Yeni ev')").first.click(); pg.wait_for_timeout(600)
    pg.locator(".nhgo").click(); pg.wait_for_timeout(1500)
    pg.locator(".phcard").nth(0).click(); pg.wait_for_timeout(2500)
    cb=pg.locator("label.wchk", has_text="Eşyaları da yerleştir").locator("input")
    for i in range(pg.locator(".wzsteps button").count()):
        if cb.count() and cb.first.is_visible(): break
        pg.locator(".wzsteps button").nth(i).click(); pg.wait_for_timeout(500)
    if cb.count() and not cb.first.is_checked(): cb.first.check(); pg.wait_for_timeout(2500)
    pg.locator(".wiz button", has_text="3D").first.click(); pg.wait_for_timeout(2500)
    btn=pg.locator("button", has_text="Eşyaları görüntüle").first
    btn.scroll_into_view_if_needed(); btn.click(); pg.wait_for_timeout(1500)
    print("odalar", pg.locator(".shophead").count(), "satir", pg.locator(".shopline").count())
    print(pg.locator(".shoptot").inner_text())
    ov=pg.evaluate("document.documentElement.scrollWidth>innerWidth")
    print("yatay tasma", ov)
    pg.screenshot(path=f"/tmp/shots/s_{tag}_0.png", timeout=120000)
    pg.locator(".shophead").nth(0).scroll_into_view_if_needed(); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector(\".shopcard\").scrollTop=0")
    pg.screenshot(path=f"/tmp/shots/s_{tag}_1.png", timeout=120000)
    print("hatalar", errs)
