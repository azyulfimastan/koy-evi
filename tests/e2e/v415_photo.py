import sys
from playwright.sync_api import sync_playwright
w,h,tag=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":w,"height":h}); pg.set_default_timeout(90000); errs=[]; reqs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
    # test ortamı internete çıkamaz: ürün fotoğrafı isteğine sahte (şeffaf zeminli) görsel ver
    def img(route):
        reqs.append(route.request.url[:90]); route.fulfill(status=200, content_type="image/png", body=open("/tmp/fake.png","rb").read())
    pg.route("**/_next/image**", img)
    pg.goto("http://localhost:3100"); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_timeout(3000)
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(3000)
    pg.locator("button:has-text('Yeni ev')").first.click(); pg.wait_for_timeout(600)
    pg.locator(".nhgo").click(); pg.wait_for_timeout(1500)
    pg.locator(".phcard").nth(1).click(); pg.wait_for_timeout(2500)
    cb=pg.locator("label.wchk", has_text="Eşyaları da yerleştir").locator("input")
    for i in range(pg.locator(".wzsteps button").count()):
        if cb.count() and cb.first.is_visible(): break
        pg.locator(".wzsteps button").nth(i).click(); pg.wait_for_timeout(500)
    if cb.count() and not cb.first.is_checked(): cb.first.check(); pg.wait_for_timeout(2500)
    pg.locator(".wiz button", has_text="3D").first.click(); pg.wait_for_timeout(3000)
    pg.locator(".wzv3bar button, .v3bar button", has_text="Üst").first.click(); pg.wait_for_timeout(4000)
    pg.locator("button", has_text="Çatı dahil").first.click(); pg.wait_for_timeout(1500)
    pg.locator("button", has_text="Zemin kat").first.click(); pg.wait_for_timeout(2500)
    pg.locator(".wzv3bar button, .v3bar button", has_text="Üst").first.click(); pg.wait_for_timeout(2500)
    for _ in range(3): pg.mouse.move(360,520); pg.mouse.wheel(0,-300); pg.wait_for_timeout(200)
    pg.wait_for_timeout(5000)
    print("foto istekleri:", len(reqs), set(reqs))
    pg.screenshot(path=f"/tmp/shots/f_{tag}_0.png", timeout=120000)
    print("hatalar", errs)
