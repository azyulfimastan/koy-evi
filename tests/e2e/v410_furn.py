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
    pg.locator("label:has-text('Eşyaları da yerleştir') input").check(); pg.wait_for_timeout(2500)
    pg.wait_for_timeout(2500); pg.screenshot(path=f"/tmp/shots/f_{tag}_1.png", timeout=120000)
    pg.locator(".wiz button", has_text="3D").first.click(); pg.wait_for_timeout(10000); pg.screenshot(path=f"/tmp/shots/f_{tag}_3.png", timeout=120000)
    pg.locator("button", has_text="Çatı dahil").first.click(); pg.wait_for_timeout(1500); pg.locator("button", has_text="Zemin kat").first.click(); pg.wait_for_timeout(1500)
    pg.locator(".v3bar button", has_text="Üst").first.click(); pg.wait_for_timeout(5000); pg.screenshot(path=f"/tmp/shots/f_{tag}_4.png", timeout=120000)
    for _ in range(6): pg.mouse.move(280,520); pg.mouse.wheel(0,-300); pg.wait_for_timeout(200)
    pg.wait_for_timeout(3000); pg.screenshot(path=f"/tmp/shots/f_{tag}_5.png", timeout=120000)
    print("hatalar", errs)
