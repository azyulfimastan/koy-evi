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
    c=pg.locator(".phcard").nth(120); c.scroll_into_view_if_needed(); c.click(); pg.wait_for_timeout(3000)
    pg.locator(".wiz button", has_text="3D").first.click(); pg.wait_for_timeout(6000)
    pg.locator(".wzv3bar button, .v3bar button", has_text="Üst").first.click(); pg.wait_for_timeout(4000)
    for _ in range(5): pg.mouse.move(300,450); pg.mouse.wheel(0,300); pg.wait_for_timeout(120)
    pg.wait_for_timeout(3500); pg.screenshot(path=f"/tmp/shots/p_{tag}_0.png", timeout=120000)
    pg.locator(".hmove .hmbtn").click(); pg.wait_for_timeout(400)
    for _ in range(8): pg.locator(".hmove button[aria-label='Sağa']").click(); pg.wait_for_timeout(150)
    for _ in range(6): pg.locator(".hmove button[aria-label='Sağa döndür']").click(); pg.wait_for_timeout(120)
    pg.wait_for_timeout(5000); pg.screenshot(path=f"/tmp/shots/p_{tag}_1.png", timeout=120000)
    print("hatalar", errs)
