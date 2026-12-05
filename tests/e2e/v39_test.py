from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    for tag,vp in (("pc",{"width":1280,"height":800}),("ph",{"width":390,"height":800})):
        pg=b.new_page(viewport=vp); pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".wizbtn",timeout=20000)
        pg.click(".wizbtn"); pg.wait_for_selector(".wiz"); pg.click(".wiz >> text=Bizim köy arsası"); pg.wait_for_timeout(300)
        pg.click(".wztabs >> text=3D"); pg.wait_for_timeout(2500)
        for _ in range(4): pg.click("button[aria-label='Sağa']")
        for _ in range(8): pg.click("button[aria-label='Sağa döndür']")
        pg.wait_for_timeout(1500)
        pg.screenshot(path=f"/tmp/shots/v43_{tag}.png")
        if tag=="pc":
            # 3D'de evi tutup sürükle
            bx=pg.locator(".wzview canvas").first.bounding_box()
            cx=bx["x"]+bx["width"]*0.5; cy=bx["y"]+bx["height"]*0.55
            pg.mouse.move(cx,cy); pg.mouse.down(); pg.mouse.move(cx+120,cy+40,steps=10); pg.mouse.up(); pg.wait_for_timeout(1200)
            pg.screenshot(path=f"/tmp/shots/v43_drag_{tag}.png")
print("ok")
