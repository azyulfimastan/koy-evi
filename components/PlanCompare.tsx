"use client";
import { useEffect, useMemo, useState } from "react";
import View3D, { type Preset } from "./View3D";
import type { FullData } from "@/lib/types";
import { floorBases, totalHeight, type V3 } from "@/lib/scene3d";
import { rasterize, regionAt } from "@/lib/rooms";
import { mainWalls } from "@/lib/roomOps";

type Row = { floor: string; name: string; before: number | null; after: number | null };

/** Her kattaki odaların alanı: önce / şimdi */
function roomDiff(a: FullData, b: FullData): Row[] {
  const out: Row[] = [];
  const area = (f: FullData, fi: number) => {
    const fl = f.floors[fi];
    const m = new Map<string, { name: string; a: number }>();
    if (!fl) return m;
    const ras = rasterize(fl.walls);
    for (const r of fl.rooms) {
      const g = regionAt(ras, r.seed);
      m.set(r.id, { name: r.name, a: g && !g.open ? g.area : NaN });
    }
    return m;
  };
  const n = Math.max(a.floors.length, b.floors.length);
  for (let i = 0; i < n; i++) {
    const A = area(a, i), B = area(b, i);
    const fname = (b.floors[i] ?? a.floors[i]).name;
    const ids = new Set([...A.keys(), ...B.keys()]);
    for (const id of ids) {
      const x = A.get(id), y = B.get(id);
      out.push({ floor: fname, name: y?.name ?? x!.name + " (silindi)", before: x ? x.a : null, after: y ? y.a : null });
    }
  }
  return out;
}

const f2 = (v: number | null) => (v === null ? "—" : isNaN(v) ? "açık" : v.toFixed(1).replace(".", ","));

/** 2D'de yapılan değişikliği 3D'de önce / şimdi yan yana, kesitle gösterir */
export default function PlanCompare({ before, after, fi, onClose, onRevert }: { before: FullData; after: FullData; fi: number; onClose: () => void; onRevert: () => void }) {
  const [sec, setSec] = useState<V3["sec"]>("h");
  const [k, setK] = useState(Math.min(fi, after.floors.length - 1));
  const [flip, setFlip] = useState(false);
  const bb = useMemo(() => {
    const pts = after.floors.flatMap((fl) => mainWalls(fl).flatMap((w) => [w.a, w.b]));
    if (!pts.length) return { x0: 0, x1: 10, y0: 0, y1: 10 };
    return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
  }, [after]);
  const bases = floorBases(after);
  const H = Math.max(0.5, totalHeight(after));
  const def = (s: V3["sec"]) => (s === "h" ? (bases[k] ?? 0) + 1.3 : s === "x" ? (bb.x0 + bb.x1) / 2 : (bb.y0 + bb.y1) / 2);
  const [pos, setPos] = useState(def("h"));
  const [cmd, setCmd] = useState<{ preset: Preset; n: number }>({ preset: "top", n: 1 });
  // sahne kurulunca evi tepeden kadrajla (ilk komut sahne hazır olmadan gelirse kaybolur)
  useEffect(() => {
    const ts = [900, 2500].map((ms) => window.setTimeout(() => setCmd((c) => ({ preset: c.preset, n: Date.now() })), ms));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, []);
  const v3: V3 = sec === "h" ? { floors: "upto", roof: false, items: true, sec } : sec === "none" ? { floors: "all", roof: true, items: true, sec } : { floors: "all", roof: false, items: true, sec };
  const rng: [number, number] = sec === "h" ? [0.1, H] : sec === "x" ? [bb.x0 - 0.5, bb.x1 + 0.5] : [bb.y0 - 0.5, bb.y1 + 0.5];
  const rows = useMemo(() => roomDiff(before, after), [before, after]);
  const chg = rows.filter((r) => r.before === null || r.after === null || Math.abs((r.after ?? 0) - (r.before ?? 0)) > 0.05);
  const pick = (s: V3["sec"]) => { setSec(s); setPos(def(s)); setCmd({ preset: s === "h" ? "top" : s === "x" ? "side" : s === "z" ? "front" : "corner", n: Date.now() }); };
  const noop = () => {};
  const view = (f: FullData, title: string, cls: string) => (
    <div className={"pcview " + cls}>
      <div className="pctag">{title}</div>
      <View3D full={f} fi={Math.min(k, f.floors.length - 1)} v3={v3} name={title} walk={null} pan={false} sel={null} onPick={noop} onExit={noop} secPos={pos} secFlip={flip} cmd={cmd} camKey={sec + "|" + k} />
    </div>
  );
  return (
    <div className="pcroot" role="dialog" aria-label="Önce ve şimdi karşılaştırma">
      <div className="pcbar">
        <b>🔍 Önce ↔ Şimdi</b>
        <div className="chips seg">
          {([["h", "Yatay kesit"], ["x", "Doğu–Batı"], ["z", "Kuzey–Güney"], ["none", "Bütün ev"]] as [V3["sec"], string][]).map(([s, l]) => (
            <button key={s} className={sec === s ? "on" : ""} onClick={() => pick(s)}>{l}</button>
          ))}
        </div>
        {sec === "h" && after.floors.length > 1 && (
          <div className="chips seg">
            {after.floors.map((fl, i) => <button key={fl.id} className={k === i ? "on" : ""} onClick={() => { setK(i); setPos((bases[i] ?? 0) + 1.3); setCmd({ preset: "top", n: Date.now() }); }}>{fl.name}</button>)}
          </div>
        )}
        {sec !== "none" && (
          <label className="rng pcrng">
            <span>Kesit yeri: <b>{pos.toFixed(2).replace(".", ",")} m</b></span>
            <input type="range" min={rng[0]} max={rng[1]} step={0.05} value={Math.min(rng[1], Math.max(rng[0], pos))} onChange={(e) => setPos(parseFloat(e.target.value))} aria-label="Kesit yeri" />
          </label>
        )}
        {(sec === "x" || sec === "z") && <button onClick={() => setFlip((v) => !v)}>⇄ Diğer taraf</button>}
        <span className="pcsp" />
        <button className="danger" onClick={() => { if (window.confirm("2D'de yaptığın değişiklikler geri alınacak, ev önceki hâline dönecek. Emin misin?")) onRevert(); }}>↶ Önceki hâle dön</button>
        <button className="primary" onClick={onClose}>✓ Şimdiki hâli tut</button>
      </div>
      <div className="pcviews">
        {view(before, "Önce", "pcold")}
        {view(after, "Şimdi", "pcnew")}
      </div>
      <div className="pcdiff">
        {chg.length ? (
          <table>
            <thead><tr><th>Kat</th><th>Oda</th><th>Önce m²</th><th>Şimdi m²</th><th>Fark</th></tr></thead>
            <tbody>
              {chg.map((r, i) => {
                const d = r.before !== null && r.after !== null && !isNaN(r.before) && !isNaN(r.after) ? r.after - r.before : null;
                return (
                  <tr key={i}>
                    <td>{r.floor}</td><td>{r.name}{r.before === null ? " (yeni)" : ""}</td><td>{f2(r.before)}</td><td>{f2(r.after)}</td>
                    <td className={d === null ? "" : d > 0 ? "up" : "down"}>{d === null ? "" : (d > 0 ? "+" : "") + d.toFixed(1).replace(".", ",")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <span className="muted small">Oda alanlarında fark yok (kapı, pencere, renk ya da yer değişmiş olabilir; görüntülerden bak).</span>
        )}
      </div>
    </div>
  );
}
