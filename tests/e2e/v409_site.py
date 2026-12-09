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
    pg.locator(".wzsteps button", has_text="Çit, garaj").click(); pg.wait_for_timeout(1000)
    print("map", pg.locator(".sitemap").count())
    pg.locator("button", has_text="2 araç · duvarsız").click(); pg.wait_for_timeout(800)
    pg.locator("h4:has-text('Garaj çatısı') + .wzchips button", has_text="Kırma").click(); pg.wait_for_timeout(500)
    pg.locator("h4:has-text('Garaj rengi') + .wzchips button", has_text="Toprak").click(); pg.wait_for_timeout(500)
    pg.locator("h3:has-text('Hobi yeri') + .wzchips button", has_text="Var").click(); pg.wait_for_timeout(500)
    pg.locator("h4:has-text('Hobi yeri çatısı') + .wzchips button", has_text="Tek eğimli").click(); pg.wait_for_timeout(500)
    pg.locator("button", has_text="Yeşil panel çit").click(); pg.wait_for_timeout(500)
    pg.wait_for_timeout(8000); pg.screenshot(path=f"/tmp/shots/s_{tag}_1.png", timeout=120000)
    # sürükle: garaj dikdörtgeni
    bx=pg.locator(".sitemap g").first.bounding_box(); print("garaj kutu", bx)
    if bx:
        pg.mouse.move(bx["x"]+bx["width"]/2, bx["y"]+bx["height"]/2); pg.mouse.down(); pg.mouse.move(bx["x"]+bx["width"]/2+60, bx["y"]+bx["height"]/2-40, steps=5); pg.mouse.up(); pg.wait_for_timeout(6000)
        bx2=pg.locator(".sitemap g").first.bounding_box(); print("tasindi", round(bx2["x"]-bx["x"]), round(bx2["y"]-bx["y"]))
    pg.screenshot(path=f"/tmp/shots/s_{tag}_2.png", timeout=120000)
    pg.locator(".v3bar button", has_text="Üst").first.click(); pg.wait_for_timeout(5000); pg.screenshot(path=f"/tmp/shots/s_{tag}_3top.png", timeout=120000)
    for _ in range(8): pg.mouse.move(350,500); pg.mouse.wheel(0,400); pg.wait_for_timeout(150)
    pg.wait_for_timeout(4000); pg.screenshot(path=f"/tmp/shots/s_{tag}_3far.png", timeout=120000)
    pg.locator(".sitemap").scroll_into_view_if_needed(); pg.wait_for_timeout(800); pg.screenshot(path=f"/tmp/shots/s_{tag}_4map.png", timeout=120000)
    print("hatalar", errs)
