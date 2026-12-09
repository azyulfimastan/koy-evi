import sys
from playwright.sync_api import sync_playwright
w,h,tag=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":w,"height":h}); pg.set_default_timeout(90000); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto("http://localhost:3100"); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_timeout(3000)
    pg.evaluate("localStorage.clear()")
    pg.locator("button:has-text('Yeni ev')").first.click(); pg.wait_for_timeout(600)
    pg.locator(".nhgo").click(); pg.wait_for_timeout(1500)
    pg.locator(".phcard").nth(0).click(); pg.wait_for_timeout(2500)
    pg.locator(".wz2d").first.click(); pg.wait_for_timeout(3000)
    pg.locator(".wedsvg").first.scroll_into_view_if_needed(); pg.wait_for_timeout(500)
    pg.screenshot(path=f"/tmp/shots/d_{tag}_1.png", timeout=120000)
    print("dims", pg.locator(".wdim").count(), "hatalar", errs)
