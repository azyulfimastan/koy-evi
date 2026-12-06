from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":1280,"height":800}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    for tag,sel in (("r1","RUPCA EV SON 1"),("r10","revize10")):
        pg.locator(f".tpl:has-text('{sel}')").first.click()
        if pg.locator(".triask button").count(): pg.locator(".triask button").first.click()
        pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(800)
        if pg.locator(".guide button:has-text('✕')").count(): pg.locator(".guide button:has-text('✕')").click()
        pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(500)
        bx=pg.locator("canvas").first.bounding_box(); pg.mouse.move(bx["x"]+bx["width"]*0.4,bx["y"]+bx["height"]*0.55)
        for _ in range(3): pg.mouse.wheel(0,-300); pg.wait_for_timeout(100)
        pg.wait_for_timeout(500); pg.screenshot(path=f"/tmp/shots/e_{tag}_2d.png")
        pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500); pg.locator('.fsbtn.br').click(); pg.wait_for_timeout(2500)
        pg.screenshot(path=f"/tmp/shots/e_{tag}_3d.png")
        pg.goto(B); pg.wait_for_selector(".tpl")
print("ok")
