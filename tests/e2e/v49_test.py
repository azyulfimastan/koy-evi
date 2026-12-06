from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":1280,"height":800}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    pg.locator(".tpl:has-text('RUPCA EV SON 2')").first.click()
    if pg.locator(".triask button").count(): pg.locator(".triask button").first.click()
    pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(800)
    pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500); pg.locator('.fsbtn.br').click(); pg.wait_for_timeout(2000)
    pg.locator(".v3bar button:has-text('Üst')").click(); pg.wait_for_timeout(1500)
    c=pg.locator(".v3 canvas").first.bounding_box(); cx=c["x"]+c["width"]/2; cy=c["y"]+c["height"]/2
    pg.locator("button:has-text('Yatay')").first.click(); pg.wait_for_timeout(1500)
    pg.mouse.move(130,530); pg.mouse.down(button="right"); pg.mouse.move(495,450,steps=10); pg.mouse.up(button="right"); pg.wait_for_timeout(500)
    pg.mouse.move(cx,cy)
    for _ in range(6): pg.mouse.wheel(0,-400); pg.wait_for_timeout(120)
    pg.wait_for_timeout(2000); pg.screenshot(path="/tmp/shots/g1.png")
print("ok")
