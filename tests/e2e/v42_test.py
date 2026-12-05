from playwright.sync_api import sync_playwright
B="http://localhost:3100"
def run(pg,tag):
    pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl",timeout=20000)
    pg.locator(".tpl").nth(2).click(); pg.fill(".newrow input","T"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(1200)
    pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500); pg.locator('.fsbtn.br').click(); pg.wait_for_timeout(2500)
    pg.screenshot(path=f"/tmp/shots/v48_{tag}_a.png"); print(tag, pg.locator(".v3bar .flybtn").count(), pg.locator(".v3bar").count())
    pg.screenshot(path=f"/tmp/shots/v48_{tag}_a.png")
    pg.locator(".v3bar .hmbtn").click(); pg.wait_for_timeout(500)
    pg.locator(".hmed button[aria-label='Sağa']").click(); pg.locator(".hmed button[aria-label='Sağa']").click(); pg.locator(".hmed button[aria-label='Sağa döndür']").click(); pg.wait_for_timeout(1500)
    pg.screenshot(path=f"/tmp/shots/v48_{tag}_b.png")
    pg.locator(".v3bar .flybtn").click(); pg.wait_for_timeout(2000)
    assert pg.locator(".pad").count()>=1
    pg.screenshot(path=f"/tmp/shots/v48_{tag}_c.png")
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    run(b.new_page(viewport={"width":1280,"height":800}),"pc")
    run(b.new_page(viewport={"width":390,"height":800}),"ph")
print("ok")
