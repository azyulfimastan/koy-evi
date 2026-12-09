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
    pg.locator(".tur3d").click(); pg.wait_for_timeout(3000)
    print("bar", pg.locator(".tourbar").count(), pg.locator(".tourtxt").inner_text())
    pg.screenshot(path=f"/tmp/shots/u_{tag}_0.png")
    pg.locator(".tourbar .pp").click(); pg.wait_for_timeout(500); t1=pg.locator(".tourtxt").inner_text(); pg.wait_for_timeout(1500); t2=pg.locator(".tourtxt").inner_text(); print("durdu", t1, t2, "(esit olmali)")
    def seek(v):
        pg.evaluate("(v)=>{const r=document.querySelector('.tourbar input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(r,String(v));r.dispatchEvent(new Event('input',{bubbles:true}));}", v); pg.wait_for_timeout(1200)
    for v in [20, 70, 78, 94, 100]:
        seek(v); print(v, pg.locator(".tourtxt").inner_text()); pg.screenshot(path=f"/tmp/shots/u_{tag}_{v}.png")
    pg.locator(".tourbar button").nth(1).click(); pg.wait_for_timeout(800); print("5sn geri", pg.locator(".tourtxt").inner_text())
    pg.locator(".tourbar .pp").click(); pg.wait_for_timeout(2500); print("oynuyor", pg.locator(".tourtxt").inner_text())
    pg.locator(".v3bar .exit").click(); pg.wait_for_timeout(1500)
    print("cikis: bar", pg.locator(".tourbar").count(), "tur3d", pg.locator(".tur3d").count())
    pg.screenshot(path=f"/tmp/shots/u_{tag}_son.png")
    print("hatalar",errs)
