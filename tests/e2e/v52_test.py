from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch()
    for name,(w,h) in {"pc":(1280,800),"ph":(390,800)}.items():
        pg=b.new_page(viewport={"width":w,"height":h}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
        pg.locator(".tpl:has-text('Bizim köy arsası')").first.click(); pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector(".guide",timeout=20000); pg.wait_for_timeout(600)
        assert "duvar" in pg.locator(".guide").inner_text().lower()
        assert pg.locator("button.glow").count()==1
        pg.screenshot(path=f"/tmp/shots/gd_{name}.png")
        pg.locator(".guide .go").click(); pg.wait_for_timeout(400)
        pg.close()
print("ok")
