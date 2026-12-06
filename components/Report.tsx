"use client";
import { useMemo, useState } from "react";
import type { FullData } from "@/lib/types";
import { computeReport } from "@/lib/quantities";
import { makePdf } from "@/lib/report";
import { fmt } from "@/lib/geo";

export default function Report({ full, name, onClose, onPrices }: { full: FullData; name: string; onClose: () => void; onPrices?: (p: Record<string, number>, cur: "TL" | "€") => void }) {
  const [prices, setPrices] = useState<Record<string, number>>(full.prices ?? {});
  const [cur, setCur] = useState<"TL" | "€">(full.cur ?? "TL");
  const rep = useMemo(() => computeReport(full), [full]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const pdf = async () => {
    setBusy(true);
    setErr("");
    try {
      const blob = await makePdf(full, name || "Köy evi");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${(name || "koy-evi").replace(/[^\p{L}\p{N}]+/gu, "-")}-rapor.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {
      setErr("PDF oluşturulamadı: " + (e instanceof Error ? e.message : String(e)));
    }
    setBusy(false);
  };

  const key = (r: { name: string; unit: string }) => `${r.name}|${r.unit}`;
  const priced = [...rep.lines, ...rep.rough, ...rep.openings, ...rep.items];
  const total = priced.reduce((t, r) => t + r.qty * (prices[key(r)] || 0), 0);
  const setPrice = (r: { name: string; unit: string }, v: number) => {
    const next = { ...prices, [key(r)]: v };
    if (!(v > 0)) delete next[key(r)];
    setPrices(next);
    onPrices?.(next, cur);
  };
  const tbl = (head: string, rows: { name: string; qty: number; unit: string; note?: string }[]) =>
    rows.length ? (
      <section className="rsec">
        <h3>{head}</h3>
        <table className="rtab">
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  {r.name}
                  {r.note && <div className="rnote">{r.note}</div>}
                </td>
                <td className="rq">
                  {fmt(r.qty, Number.isInteger(r.qty) ? 0 : 2)} {r.unit}
                  <div className="rprice">
                    <input inputMode="decimal" placeholder={cur + "/birim"} aria-label={"Birim fiyat: " + r.name} defaultValue={prices[key(r)] ? String(prices[key(r)]).replace(".", ",") : ""} onBlur={(e) => setPrice(r, parseFloat(e.target.value.replace(",", ".")) || 0)} />
                    {prices[key(r)] > 0 && <span>= {fmt(r.qty * prices[key(r)], 0)} {cur}</span>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    ) : null;

  return (
    <div className="rpt">
      <div className="rbar">
        <b>Rapor ve malzeme</b>
        <button className="rpdf" onClick={pdf} disabled={busy}>
          {busy ? "Hazırlanıyor…" : "⬇ PDF indir"}
        </button>
        <button onClick={onClose}>✕ Kapat</button>
      </div>
      <div className="rbody">
        {err && <p className="rerr">{err}</p>}
          <div className="curpick" role="radiogroup" aria-label="Para birimi">
            Fiyatların para birimi:
            {(["TL", "€"] as const).map((c) => (
              <button key={c} role="radio" aria-checked={cur === c} className={cur === c ? "on" : ""} onClick={() => { setCur(c); onPrices?.(prices, c); }}>{c === "€" ? "€ (Bulgaristan)" : "TL"}</button>
            ))}
          </div>
        <section className="rsec">
          <h3>Özet</h3>
          <table className="rtab">
            <tbody>
              {rep.plotArea != null && (
                <tr><td>Arsa alanı</td><td className="rq">{fmt(rep.plotArea, 1)} m²</td></tr>
              )}
              <tr><td>Zemin kat oda alanı</td><td className="rq">{fmt(rep.footprint, 1)} m²</td></tr>
              <tr><td>Tüm katlarda oda alanı</td><td className="rq">{fmt(rep.totalArea, 1)} m²</td></tr>
              <tr><td>Kat sayısı</td><td className="rq">{full.floors.length}</td></tr>
            </tbody>
          </table>
        </section>
        {rep.rooms.length > 0 && (
          <section className="rsec">
            <h3>Odalar</h3>
            <table className="rtab">
              <tbody>
                {rep.rooms.map((r, i) => (
                  <tr key={i}>
                    <td>
                      {r.name}
                      <div className="rnote">{r.floor}</div>
                    </td>
                    <td className="rq">{fmt(r.area, 2)} m²</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {tbl("Malzeme miktarı (yaklaşık)", rep.lines)}
        {tbl("Kaba yapı ve tesisat (tahmini)", rep.rough)}
        {tbl("Kapı ve pencereler", rep.openings)}
        {tbl("Eşyalar", rep.items)}
        <section className="rsec">
          <h3>Maliyet tahmini</h3>
          <table className="rtab"><tbody><tr><td>Fiyat girilen kalemlerin toplamı</td><td className="rq"><b>{fmt(total, 0)} {cur}</b></td></tr></tbody></table>
          <p className="rnote">Her kalemin altındaki kutuya birim fiyatı ({cur}) yaz. Para birimini değiştirmek rakamları çevirmez, sadece etiketi değiştirir. Programda hazır fiyat yoktur; ustadan/mağazadan aldığın fiyatı gir.</p>
        </section>
        <p className="rnote">Miktarlar plandan otomatik hesaplanır ve yaklaşıktır; fire payı %{rep.waste * 100} eklenmiştir.</p>
      </div>
    </div>
  );
}
