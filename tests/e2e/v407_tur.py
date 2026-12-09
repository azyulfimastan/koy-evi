import sys
from playwright.sync_api import sync_playwright
B="http://localhost:3100"
tag,w,h=sys.argv[1],int(sys.argv[2]),int(sys.argv[3])
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    ctx=b.new_context(viewport={"width":w,"height":h}); ctx.add_init_script("localStorage.setItem('kte_guide','off');localStorage.setItem('kte_fold','open');localStorage.setItem('kte_nothumb','1')")
    pg=ctx.new_page(); pg.set_default_timeout(90000); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(B); pg.fill("input[type=password]","test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".pcard")
    pg.locator(".pcard").first.click(); pg.wait_for_timeout(4000); pg.screenshot(path="/tmp/shots/t_open.png")
    pg.wait_for_selector(".v3 canvas")
    print("tur btn", pg.locator(".tur3d").count())
    pg.screenshot(path=f"/tmp/shots/t_{tag}_0bar.png")
    pg.locator(".tur3d").click(); pg.wait_for_timeout(2500)
    print("txt", pg.locator(".tourtxt").inner_text())
    pg.screenshot(path=f"/tmp/shots/t_{tag}_1giris.png")
    for i,ms in enumerate([6000,6000,6000,6000]):
        pg.wait_for_timeout(ms); print(i, pg.locator(".tourtxt").inner_text() if pg.locator(".tourtxt").count() else "bitti")
        pg.screenshot(path=f"/tmp/shots/t_{tag}_{i+2}.png")
    pg.wait_for_timeout(15000)
    print("sonra: tourtxt", pg.locator(".tourtxt").count(), "bar", pg.locator(".tur3d").count())
    pg.screenshot(path=f"/tmp/shots/t_{tag}_son.png")
print("hatalar",errs)
print("ok")

