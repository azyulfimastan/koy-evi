import sys
from playwright.sync_api import sync_playwright
B="http://localhost:3100"
tag,w,h,style=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=swiftshader","--enable-unsafe-swiftshader"])
    pg=b.new_page(viewport={"width":w,"height":h}); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    pg.locator(".tpl:has-text('revize3')").first.click()
    if pg.locator(".triask button").count(): pg.locator(".triask button").first.click()
    pg.fill(".newrow input","C"); pg.click(".newrow .primary"); pg.wait_for_selector("canvas",timeout=20000); pg.wait_for_timeout(800)
    if pg.locator(".guide button:has-text('✕')").count(): pg.locator(".guide button:has-text('✕')").click()
    pg.locator("button:has-text('Yan 3D')").first.click(); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelector('.fsbtn.br').click()"); pg.wait_for_timeout(8000)
    n=pg.locator(".facades button").count(); print("facade buttons",n)
    if n:
        pg.evaluate("document.querySelector(\".facades\").scrollIntoView()"); pg.wait_for_timeout(1500); pg.screenshot(path=f"/tmp/shots/c_{tag}_panel.png")
        pg.evaluate("(l)=>[...document.querySelectorAll('.facades button')].find(b=>b.textContent.includes(l)).click()", style)
    pg.wait_for_timeout(6000); pg.wait_for_timeout(20000)
    pg.screenshot(path=f"/tmp/shots/c_{tag}_3d.png", timeout=120000)
print("ok")
