from playwright.sync_api import sync_playwright
B="http://localhost:3100"
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    for name,(w,h) in {"pc":(1280,800),"ph":(390,800)}.items():
        pg=b.new_page(viewport={"width":w,"height":h}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
        pg.locator(".tpl:has-text('RUPCA EV SON 2')").first.click()
        if pg.locator(".triask button").count(): pg.locator(".triask button").first.click()
        pg.fill(".newrow input","N"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(800)
        pg.locator("button:has-text('Sığdır')").first.click()
        pg.wait_for_selector(".movebox")
        for _ in range(4): pg.locator(".movebox button[aria-label='Doğuya 1 m']").click()
        pg.locator(".movebox button[aria-label='Sağa döndür']").click()
        pg.locator(".outbox:not(.movebox) button:has-text('Kaldır')").first.click(); pg.wait_for_timeout(300)
        pg.locator(".outbox:not(.movebox) button:has-text('Ekle')").first.click(); pg.wait_for_timeout(300)
        pg.locator(".outbox:not(.movebox) button:has-text('1 araç')").click(); pg.wait_for_timeout(500)
        pg.locator(".movebox").scroll_into_view_if_needed()
        pg.screenshot(path=f"/tmp/shots/s_{name}.png")
        pg.close()
print("ok")
