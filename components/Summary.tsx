"use client";
import { useEffect, useMemo, useState } from "react";
import { summarize } from "@/lib/summary";
import { planSvg } from "@/lib/planSvg";
import FamilyVotes from "./FamilyVotes";
import { fmt } from "@/lib/geo";

type Proj = { id: string; name: string; data: unknown; thumb?: string };

/** Tek alternatifin aile özeti: 3D resim, planlar, rakamlar, aile oyları, yazdırma */
export default function Summary({ id, onClose }: { id: string; onClose: () => void }) {
  const [p, setP] = useState<Proj | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/projects/" + id)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setP)
      .catch(() => setErr("Ev yüklenemedi."));
  }, [id]);

  const calc = useMemo(() => (p ? summarize(p.data) : null), [p]);

  if (err) return <div className="sumroot"><div className="sumbox"><p className="err">{err}</p><button onClick={onClose}>Kapat</button></div></div>;
  if (!p || !calc) return <div className="sumroot"><div className="sumbox muted">Yükleniyor…</div></div>;
  const { full, sum } = calc;
  const votes = full.family?.votes ?? [];
  const row = (k: string, v: string) => <tr><td>{k}</td><td className="rq">{v}</td></tr>;

  return (
    <div className="sumroot" role="dialog" aria-label="Aile özeti">
      <div className="sumbox">
        <div className="sumbar noprint">
          <b>📄 Aile özeti</b>
          <button className="go" onClick={() => window.print()}>🖨 Yazdır / PDF</button>
          <button onClick={onClose}>✕ Kapat</button>
        </div>
        <h2>{p.name}</h2>
        {p.thumb && /* eslint-disable-next-line @next/next/no-img-element */ <img className="sumthumb" src={p.thumb} alt="3D görünüm" />}
        <table className="rtab">
          <tbody>
            {row("Kat sayısı", String(sum.floors))}
            {row("Oda sayısı", `${sum.rooms} (yatak odası ${sum.bedrooms}, banyo ${sum.baths})`)}
            {row("Toplam oda alanı", `${fmt(sum.roomArea, 1)} m²`)}
            {row("Zemin kat alanı", `${fmt(sum.groundArea, 1)} m²`)}
            {sum.plotArea != null && row("Arsa", `${fmt(sum.plotArea, 0)} m²`)}
            {row("Balkon", String(sum.balconies))}
            {row("Çatı", sum.roof)}
            {row("Maliyet tahmini", sum.pricedLines ? `${fmt(sum.cost, 0)} ${sum.cur} (${sum.pricedLines} kalem)` : "Fiyat girilmemiş (Rapor ekranında)")}
          </tbody>
        </table>
        {full.floors.map((fl, i) => (
          <div key={fl.id} className="sumplan">
            <h4>{fl.name}</h4>
            <div dangerouslySetInnerHTML={{ __html: planSvg(full, i) }} />
          </div>
        ))}
        <h3>👨‍👩‍👧 Aile görüşü{sum.avg != null && <span className="avg"> · ortalama {fmt(sum.avg, 1)} / 5 ({sum.votes} kişi)</span>}</h3>
        <FamilyVotes id={id} votes={votes} onVotes={(v) => setP((q) => (q ? { ...q, data: { ...(q.data as object), family: { votes: v } } } : q))} />
      </div>
    </div>
  );
}
