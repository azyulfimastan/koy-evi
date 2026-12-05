from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    for tag,vp in (("pc",{"width":1280,"height":800}),("ph",{"width":390,"height":800})):
        pg=b.new_page(viewport=vp); pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl",timeout=20000)
        pg.locator(".tpl").nth(2).click(); pg.fill(".newrow input","Ucus"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(1500)
        pg.locator("button:has-text('Yan')").first.click(); pg.wait_for_timeout(1500)
        pg.locator("button:has-text('Büyüt')").first.click(); pg.wait_for_timeout(2500)
        assert pg.locator("text=İçeri gir").count()==0
        pg.locator("button:has-text('Serbest uçuş')").first.click(); pg.wait_for_timeout(2500)
        assert pg.locator("text=Serbest uçuş: ").count()==0
        pg.keyboard.down("w"); pg.wait_for_timeout(800); pg.keyboard.up("w")
        pg.screenshot(path=f"/tmp/shots/v39_{tag}.png")
print("ok")
