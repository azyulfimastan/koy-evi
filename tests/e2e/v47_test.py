from playwright.sync_api import sync_playwright
import time
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":1280,"height":800}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    pg.locator(".tpl:has-text('RUPCA EV SON 1')").first.click(); pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(1000)
    pg.locator("button:has-text('Sığdır')").first.click()
    # 2D: uzaklaştır
    bx=pg.locator("canvas").first.bounding_box(); cx=bx["x"]+bx["width"]/2; cy=bx["y"]+bx["height"]/2
    pg.mouse.move(cx,cy)
    for _ in range(6): pg.mouse.wheel(0,400); pg.wait_for_timeout(100)
    pg.wait_for_timeout(500); pg.screenshot(path="/tmp/shots/v54_2d.png")
    t=time.time(); pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500); pg.locator('.fsbtn.br').click(); pg.wait_for_timeout(2500)
    pg.locator(".v3bar button:has-text('Üst')").click(); pg.wait_for_timeout(1500)
    c=pg.locator(".v3 canvas").first.bounding_box(); pg.mouse.move(c["x"]+c["width"]/2,c["y"]+c["height"]/2)
    for _ in range(8): pg.mouse.wheel(0,500); pg.wait_for_timeout(120)
    pg.wait_for_timeout(2500); pg.screenshot(path="/tmp/shots/v54_top.png")
print("ok")
