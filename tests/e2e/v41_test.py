from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":1280,"height":800}); pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".wizbtn",timeout=20000)
    pg.click(".wizbtn"); pg.wait_for_selector(".wiz"); pg.click(".wiz >> text=2 kat")
    for _ in range(8):
        if pg.locator("button:has-text('Beşik')").count(): break
        pg.locator("button:has-text('İleri')").first.click(); pg.wait_for_timeout(200)
    pg.click(".wztabs >> text=3D")
    for k,f in (("Kırma (4 yön)","kirma"),("Piramit","piramit"),("Yarım kırma","yarim"),("Mansard","mansard")):
        pg.click(f".wiz button:has-text('{k}')"); pg.wait_for_timeout(2200)
        pg.screenshot(path=f"/tmp/shots/v46_{f}.png", clip={"x":0,"y":160,"width":716,"height":640})
print("ok")
