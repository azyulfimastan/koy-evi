from playwright.sync_api import sync_playwright
B="http://localhost:3100"
def start(pg,w,h):
    pg.set_viewport_size({"width":w,"height":h}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    pg.locator(".tpl:has-text('RUPCA EV SON 2')").first.click()
    if pg.locator(".triask button").count(): pg.locator(".triask button").first.click()
    pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(800)
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    for name,(w,h) in {"pc":(1280,800),"ph":(390,800)}.items():
        pg=b.new_page(); start(pg,w,h)
        if name=="ph":
            if pg.locator("button:has-text('Daha')").count(): pg.locator("button:has-text('Daha')").first.click()
        pg.locator("button:has-text('Çevre')").first.click(); pg.wait_for_selector(".outbox")
        pg.locator(".outbox button:has-text('arada duvar')").click(); pg.wait_for_timeout(500)
        pg.screenshot(path=f"/tmp/shots/v55_{name}_panel.png")
        pg.locator(".outbox button:has-text('Yok')").click(); pg.wait_for_timeout(300)
        assert pg.locator(".outbox:has-text('Örnek araba')").count()==0
        pg.locator(".outbox button:has-text('arada duvar')").click(); pg.wait_for_timeout(500)
        pg.locator("button:has-text('Sığdır')").first.click(); pg.wait_for_timeout(500)
        pg.screenshot(path=f"/tmp/shots/v55_{name}_2d.png")
        if name=="pc":
            pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500); pg.locator('.fsbtn.br').click(); pg.wait_for_timeout(2500)
            pg.screenshot(path="/tmp/shots/v55_pc_3d.png")
        pg.close()
print("ok")
