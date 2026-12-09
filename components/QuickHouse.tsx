"use client";
import dynamic from "next/dynamic";
import { useDeferredValue, useMemo, useState } from "react";
import { QUICK_DEFAULT, quickHouse, quickName, type QuickOpts } from "@/lib/quickHouse";
import type { V3 } from "@/lib/scene3d";
import { getWho } from "@/lib/who";
import { rasterize, regionAt } from "@/lib/rooms";

const View3D = dynamic(() => import("./View3D"), { ssr: false, loading: () => <div className="wz3load">3D hazırlanıyor…</div> });
const V3_ALL: V3 = { floors: "all", roof: true, items: true, sec: "none" };

type Row<K extends keyof QuickOpts> = { k: K; title: string; hint?: string; opts: [QuickOpts[K], string, string?][] };
const ROWS: Row<keyof QuickOpts>[] = [
  { k: "plan", title: "Ev düzeni", opts: [["tekev", "🏡 Tek ev", "alt kat yaşam, üst kat yatak odaları"], ["daire", "🏢 2 ayrı daire", "her kat tam bir daire"]] },
  { k: "beds", title: "Yatak odası (üst kat)", opts: [[2, "2"], [3, "3"], [4, "4"], [5, "5"]] },
  { k: "shape", title: "Ev şekli", opts: [["rect", "▭ Dikdörtgen", "14 × 10,5 m"], ["square", "◻ Kare", "12 × 12 m"], ["L", "⌐ L şekilli", "yan kanatlı"]] },
  { k: "struct", title: "Yan yapı", opts: [["sundurma", "☂ Sundurma"], ["kisbahcesi", "🪟 Kış bahçesi"], ["caybahcesi", "🍵 Çay bahçesi"], ["garaj", "🚗 Ev içinde garaj"], ["ayrigaraj", "🚗 Ayrı garaj"]] },
  { k: "stairs", title: "Üst kata merdiven", opts: [["in", "🏠 İçeride"], ["out", "🌳 Dışarıda", "her kat ayrı daire gibi"]] },
  { k: "plinth", title: "Ev yerden yükseklik", opts: [[0, "Yok"], [0.45, "45 cm"], [0.9, "90 cm"], [1.2, "1,2 m"]] },
  { k: "porch", title: "Giriş verandası", opts: [[false, "Yok"], [true, "🏡 Sütunlu veranda + oturma alanı"]] },
  { k: "look", title: "Dış görünüm", opts: [["ustahsap", "Modern: krem + üst kat ahşap"], ["modern", "Modern: krem + ahşap vurgu"], ["koyu", "Koyu ahşap + gri"], ["tas", "Taş kaide + açık sıva"], ["koy", "Klasik köy (kiremit)"]] },
  { k: "roof", title: "Çatı", opts: [["hip", "Kırma"], ["gable", "Beşik"], ["flat", "Düz (teras)"]] },
  { k: "windows", title: "Pencereler", opts: [["modern", "Modern tek cam"], ["roller", "Kepenkli"], ["panjur", "Ahşap panjurlu"], ["classic", "Klasik bölmeli"]] },
  { k: "rail", title: "Balkon", opts: [["glass", "Çerçevesiz cam"], ["concglass", "Beton + cam"], ["hbar", "Yatay çubuk"], ["wood", "Ahşap lamel"], ["solid", "Dolu beton"]] },
  { k: "fence", title: "Arsa çiti", opts: [["lama", "Modern lama"], ["panel", "Yeşil panel"], ["kafes", "Siyah kafes"], ["tas", "Taş duvar"], ["tahta", "Ahşap"]] },
  { k: "gate", title: "Giriş kapısı", opts: [["surgulu", "Elektrikli sürgülü"], ["cift", "Elektrikli çift kanat"], ["normal", "Normal"]] },
];

export default function QuickHouse({ onClose, onCreated, tri, initName, onBack }: { onClose: () => void; onCreated: (id: string) => void; tri?: boolean; initName?: string; /** Yeni ev penceresinden: ad ve üçgen orada seçildi */ onBack?: () => void }) {
  const [o, setO] = useState<QuickOpts>({ ...QUICK_DEFAULT, tri: !!tri });
  const [name, setName] = useState(initName ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const d = useDeferredValue(o);
  const full = useMemo(() => quickHouse(d), [d]);
  const set = <K extends keyof QuickOpts>(k: K, v: QuickOpts[K]) => setO((x) => ({ ...x, [k]: v }));
  /** kattaki odaların net alanı (sundurma / kış bahçesi / garaj hariç) */
  const area = (i: number) => {
    const fl = full.floors[i];
    if (!fl) return 0;
    const ras = rasterize(fl.walls);
    return fl.rooms.filter((r) => !/sundurma|bahçe|garaj/i.test(r.name)).reduce((a, r) => { const g = regionAt(ras, r.seed); return a + (g && !g.open ? g.area : 0); }, 0);
  };

  async function create() {
    setBusy(true);
    setErr("");
    const r = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() || quickName(o), data: quickHouse(o), by: getWho() || undefined }) });
    setBusy(false);
    if (!r.ok) { const j = (await r.json().catch(() => ({}))) as { error?: string }; return setErr(j.error === "depo-askida" ? "Ev oluşturulamadı: kayıt deposu (Vercel Blob) askıya alınmış. Vercel hesabındaki depoyu yeniden etkinleştirmek gerekiyor." : "Ev oluşturulamadı, tekrar dene."); }
    const p = await r.json();
    onCreated(p.id);
  }

  return (
    <div className="wiz qh" role="dialog" aria-label="Hızlı ev">
      <div className="wzbar">
        {onBack && <button onClick={onBack}>◀ Geri</button>}
        <b>{onBack ? "➕ Yeni ev · ⚡ Hızlı ev" : "⚡ Hızlı ev — bizim arsaya, 1 dakikada"}</b>
        <button onClick={onClose}>✕ Kapat</button>
      </div>
      <div className="wzbody">
        <div className="wzprev">
          <div className="wztabs">
            <span className="qhinfo">{o.plan === "tekev" ? `${o.beds} yatak odalı tek ev` : "2 ayrı daire"} · odalar: zemin ~{Math.round(area(0))} m² · üst ~{Math.round(area(1))} m² net · odalar adlı ve eşyalı · çelik giriş kapısı</span>
          </div>
          <div className="wzview">
            <View3D full={full} fi={0} v3={V3_ALL} name="Hızlı ev" walk={null} pan={false} sel={null} onPick={() => {}} onExit={() => {}} />
          </div>
        </div>
        <div className="wzform qhform">
          <div className="qhtop">
            {!onBack && <input className="wname" placeholder={quickName(o) + " (ad yazmazsan bu)"} value={name} onChange={(e) => setName(e.target.value)} aria-label="Evin adı" />}
            <button className="go" onClick={create} disabled={busy}>{busy ? "Oluşturuluyor…" : "✅ Evi oluştur ve 3D aç"}</button>
          </div>
          {err && <div className="err">{err}</div>}
          {ROWS.filter((row) => !(o.plan === "daire" && row.k === "beds") && !(o.plan === "tekev" && row.k === "stairs")).map((row) => (
            <div key={row.k} className="qhrow">
              <h4>{row.title}</h4>
              <div className="wzchips">
                {row.opts.map(([v, l, sub]) => (
                  <button key={String(v)} className={o[row.k] === v ? "on" : ""} onClick={() => set(row.k, v)} title={sub}>
                    {l}{sub && <small>{sub}</small>}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="qhrow">
            <h4>Diğer</h4>
            <label className="wchk"><input type="checkbox" checked={o.cantilever > 0} onChange={(e) => set("cantilever", e.target.checked ? 0.6 : 0)} /> Üst kat 60 cm çıkmalı (modern görünümlerde)</label>
            {!onBack && <label className="wchk"><input type="checkbox" checked={o.tri} onChange={(e) => set("tri", e.target.checked)} /> Arsanın üstündeki ~176 m² üçgen de bizim</label>}
            <label className="wchk"><input type="checkbox" checked={o.furnish} onChange={(e) => set("furnish", e.target.checked)} /> Odaları eşyala (parke, fayans, mutfak dolapları…)</label>
          </div>
          <p className="muted small">Sonra 3D'de: duvara sağ tıkla → kapı/pencere ekle, cepheyi çıkar; odaya sağ tıkla → adını değiştir, eşyala, odaya gir.</p>
        </div>
      </div>
    </div>
  );
}
