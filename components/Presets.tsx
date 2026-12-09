"use client";
import { useMemo, useState } from "react";
import { PRESETS, buildPreset, type PresetDef } from "@/lib/presets";
import { planSvg } from "@/lib/planSvg";

/** 123 hazır tasarım: kart seç → sihirbazda aç, serbest düzenle */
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
        <p className="muted small">1-100: 14 × 10 m, 2 kat, içten merdiven, her katta 10 × 4 salon-mutfak. Hepsinde her katta 3 oda, ayrı banyo ve WC, ebeveyn banyosu. İki dairenin girişi ayrı: merdiven girişin yanında, daire kapıları çelik. Üst katta 2 balkon. Çatı, dış görünüm, sundurma ve balkon boyu değişir; bazılarında L, T, U, Z şeklinde çıkıntılar ve üst katı alt kattan çıkıntılı (konsol) evler var. 101-110: iki daire, her kat 120 m² (3 oda + salon). 111-120: serbest tasarım, her kat 120-125 m². 121: bitmiş ev, arsa çiti, giriş kapıları, garaj (dıştan sürgülü otomatik kapı) ve hobi yeri hazır gelir. 122: ortada büyük hol, önde salon, sağ önde giriş holü ve U merdiven kovası (14 × 10 m). 123: 122'nin planı, girişin üstünde dışarı uzanan ahşap korkuluklu direkli balkon (girişe sundurma olur). Birini seç, sonra istediğin gibi değiştir.</p>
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
