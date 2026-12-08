"use client";
import { useEffect, useRef, useState } from "react";
import { VERSION } from "./App";
import { HouseLogo } from "./HouseArt";
import { TEMPLATES } from "@/lib/templates";
import Summary from "./Summary";
import { getWho, setWho } from "@/lib/who";
import Compare from "./Compare";
import Replay from "./Replay";
import Wizard from "./Wizard";
import QuickHouse from "./QuickHouse";
import { normalizeFull } from "@/lib/types";
import type { FullData } from "@/lib/types";
import { downloadBackup, parseBackup, stamp } from "@/lib/backup";

type Item = { id: string; name: string; updatedAt: number; thumb?: string; by?: string; votes?: number };
type Trash = { id: string; name: string; deletedAt: number; thumb?: string };

function ago(t: number) {
  const d = (Date.now() - t) / 1000;
  if (d < 60) return "az önce";
  if (d < 3600) return `${Math.floor(d / 60)} dk önce`;
  if (d < 86400) return `${Math.floor(d / 3600)} saat önce`;
  if (d < 86400 * 7) return `${Math.floor(d / 86400)} gün önce`;
  return new Date(t).toLocaleDateString("tr-TR");
}

export default function ProjectList({ onOpen, onLogout }: { onOpen: (id: string) => void; onLogout: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [name, setName] = useState("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [tpl, setTpl] = useState("bosbizim");
  const [tri, setTri] = useState(false); // RUPCA evleri: üstteki 176 m² üçgen arsaya dahil mi?
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [trash, setTrash] = useState<Trash[] | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [cmp, setCmp] = useState(false);
  const [wiz, setWiz] = useState(false);
  const [qh, setQh] = useState(false);
  const [moreTpl, setMoreTpl] = useState(false);
  const [openHomes, setOpenHomes] = useState(true);
  const [hub, setHub0] = useState<"quick" | "wiz" | "tpl">("quick");
  const setHub = (h: "quick" | "wiz" | "tpl") => { setHub0(h); try { localStorage.setItem("kte_hub", h); } catch { /* yok say */ } };
  useEffect(() => {
    try {
      setOpenHomes(localStorage.getItem("kte_homes") !== "0");
      const h = localStorage.getItem("kte_hub");
      if (h === "quick" || h === "wiz" || h === "tpl") setHub0(h);
    } catch { /* yok say */ }
  }, []);
  const flip = (key: "kte_homes", v: boolean, set: (b: boolean) => void) => {
    set(v);
    try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* yok say */ }
  };
  const [who, setWhoS] = useState("");
  const [whoEdit, setWhoEdit] = useState(false);
  const [whoIn, setWhoIn] = useState("");
  useEffect(() => {
    const w = getWho();
    setWhoS(w);
    setWhoIn(w);
  }, []);
  const saveWho = () => {
    if (!whoIn.trim()) return;
    setWho(whoIn);
    setWhoS(whoIn.trim());
    setWhoEdit(false);
  };
  const [sumId, setSumId] = useState<string | null>(null);
  const [rp, setRp] = useState<{ name: string; full: FullData } | null>(null);
  async function watch(p: Item) {
    const r = await fetch("/api/projects/" + p.id);
    if (!r.ok) return setErr("Ev yüklenemedi.");
    const j = await r.json();
    setRp({ name: j.name, full: normalizeFull(j.data) });
  }
  const toggle = (id: string) => setSel((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  async function rename(p: Item) {
    const n = window.prompt("Ev adı:", p.name);
    if (!n || !n.trim() || n.trim() === p.name) return;
    try {
      const r = await fetch("/api/projects/" + p.id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: n.trim().slice(0, 80) }) });
      if (!r.ok) throw new Error();
      setNote("✅ Ad değişti: " + n.trim());
      load();
    } catch {
      setErr("Ad değiştirilemedi.");
    }
  }
  async function duplicate(p: Item) {
    setBusy("Kopyalanıyor…");
    try {
      const r = await fetch("/api/projects/" + p.id);
      if (!r.ok) throw new Error();
      const src = await r.json();
      const base = p.name.replace(/\s*\(alternatif \d+\)$/, "");
      const n = (items ?? []).filter((q) => q.name.startsWith(base)).length + 1;
      const c = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: `${base} (alternatif ${n})`, data: src.data, by: getWho() }) });
      if (!c.ok) throw new Error();
      const np = await c.json();
      if (src.thumb) await fetch("/api/projects/" + np.id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ thumb: src.thumb }) });
      setNote(`✅ Kopyalandı: ${np.name}. Şimdi onu açıp değiştirebilirsin.`);
      load();
    } catch {
      setErr("Kopyalanamadı.");
    }
    setBusy("");
  }

  async function loadTrash() {
    const r = await fetch("/api/trash");
    if (r.ok) setTrash(await r.json());
  }

  async function load() {
    const r = await fetch("/api/projects");
    if (r.status === 401) return onLogout();
    if (!r.ok) return setErr("Projeler yüklenemedi.");
    const all: Item[] = await r.json();
    all.sort((a, b) => b.updatedAt - a.updatedAt);
    setItems(all);
  }
  useEffect(() => {
    load();
    loadTrash();
    const on = () => load();
    window.addEventListener("kte-thumb", on);
    return () => window.removeEventListener("kte-thumb", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name || (tpl !== "empty" ? TEMPLATES.find((t) => t.key === tpl)?.name : ""), data: TEMPLATES.find((t) => t.key === tpl)?.make({ tri }) ?? undefined, by: getWho() }),
    });
    if (!r.ok) return setErr("Proje oluşturulamadı.");
    const p = await r.json();
    onOpen(p.id);
  }

  async function removeSelected() {
    const ids = sel.filter((id) => items?.some((p) => p.id === id));
    if (!ids.length) return;
    if (!window.confirm(`Seçilen ${ids.length} ev çöp kutusuna taşınacak (30 gün içinde geri getirilebilir). Emin misin?`)) return;
    await Promise.all(ids.map((id) => fetch("/api/projects/" + id, { method: "DELETE" })));
    setSel([]);
    setNote(`${ids.length} ev çöp kutusuna taşındı. 30 gün içinde geri getirebilirsin.`);
    load();
    loadTrash();
  }

  async function remove(id: string) {
    await fetch("/api/projects/" + id, { method: "DELETE" });
    setConfirmDel(null);
    setNote("Ev çöp kutusuna taşındı. 30 gün içinde geri getirebilirsin.");
    load();
    loadTrash();
  }

  async function restore(id: string) {
    await fetch("/api/trash", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setNote("✅ Ev geri getirildi.");
    load();
    loadTrash();
  }

  async function purge(id: string) {
    await fetch("/api/trash?id=" + encodeURIComponent(id), { method: "DELETE" });
    loadTrash();
  }

  async function purgeAll() {
    if (!trash?.length) return;
    if (!window.confirm(`Çöp kutusundaki ${trash.length} ev kalıcı olarak silinecek. Geri getirilemez. Emin misin?`)) return;
    await Promise.all(trash.map((t) => fetch("/api/trash?id=" + encodeURIComponent(t.id), { method: "DELETE" })));
    setNote("Çöp kutusu boşaltıldı.");
    loadTrash();
  }

  async function exportAll() {
    if (!items?.length) return;
    setBusy("Yedek hazırlanıyor…");
    try {
      const all = await Promise.all(items.map((p) => fetch("/api/projects/" + p.id).then((r) => r.json())));
      downloadBackup(all.map((p) => ({ name: p.name, createdAt: p.createdAt, data: p.data })), `koy-evi-tum-evler-${stamp()}.json`);
      setNote(`✅ ${all.length} ev tek dosyaya yedeklendi.`);
    } catch {
      setErr("Yedek alınamadı.");
    }
    setBusy("");
  }

  async function importFile(f: File) {
    setErr("");
    setBusy("Yedek yükleniyor…");
    try {
      if (f.size > 8 * 1024 * 1024) throw new Error("Dosya çok büyük.");
      const list = parseBackup(await f.text());
      for (const p of list) {
        const r = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: p.name, data: p.data }) });
        if (!r.ok) throw new Error("Kaydedilemedi.");
      }
      setNote(`✅ ${list.length} ev yedekten yüklendi.`);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Yedek yüklenemedi.");
    }
    setBusy("");
  }

  return (
    <div className="page home">
      <header className="top">
        <div className="brand">
          <HouseLogo />
          <div>
            <h1>Köy Evi Tasarım</h1>
            <div className="ver">Evini çiz, 3D gez, malzemesini hesapla · {VERSION}</div>
          </div>
        </div>
        <button onClick={onLogout}>Çıkış</button>
      </header>

      {who && !whoEdit ? (
        <div className="whorow">
          👤 Çalışan: <b>{who}</b>
          <button onClick={() => setWhoEdit(true)}>Değiştir</button>
          <span className="muted small">Yaptığın değişiklikler bu adla görünür.</span>
        </div>
      ) : (
        <form className="whorow need" onSubmit={(e) => { e.preventDefault(); saveWho(); }}>
          👤 Kim çalışıyor?
          <input placeholder="Adın (ör. Ahmet, Anne)" value={whoIn} onChange={(e) => setWhoIn(e.target.value)} maxLength={30} aria-label="Adın" />
          <button disabled={!whoIn.trim()}>Tamam</button>
          <span className="muted small">Aileden kim neyi değiştirdi, görünsün diye.</span>
        </form>
      )}

      <section className="newhub" aria-label="Yeni ev">
        <h2 className="sech">➕ Yeni ev</h2>
        <div className="hubtabs" role="tablist">
          {([["quick", "⚡ Hızlı ev", "önerilen"], ["wiz", "✨ Ayrıntılı sihirbaz", ""], ["tpl", "📋 Hazır proje / arsa", ""]] as const).map(([k, t, em]) => (
            <button key={k} type="button" role="tab" aria-selected={hub === k} className={hub === k ? "on" : ""} onClick={() => setHub(k)}>
              {t} {em && <em>{em}</em>}
            </button>
          ))}
        </div>
        <div className="hubcommon">
          <label className="hubname">Ev adı <input placeholder="örn. Köy evi 1 (boş bırakırsan otomatik)" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div className="hubtri" role="group" aria-label="Üçgen arsa">
            <b>176 m² üçgen dahil mi?</b>
            <button type="button" className={!tri ? "on" : ""} onClick={() => setTri(false)}>Hayır · 1618 m²</button>
            <button type="button" className={tri ? "on" : ""} onClick={() => setTri(true)}>Evet · 1794 m²</button>
          </div>
        </div>
        {hub === "quick" && (
          <div className="hubbody">
            <p>Bizim arsaya birkaç tıkla ev: şekil, yan yapı, görünüm, çatı, çit. Odalar adlı ve eşyalı gelir. Ailecek 10 dakikada bir alternatif.</p>
            <button type="button" className="primary hubgo" onClick={() => setQh(true)}>⚡ Hızlı evi başlat</button>
          </div>
        )}
        {hub === "wiz" && (
          <div className="hubbody">
            <p>Oda oda ölçü gir: kaç oda, kaç m², balkon, kat. Her şeyi kendin belirle.</p>
            <button type="button" className="primary hubgo" onClick={() => setWiz(true)}>✨ Sihirbazı başlat</button>
          </div>
        )}
        {hub === "tpl" && (
          <form className="hubbody" onSubmit={create}>
            <p className="muted small">Bir arsa ya da hazır proje seç, sonra “Bu projeyle başla”.</p>
            <div className="tpls" role="radiogroup" aria-label="Başlangıç">
              {TEMPLATES.filter((t, i) => moreTpl || i < 7 || t.key === tpl).map((t) => (
                <button type="button" key={t.key} role="radio" aria-checked={tpl === t.key} className={"tpl" + (tpl === t.key ? " on" : "")} onClick={() => setTpl(t.key)}>
                  <b>{t.name}</b>
                  <span>{t.desc}</span>
                </button>
              ))}
              {!moreTpl && TEMPLATES.length > 7 && (
                <button type="button" className="tpl more" onClick={() => setMoreTpl(true)}>
                  <b>Diğer hazır örnekler ▾</b>
                  <span>{TEMPLATES.length - 7} örnek daha (revize 1-5, 9, 13, 15 · boş arsalar)</span>
                </button>
              )}
            </div>
            <button className="primary hubgo">📋 Bu projeyle başla: {TEMPLATES.find((t) => t.key === tpl)?.name}</button>
          </form>
        )}
      </section>

      {!!items?.length && (
        <h2 className="sech">
          <button type="button" className="sechbtn" aria-expanded={openHomes} onClick={() => flip("kte_homes", !openHomes, setOpenHomes)}>
            <span className="arr">{openHomes ? "▾" : "▸"}</span> 🏠 Evlerim ({items.length})
          </button>
        </h2>
      )}
      {!!items?.length && openHomes && (
        <div className="selbar">
          <button onClick={() => setSel(sel.length === items.length ? [] : items.map((p) => p.id))}>
            {sel.length === items.length ? "☐ Seçimi kaldır" : "☑ Tümünü seç"}
          </button>
          {sel.length > 0 && <span className="muted small">{sel.length} seçili</span>}
          {sel.length > 0 && <button className="danger" onClick={removeSelected}>🗑 Seçilenleri sil ({sel.length})</button>}
        </div>
      )}

      <div className="grid" hidden={!openHomes}>
        {items?.map((p) => (
          <div className="pcard" key={p.id}>
            <input type="checkbox" className="psel" checked={sel.includes(p.id)} onChange={() => toggle(p.id)} aria-label={p.name + " karşılaştırmaya veya silmeye seç"} />
            <button className="pthumb" onClick={() => onOpen(p.id)} aria-label={p.name + " projesini aç"}>
              {p.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.thumb} alt="" />
              ) : (
                <div className="noimg">
                  <HouseLogo size={44} />
                  <span>3D resim, ilk düzenlemeden sonra çıkar</span>
                </div>
              )}
            </button>
            <div className="pinfo">
              <button className="link" onClick={() => onOpen(p.id)}>
                <b>{p.name}</b>
                <span className="muted">{ago(p.updatedAt)}{p.by ? ` · ${p.by}` : ""}{p.votes ? ` · 💬 ${p.votes}` : ""}</span>
              </button>
              {confirmDel === p.id ? (
                <div className="row">
                  <button className="danger" onClick={() => remove(p.id)}>Çöpe at</button>
                  <button onClick={() => setConfirmDel(null)}>Vazgeç</button>
                </div>
              ) : (
                <button className="ghost" onClick={() => setConfirmDel(p.id)} aria-label="Sil">🗑</button>
              )}
            </div>
            <div className="pactions">
              <button onClick={() => rename(p)}>✏️ Adı değiştir</button>
              <button onClick={() => duplicate(p)}>📋 Alternatif kopyala</button>
              <button onClick={() => setSumId(p.id)}>📄 Özet</button>
              <button onClick={() => watch(p)}>🎞️ Adım adım izle</button>
            </div>
          </div>
        ))}
      </div>

      {openHomes && items && items.length >= 2 && sel.length < 2 && <div className="muted small" style={{ margin: "6px 0" }}>Alternatifleri karşılaştırmak için evlerin köşesindeki kutuyu işaretle (en çok 4). Silmek için “Tümünü seç” de kullanabilirsin.</div>}
      {openHomes && sel.length >= 2 && sel.length <= 4 && (
        <div className="cmpbar">
          <button onClick={() => setCmp(true)}>⚖️ {sel.length} evi karşılaştır</button>
        </div>
      )}

      <div className="bkbar">
        <button onClick={() => fileRef.current?.click()}>⬆ Yedekten yükle</button>
        <button onClick={exportAll} disabled={!items?.length}>⬇ Tüm evleri yedekle</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f); }} />
        {busy && <span className="muted">{busy}</span>}
      </div>

      {err && <div className="err">{err}</div>}
      {note && <div className="note" onClick={() => setNote("")}>{note}</div>}
      {items === null && <div className="muted">Yükleniyor…</div>}
      {items?.length === 0 && <div className="empty muted">Henüz ev projen yok. Yukarıdan bir ad yazıp “Yeni ev”e dokun; uygulama seni adım adım yönlendirecek.</div>}

      {cmp && <Compare ids={sel} onClose={() => setCmp(false)} onSummary={(id) => { setCmp(false); setSumId(id); }} />}
      {qh && <QuickHouse tri={tri} initName={name} onClose={() => setQh(false)} onCreated={(id) => { setQh(false); onOpen(id); }} />}
      {wiz && <Wizard initName={name} onClose={() => setWiz(false)} onCreated={(id) => { setWiz(false); onOpen(id); }} />}
      {rp && <Replay full={rp.full} name={rp.name} onClose={() => setRp(null)} />}
      {sumId && <Summary id={sumId} onClose={() => { setSumId(null); load(); }} />}

      {!!trash?.length && (
        <div className="trash">
          <button className="link" onClick={() => setShowTrash((v) => !v)}>
            🗑 Çöp kutusu ({trash.length}) {showTrash ? "▴" : "▾"}
          </button>
          {showTrash && (
            <>
              <p className="muted small">Silinen evler 30 gün burada kalır, sonra kendiliğinden silinir.</p>
              <button className="danger" onClick={purgeAll}>🗑 Çöp kutusunu boşalt ({trash.length})</button>
              {trash.map((t) => (
                <div className="trow" key={t.id}>
                  <div>
                    <b>{t.name}</b>
                    <span className="muted small">{ago(t.deletedAt)} silindi</span>
                  </div>
                  <div className="row">
                    <button onClick={() => restore(t.id)}>↺ Geri getir</button>
                    <button className="ghost" onClick={() => purge(t.id)} title="Kalıcı sil">✕</button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
