import sys
from playwright.sync_api import sync_playwright
w,h,tag=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":w,"height":h}); pg.set_default_timeout(90000); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    pg.goto("http://localhost:3100"); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_timeout(3000)
    pg.evaluate("localStorage.clear()")
    # depo askıda: proje uçları 503 versin
    def bad(route):
        route.fulfill(status=503, content_type="application/json", body='{"error":"depo-askida"}')
    pg.route("**/api/projects**", bad); pg.route("**/api/trash**", bad)
    pg.reload(); pg.wait_for_timeout(3000)
    pg.locator("button:has-text('Yeni ev')").first.click(); pg.wait_for_timeout(600)
    pg.locator(".nhgo").click(); pg.wait_for_timeout(1500)
    pg.locator(".phcard").nth(1).click(); pg.wait_for_timeout(2500)
    pg.locator(".wzsteps button", has_text="Çit, garaj").click(); pg.wait_for_timeout(800)
    pg.locator("button", has_text="Evi oluştur").first.click(); pg.wait_for_timeout(6000)
    print("editor acildi:", pg.locator(".topbar, header, .editor").count()>0, "| hata metni:", pg.locator("text=Ev oluşturulamadı").count())
    pg.screenshot(path=f"/tmp/shots/l_{tag}_0.png", timeout=120000)
    pg.reload(); pg.wait_for_timeout(4000)
    print("listede ev:", pg.locator(".card, .proj, [class*=proj]").count())
    pg.screenshot(path=f"/tmp/shots/l_{tag}_1.png", timeout=120000)
    print("hatalar", errs)
