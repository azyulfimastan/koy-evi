from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch()
    for tag,vp in (("pc",{"width":1280,"height":800}),("ph",{"width":390,"height":800})):
        pg=b.new_page(viewport=vp); pg.on("dialog",lambda d:d.accept()); pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl",timeout=20000)
        for i in range(3):
            pg.fill(".newrow input",f"Sil {i}"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(800)
            pg.click("text=Evlerim"); pg.wait_for_selector(".pcard")
        n=pg.locator(".pcard").count()
        pg.click("text=Tümünü seç"); pg.wait_for_selector("text=Seçilenleri sil")
        assert pg.locator(".psel:checked").count()==n
        pg.screenshot(path=f"/tmp/shots/v38_{tag}.png")
        pg.click("text=Seçilenleri sil"); pg.wait_for_timeout(1500)
        assert pg.locator(".pcard").count()==0, pg.locator(".pcard").count()
        pg.screenshot(path=f"/tmp/shots/v38_after_{tag}.png")
print("ok")
