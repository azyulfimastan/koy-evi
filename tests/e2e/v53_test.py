from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch()
    pg=b.new_page(viewport={"width":1280,"height":800}); pg.goto(B)
    pg.evaluate("localStorage.setItem('kte_guide','off')")
    pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    for t in ("Bizim köy arsası","2. arsa","3. arsa","Boş arsa"):
        pg.locator(f".tpl:has-text('{t}')").first.click(); pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector(".guide",timeout=20000)
        print(t, pg.locator(".guide b").first.inner_text())
        pg.screenshot(path=f"/tmp/shots/gd2_{t[:3]}.png")
        pg.locator("button:has-text('Evlerim')").first.click(); pg.wait_for_selector(".tpl")
print("ok")
