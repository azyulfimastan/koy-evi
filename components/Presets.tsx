"use client";
import { useMemo, useState } from "react";
import { PRESETS, buildPreset, type PresetDef } from "@/lib/presets";
import { planSvg } from "@/lib/planSvg";

/** 10 hazır tasarım: kart seç → sihirbazda aç, serbest düzenle */
export default function Presets({ onBack, onClose, onPick }: { onBack: () => void; onClose: () => void; onPick: (p: PresetDef) => void }) {
  const [fl, setFl] = useState(0);
  const thumbs = useMemo(
    () => PRESETS.map((p) => { const f = buildPreset(p, { rupca: false, w: 30, d: 40 }).full; return [planSvg(f, 0, 300, 220), planSvg(f, 1, 300, 220)]; }),
    [],
  );
  return (
    <div className="sumroot" role="dialog" aria-label="Hazır tasarımlar">
      <div className="sumbox phbox">
        <div className="nhhead">
          <h2>🏠 Hazır tasarımlar</h2>
          <button onClick={onClose} aria-label="Kapat">✕</button>
        </div>
        <p className="muted small">10 seçilmiş tasarım: hepsi 2 katlı, her katta salon-mutfak + 3 yatak odası, ayrı banyo ve WC, ebeveyn banyosu, üst katta balkon. Tasarım 1: ortada büyük hol, girişin üstünde uzun balkon. Diğerlerinde çatı, dış görünüm, sundurma ve çıkıntılar değişir. Birini seç, sihirbazda değiştir.</p>
        <div className="phbar">
          <button onClick={onBack}>◀ Geri</button>
          <span className="phseg">
            <button className={fl === 0 ? "on" : ""} onClick={() => setFl(0)}>Zemin kat</button>
            <button className={fl === 1 ? "on" : ""} onClick={() => setFl(1)}>1. kat</button>
          </span>
        </div>
        <div className="phgrid">
          {PRESETS.map((p, i) => (
            <button key={p.id} className="phcard" onClick={() => onPick(p)} aria-label={`${p.name}: ${p.ext}`}>
              <div className="phsvg" dangerouslySetInnerHTML={{ __html: thumbs[i][fl] }} />
              <b>{p.name} · {p.ext}</b>
              <span>Odalar: {p.combo}</span>
              <span className="muted">{p.desc}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
