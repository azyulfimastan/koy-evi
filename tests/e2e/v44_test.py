from playwright.sync_api import sync_playwright
B="http://localhost:3100"
def open_tpl(pg,name,tag):
    pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234")
    pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl",timeout=20000)
    pg.locator(f".tpl:has-text('{name}')").first.click(); pg.fill(".newrow input",tag); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(1500)
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    for n in (1,2,3):
        pg=b.new_page(viewport={"width":1280,"height":800})
        open_tpl(pg,f"RUPCA EV SON {n}",f"R{n}")
        pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(600)
        pg.screenshot(path=f"/tmp/shots/v50_r{n}_2d.png")
        pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500); pg.locator('.fsbtn.br').click(); pg.wait_for_timeout(1500)
        pg.locator(".v3bar button:has-text('Üst')").click(); pg.wait_for_timeout(2500)
        pg.screenshot(path=f"/tmp/shots/v50_r{n}_top.png")
        pg.locator(".v3bar button:has-text('Köşe')").click(); pg.wait_for_timeout(2500)
        pg.screenshot(path=f"/tmp/shots/v50_r{n}_3d.png")
print("ok")
