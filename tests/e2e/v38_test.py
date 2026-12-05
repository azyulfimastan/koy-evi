from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch()
    for tag,vp in (("pc",{"width":1280,"height":800}),("ph",{"width":390,"height":800})):
        pg=b.new_page(viewport=vp); pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".wizbtn",timeout=20000)
        pg.click(".wizbtn"); pg.wait_for_selector(".wiz"); pg.click(".wiz >> text=Bizim köy arsası"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"/tmp/shots/v42_wiz_{tag}.png")
        for _ in range(8):
            if pg.locator("button:has-text('Evi oluştur')").count(): break
            pg.locator("button:has-text('İleri')").first.click(); pg.wait_for_timeout(200)
        pg.click(".go"); pg.wait_for_selector("canvas",timeout=30000); pg.wait_for_timeout(1500)
        pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(600)
        pg.screenshot(path=f"/tmp/shots/v42_plan_{tag}.png")
print("ok")
