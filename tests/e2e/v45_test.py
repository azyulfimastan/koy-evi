from playwright.sync_api import sync_playwright
B="http://localhost:3100"
def run(vp,tag):
    pg=b.new_page(viewport=vp); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    pg.locator(".tpl:has-text('RUPCA EV SON 1')").first.click(); pg.fill(".newrow input","H"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(1200)
    if not pg.locator("button:has-text('Çevre')").count(): pg.locator("button:has-text('Daha')").first.click(); pg.wait_for_timeout(400)
    pg.locator("button:has-text('Çevre')").first.click(); pg.wait_for_timeout(500)
    pg.locator(".outb button").nth(0).click(); pg.wait_for_timeout(300)
    if not pg.locator(".outb button").count():
        if not pg.locator("button:has-text('Çevre')").count(): pg.locator("button:has-text('Daha')").first.click(); pg.wait_for_timeout(300)
        pg.locator("button:has-text('Çevre')").first.click(); pg.wait_for_timeout(400)
    pg.locator(".outb button").nth(2).click(); pg.wait_for_timeout(300)
    pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(600)
    pg.screenshot(path=f"/tmp/shots/v51_{tag}.png")
with sync_playwright() as p:
    b=p.chromium.launch()
    run({"width":1280,"height":800},"pc"); run({"width":390,"height":800},"ph")
print("ok")
