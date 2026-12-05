from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch()
    for tag,vp in (("pc",{"width":1280,"height":800}),("ph",{"width":390,"height":800})):
        pg=b.new_page(viewport=vp); pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl",timeout=20000)
        pg.locator(".tpl").nth(1).click(); pg.fill(".newrow input","Don"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(1200)
        pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(500)
        bx=pg.locator("canvas").first.bounding_box(); cx=bx["x"]+bx["width"]/2; cy=bx["y"]+bx["height"]/2
        pg.mouse.move(cx,cy); pg.mouse.down(button="middle"); pg.mouse.move(cx+110,cy+10,steps=8); pg.wait_for_timeout(300)
        pg.screenshot(path=f"/tmp/shots/v41_{tag}.png")
        pg.mouse.up(button="middle"); pg.wait_for_timeout(200)
        # dönükken çizgi/arsa seçimi hâlâ doğru mu: arsa merkezine tıkla
        pg.mouse.click(cx,cy); pg.wait_for_timeout(300)
        # pusulaya tıkla -> sıfırla
        pg.mouse.click(bx["x"]+bx["width"]-36,bx["y"]+bx["height"]-40); pg.wait_for_timeout(300)
        pg.screenshot(path=f"/tmp/shots/v41_reset_{tag}.png")
print("ok")
