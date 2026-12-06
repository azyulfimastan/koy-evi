"""İki aile üyesi aynı evi aynı anda düzenler: çakışma uyarısı, kopya kaydetme, aile görüşü, para birimi."""
import sys, time
from playwright.sync_api import sync_playwright
B = "http://localhost:3100"
W, H = int(sys.argv[1]), int(sys.argv[2])
NAME = "Aile testi " + str(int(time.time()) % 10000)

def login(ctx, who):
    pg = ctx.new_page(); pg.goto(B); pg.wait_for_selector("input[type=password]"); pg.fill("input[type=password]", "test1234"); pg.keyboard.press("Enter"); pg.wait_for_selector(".tpl")
    pg.fill(".whorow input", who); pg.click(".whorow button"); pg.wait_for_selector(".whorow b")
    return pg

def close_guide(pg):
    if pg.locator(".guide button:has-text('✕')").count(): pg.locator(".guide button:has-text('✕')").click()

def move(pg):
    pg.locator(".mvbtns button").nth(3).click()  # ▶ evi 1 m doğuya
    pg.wait_for_timeout(2500)

with sync_playwright() as p:
    b = p.chromium.launch()
    A = b.new_context(viewport={"width": W, "height": H}); Bc = b.new_context(viewport={"width": W, "height": H})
    a = login(A, "Ahmet")
    a.screenshot(path=f"/tmp/shots/fam_{W}_list_who.png")
    a.locator(".tpl:has-text('revize3')").first.click()
    if a.locator(".triask button").count(): a.locator(".triask button").first.click()
    a.fill(".newrow input", NAME); a.click(".newrow .primary"); a.wait_for_selector("canvas", timeout=20000); a.wait_for_timeout(1500); close_guide(a)
    bb = login(Bc, "Anne")
    bb.locator(f".pcard:has-text('{NAME}') button.link").first.click(); bb.wait_for_selector("canvas", timeout=20000); bb.wait_for_timeout(1500); close_guide(bb)
    move(bb)  # Anne değiştirir, kaydedilir
    move(a)   # Ahmet eski hâlin üzerine kaydetmeye çalışır → uyarı
    a.wait_for_selector(".conflict", timeout=10000)
    print("banner:", a.locator(".conflict b").inner_text())
    a.screenshot(path=f"/tmp/shots/fam_{W}_conflict.png")
    a.click(".conflict button:has-text('kopya')"); a.wait_for_timeout(2500)
    assert not a.locator(".conflict").count(), "bant kapanmadı"
    print("not:", a.locator(".note, .hint, [role=status]").first.inner_text() if a.locator(".note, .hint, [role=status]").count() else "-")
    # Anne pencereye dönünce Ahmet'in kopyası değil, kendi evi; Ahmet şimdi Anne'nin hâlinde → yeni değişiklik sorunsuz kaydolmalı
    move(a); a.wait_for_timeout(1500)
    assert not a.locator(".conflict").count(), "yanlış çakışma"
    # aile görüşü
    a.click(".bar .fam"); a.wait_for_selector(".fambox")
    a.select_option(".voteform select", "5"); a.fill(".voteform input[aria-label='Not']", "Mutfak büyük olsun, salon güneyde kalsın"); a.click(".voteform .go"); a.wait_for_selector(".fambox .vote")
    a.screenshot(path=f"/tmp/shots/fam_{W}_votes.png")
    a.click(".fambox .mhead button")
    # para birimi
    a.click("button.v3btn.rep"); a.wait_for_selector(".curpick")
    a.click(".curpick button:has-text('€')"); a.wait_for_timeout(500)
    a.wait_for_timeout(300)
    a.screenshot(path=f"/tmp/shots/fam_{W}_euro.png")
    print("ok")
