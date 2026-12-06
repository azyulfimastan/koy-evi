from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":1280,"height":800}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    assert pg.locator(".tpl:has-text('revize16')").count()==1
    pg.screenshot(path="/tmp/shots/r_list.png")
    for n in (15,2):
        pg.locator(f".tpl:text-is('revize{n}')").first.click() if pg.locator(f".tpl:text-is('revize{n}')").count() else pg.locator(f".tpl:has-text('revize{n}')").last.click()
        if pg.locator(".triask button").count(): pg.locator(".triask button").first.click()
        pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(800)
        pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(500)
        pg.screenshot(path=f"/tmp/shots/r{n}_2d.png")
        if n==15:
            pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500); pg.locator('.fsbtn.br').click(); pg.wait_for_timeout(2000)
            pg.locator(".v3bar button:has-text('Üst')").click(); pg.wait_for_timeout(1500)
            pg.locator("button:has-text('Yatay')").first.click(); pg.wait_for_timeout(1500)
            pg.screenshot(path="/tmp/shots/r15_3d.png")
        pg.goto(B); pg.wait_for_selector(".tpl")
print("ok")
