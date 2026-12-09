"use client";
import { useState } from "react";
import QuickHouse from "./QuickHouse";
import Wizard from "./Wizard";
import Presets from "./Presets";
import type { PresetDef } from "@/lib/presets";
import { emptyOurs } from "@/lib/templates";
import { getWho } from "@/lib/who";
import type { FullData } from "@/lib/types";

/** Rupça arsasında yollar, komşular ve ağaçlar da gelsin */
export const rupcaFinish = (tri: boolean) => (f: FullData): FullData => ({ ...f, env: { ...f.env, objs: [...emptyOurs(tri).env.objs, ...f.env.objs] } });

type Start = "quick" | "rooms" | "empty" | "presets";

/** Tek yeni ev penceresi: 1) arsa  2) nereden başlayalım  3) seçilen yolun ayarları → oluştur */
export default function NewHouse({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [rupca, setRupca] = useState(true);
  const [tri, setTri] = useState(false);
  const [pw, setPw] = useState("30");
  const [pd, setPd] = useState("40");
  const [start, setStart] = useState<Start>("presets");
  const [go, setGo] = useState<Start | null>(null);
  const [pre, setPre] = useState<PresetDef | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const num = (v: string, def: number) => { const n = parseFloat(v.replace(",", ".")); return isFinite(n) && n >= 6 && n <= 300 ? n : def; };
  const onlyRupca = (k: Start) => !rupca && k === "quick";

  async function post(nm: string, data: unknown) {
    setBusy(true);
    setErr("");
    const r = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() || nm, data, by: getWho() || undefined }) });
    setBusy(false);
    if (!r.ok) { const j = (await r.json().catch(() => ({}))) as { error?: string }; return setErr(j.error === "depo-askida" ? "Ev oluşturulamadı: kayıt deposu (Vercel Blob) askıya alınmış. Vercel hesabındaki depoyu yeniden etkinleştirmek gerekiyor." : "Ev oluşturulamadı, tekrar dene."); }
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
    setGo(start);
  }

  if (go === "quick") return <QuickHouse tri={tri} initName={name} onBack={() => setGo(null)} onClose={onClose} onCreated={onCreated} />;
  if (go === "presets" && !pre) return <Presets onBack={() => setGo(null)} onClose={onClose} onPick={setPre} />;
  if (go === "rooms" || (go === "presets" && pre))
    return (
      <Wizard onClose={onClose} onCreated={onCreated}
        embed={{
          name, onBack: () => { if (go === "presets") setPre(null); else setGo(null); }, preset: go === "presets" ? pre ?? undefined : undefined,
          plot: rupca ? { rupca: true, tri } : { rupca: false, w: num(pw, 30), d: num(pd, 40) },
          finish: rupca ? rupcaFinish(tri) : undefined,
        }} />
    );

  const cards: [Start, string, string][] = [
    ["presets", "🏠 Hazır tasarımlar (10)", "2 kat, her katta salon + 3 yatak odası, sundurma, bahçe ve ekler. 10 seçilmiş tasarım; birini seç, sonra değiştir."],
    ["rooms", "📐 Oda oda ben söyleyeyim", "Kat, oda, m², şekil, balkon, çatı ve dış görünüm: hepsi tek yerde. Sonra serbest düzenle."],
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
        <div className="nhrow sub">
          <span>🗺 <b>Rupça arsamız</b> · Üstteki 176 m² üçgen dahil mi?</span>
          <button className={!tri ? "on" : ""} onClick={() => setTri(false)}>Hayır · 1618 m²</button>
          <button className={tri ? "on" : ""} onClick={() => setTri(true)}>Evet · 1794 m²</button>
        </div>

        <h3><i>2</i> Nereden başlayalım?</h3>
        <div className="nhcards">
          {cards.map(([k, t, d]) => (
            <button key={k} className={"nhcard" + (start === k ? " on" : "")} disabled={onlyRupca(k)} onClick={() => setStart(k)}>
              <b>{t}{k === "presets" && <em>önerilen</em>}</b>
              <span>{onlyRupca(k) ? "Yalnızca Rupça arsası için." : d}</span>
            </button>
          ))}
        </div>
        <h3><i>3</i> Adı <span className="muted small">(boş bırakırsan otomatik)</span></h3>
        <div className="nhfoot">
          <input placeholder="örn. Köy evi 1" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") next(); }} aria-label="Evin adı" />
          <button className="primary nhgo" onClick={next} disabled={busy || onlyRupca(start)}>
            {busy ? "Oluşturuluyor…" : start === "quick" || start === "rooms" || start === "presets" ? "İleri ▶" : "✅ Oluştur ve aç"}
          </button>
        </div>
        {err && <div className="err">{err}</div>}
      </div>
    </div>
  );
}
