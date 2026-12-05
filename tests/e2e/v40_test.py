from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":1280,"height":800}); pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".wizbtn",timeout=20000)
    pg.click(".wizbtn"); pg.wait_for_selector(".wiz"); pg.click(".wiz >> text=2 kat"); pg.click(".wiz >> text=Bizim köy arsası")
    for _ in range(8): pg.click("button[aria-label='Sağa döndür']")
    for _ in range(8):
        if pg.locator("button:has-text('Beşik')").count(): break
        pg.locator("button:has-text('İleri')").first.click(); pg.wait_for_timeout(200)
    for k in ("Beşik","Kırma"):
        pg.click(f".wiz button:has-text('{k}')"); pg.click(".wztabs >> text=3D"); pg.wait_for_timeout(2500)
        pg.screenshot(path=f"/tmp/shots/v45_{k}.png")
print("ok")
