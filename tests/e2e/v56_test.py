import sys
from playwright.sync_api import sync_playwright
B="http://localhost:3100"
tag,sel,w,h=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":w,"height":h}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    loc=pg.locator(f".tpl:text-is('{sel}')")
    (loc if loc.count() else pg.locator(f".tpl:has-text('{sel}')")).first.click()
    if pg.locator(".triask button").count(): pg.locator(".triask button").first.click()
    pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(800)
    if pg.locator(".guide button:has-text('✕')").count(): pg.locator(".guide button:has-text('✕')").click()
    pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(600)
    pg.screenshot(path=f"/tmp/shots/f_{tag}_2d.png")
    lb=pg.locator(".landbox").first
    if lb.count():
        lb.scroll_into_view_if_needed(); pg.wait_for_timeout(300); lb.screenshot(path=f"/tmp/shots/f_{tag}_panel.png")
    if len(sys.argv)>5:
        pg.locator(".landbox button:has-text('Taş duvar')").first.click(); pg.wait_for_timeout(300)
        pg.locator(".landbox button:has-text('Çam')").first.click(); pg.wait_for_timeout(300)
        pg.locator(".landbox button:has-text('+ Kaldırım taşı')").first.click(); pg.wait_for_timeout(400)
        pg.screenshot(path=f"/tmp/shots/f_{tag}_2d_tas.png")
    pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('.fsbtn.br').click()"); pg.wait_for_timeout(25000)
    if pg.locator(".todrow").count(): pg.locator(".todrow").first.screenshot(path=f"/tmp/shots/f_{tag}_todrow.png", timeout=120000)
    for m,lab in (("day","Gündüz"),("dusk","Akşam"),("night","Gece")):
        pg.evaluate("(l)=>[...document.querySelectorAll('.todrow button')].find(b=>b.textContent.includes(l)).click()", lab); pg.wait_for_timeout(22000)
        pg.screenshot(path=f"/tmp/shots/f_{tag}_3d_{m}.png", timeout=120000)
print("ok")
