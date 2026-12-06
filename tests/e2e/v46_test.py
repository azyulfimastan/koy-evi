from playwright.sync_api import sync_playwright
B="http://localhost:3100"
def run(vp,tag):
    pg=b.new_page(viewport=vp); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    pg.locator(".tpl:has-text('RUPCA EV SON 2')").first.click(); pg.wait_for_timeout(300)
    assert pg.locator(".triask").count()==1
    pg.locator(".triask button:has-text('Dahil · 1794')").click()
    pg.screenshot(path=f"/tmp/shots/v53_{tag}_ask.png")
    pg.fill(".newrow input","T"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(1200)
    if not pg.locator("button:has-text('Arsa')").count(): pg.locator("button:has-text('Daha')").first.click(); pg.wait_for_timeout(300)
    pg.locator(".toolbar button:has-text('Arsa'), button:has-text('Arsa')").first.click(); pg.wait_for_timeout(500)
    pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(500)
    pg.screenshot(path=f"/tmp/shots/v53_{tag}_full.png")
    txt=pg.locator(".stats").first.inner_text(); print(tag,"dahil:",txt.replace("\n"," "))
    pg.locator(".triask button:has-text('Dahil değil')").click(); pg.wait_for_timeout(600)
    print(tag,"değil:",pg.locator(".stats").first.inner_text().replace("\n"," "))
    pg.screenshot(path=f"/tmp/shots/v53_{tag}_main.png")
with sync_playwright() as p:
    b=p.chromium.launch()
    run({"width":1280,"height":800},"pc"); run({"width":390,"height":800},"ph")
print("ok")
