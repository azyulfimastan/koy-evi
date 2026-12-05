from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":1280,"height":800}); pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".wizbtn",timeout=20000)
    pg.click(".wizbtn"); pg.wait_for_selector(".wiz"); pg.click(".wiz >> text=2. arsa"); pg.wait_for_timeout(1200)
    pg.screenshot(path="/tmp/shots/v49_wiz2d.png")
    pg.click(".wztabs >> text=3D"); pg.wait_for_timeout(2500); pg.screenshot(path="/tmp/shots/v49_wiz3d.png")
    pg.goto(B); pg.wait_for_selector(".tpl")
    pg.locator(".tpl:has-text('2. arsa')").click(); pg.fill(".newrow input","P2"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(1000)
    pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(500); pg.screenshot(path="/tmp/shots/v49_tpl.png")
print("ok")
