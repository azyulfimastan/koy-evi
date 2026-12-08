"use client";
import { useState } from "react";
import QuickHouse from "./QuickHouse";
import Wizard from "./Wizard";
import { HOUSE_TEMPLATES, emptyOurs } from "@/lib/templates";
import { getWho } from "@/lib/who";
import type { FullData } from "@/lib/types";

type Start = "quick" | "tpl" | "rooms" | "empty";

/** Tek yeni ev penceresi: 1) arsa  2) nereden başlayalım  3) seçilen yolun ayarları → oluştur */
export default function NewHouse({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [rupca, setRupca] = useState(true);
  const [tri, setTri] = useState(false);
  const [pw, setPw] = useState("30");
  const [pd, setPd] = useState("40");
  const [start, setStart] = useState<Start>("quick");
  const [go, setGo] = useState<Start | null>(null);
  const [tpl, setTpl] = useState(HOUSE_TEMPLATES[0]?.key ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const num = (v: string, def: number) => { const n = parseFloat(v.replace(",", ".")); return isFinite(n) && n >= 6 && n <= 300 ? n : def; };
  const onlyRupca = (k: Start) => !rupca && (k === "quick" || k === "tpl");

  async function post(nm: string, data: unknown) {
    setBusy(true);
    setErr("");
    const r = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() || nm, data, by: getWho() || undefined }) });
    setBusy(false);
    if (!r.ok) return setErr("Ev oluşturulamadı, tekrar dene.");
    onCreated((await r.json()).id);
  }
  function emptyPlot(): FullData | null {
    if (rupca) return emptyOurs(tri);
    const W = num(pw, 30), D = num(pd, 40);
    const f = emptyOurs(false);
    return { ...f, plot: { points: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D }, { x: 0, y: D }], closed: true }, env: { ...f.env, objs: [] } };
  }
  function next() {
    if (onlyRupca(start)) return;
    if (start === "empty") return void post(rupca ? "Boş arsa · Rupça" : "Boş arsa", emptyPlot());
    if (start === "tpl") { const t = HOUSE_TEMPLATES.find((x) => x.key === tpl); return void (t && post(t.name, t.make({ tri }))); }
    setGo(start);
  }

  if (go === "quick") return <QuickHouse tri={tri} initName={name} onBack={() => setGo(null)} onClose={onClose} onCreated={onCreated} />;
  if (go === "rooms")
    return (
      <Wizard onClose={onClose} onCreated={onCreated}
        embed={{
          name, onBack: () => setGo(null),
          plot: rupca ? { rupca: true, tri } : { rupca: false, w: num(pw, 30), d: num(pd, 40) },
          // Rupça arsasında yollar, komşular ve ağaçlar da gelsin
          finish: rupca ? (f) => ({ ...f, env: { ...f.env, objs: emptyOurs(tri).env.objs } }) : undefined,
        }} />
    );

  const cards: [Start, string, string][] = [
    ["quick", "⚡ Hızlı ev", "Birkaç tıkla: şekil, yan yapı, çatı, görünüm. Odalar adlı ve eşyalı gelir."],
    ["tpl", "🏠 Hazır evlerden seç", "MODERN, RUPCA ve diğer hazır evler; sonra istediğin gibi değiştir."],
    ["rooms", "📐 Oda oda ben söyleyeyim", "Kaç kat, kaç oda, kaç m², balkon, çatı: sen belirle, ev çizilsin."],
    ["empty", "✏️ Boş arsa", "Arsa, yollar ve komşular hazır; evi kendin çiz."],
  ];
  return (
    <div className="sumroot" role="dialog" aria-label="Yeni ev">
      <div className="sumbox nhbox">
        <div className="nhhead">
          <h2>➕ Yeni ev</h2>
          <button onClick={onClose} aria-label="Kapat">✕</button>
        </div>

        <h3><i>1</i> Arsa</h3>
        <div className="nhrow">
          <button className={"nhopt" + (rupca ? " on" : "")} onClick={() => setRupca(true)}>🗺 Rupça arsamız</button>
          <button className={"nhopt" + (!rupca ? " on" : "")} onClick={() => { setRupca(false); if (onlyRupca(start)) setStart("rooms"); }}>📐 Başka arsa</button>
        </div>
        {rupca ? (
          <div className="nhrow sub">
            <span>Üstteki 176 m² üçgen dahil mi?</span>
            <button className={!tri ? "on" : ""} onClick={() => setTri(false)}>Hayır · 1618 m²</button>
            <button className={tri ? "on" : ""} onClick={() => setTri(true)}>Evet · 1794 m²</button>
          </div>
        ) : (
          <div className="nhrow sub">
            <label>Genişlik <input inputMode="decimal" value={pw} onChange={(e) => setPw(e.target.value)} /> m</label>
            <label>Derinlik <input inputMode="decimal" value={pd} onChange={(e) => setPd(e.target.value)} /> m</label>
          </div>
        )}

        <h3><i>2</i> Nereden başlayalım?</h3>
        <div className="nhcards">
          {cards.map(([k, t, d]) => (
            <button key={k} className={"nhcard" + (start === k ? " on" : "")} disabled={onlyRupca(k)} onClick={() => setStart(k)}>
              <b>{t}{k === "quick" && <em>önerilen</em>}</b>
              <span>{onlyRupca(k) ? "Yalnızca Rupça arsası için." : d}</span>
            </button>
          ))}
        </div>
        {start === "tpl" && !onlyRupca("tpl") && (
          <div className="tpls nhtpls" role="radiogroup" aria-label="Hazır ev">
            {HOUSE_TEMPLATES.map((t) => (
              <button type="button" key={t.key} role="radio" aria-checked={tpl === t.key} className={"tpl" + (tpl === t.key ? " on" : "")} onClick={() => setTpl(t.key)}>
                <b>{t.name}</b>
                <span>{t.desc}</span>
              </button>
            ))}
          </div>
        )}

        <h3><i>3</i> Adı <span className="muted small">(boş bırakırsan otomatik)</span></h3>
        <div className="nhfoot">
          <input placeholder="örn. Köy evi 1" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") next(); }} aria-label="Evin adı" />
          <button className="primary nhgo" onClick={next} disabled={busy || onlyRupca(start)}>
            {busy ? "Oluşturuluyor…" : start === "quick" || start === "rooms" ? "İleri ▶" : "✅ Oluştur ve aç"}
          </button>
        </div>
        {err && <div className="err">{err}</div>}
      </div>
    </div>
  );
}
