"use client";
import { useState } from "react";
import type { Floor } from "@/lib/types";
import { moveRoom, neighborRoom, resizeRoom, roomBox, standalone, swapRooms, type Side } from "@/lib/roomOps";

type RF = Pick<Floor, "walls" | "rooms" | "items" | "stairs" | "openings">;

const fm = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
const num = (v: string) => parseFloat(v.replace(",", "."));

/** Seçili odanın ölçüsü ve yeri: 2D ve 3D'de aynı panel */
export default function RoomEdit({ fl, roomId, onApply, drag, onDrag }: {
  fl: RF;
  roomId: string;
  onApply: (fn: <T extends RF>(f: T) => T, note?: string) => void;
  drag?: boolean;
  onDrag?: () => void;
}) {
  const [ax, setAx] = useState<"l" | "r">("l");
  const [ay, setAy] = useState<"t" | "b">("t");
  const [step, setStep] = useState(0.5);
  const rb = roomBox(fl, roomId);
  if (!rb || !rb.rect) return <div className="muted small">Ölçü ve yer değiştirme için oda kapalı ve dikdörtgen olmalı. Duvarı sürükleyerek değiştirebilirsin.</div>;
  const W = rb.x1 - rb.x0, D = rb.y1 - rb.y0;
  const free = standalone(fl, roomId);
  const name = (id: string | null) => fl.rooms.find((r) => r.id === id)?.name ?? "";
  const size = (w: number, d: number) => { if (isFinite(w) && isFinite(d) && w > 0 && d > 0) onApply((f) => resizeRoom(f, roomId, w, d, ax, ay)); };
  const go = (dir: Side) => {
    if (free) {
      const dx = dir === "l" ? -step : dir === "r" ? step : 0, dy = dir === "t" ? -step : dir === "b" ? step : 0;
      onApply((f) => moveRoom(f, roomId, dx, dy));
      return;
    }
    const nb = neighborRoom(fl, roomId, dir);
    if (nb) onApply((f) => swapRooms(f, roomId, nb), `${name(roomId)} ↔ ${name(nb)} yer değiştirdi.`);
  };
  const dirs: [Side, string, string][] = [["l", "◀", "Sola"], ["t", "▲", "Yukarı"], ["b", "▼", "Aşağı"], ["r", "▶", "Sağa"]];
  return (
    <div className="rmpanel">
      <b>📐 Oda ölçüsü (iç, m)</b>
      <div className="row">
        <label>En <input key={"w" + fm(W)} defaultValue={fm(W)} inputMode="decimal" onBlur={(e) => size(num(e.target.value), D)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
        <label>Boy <input key={"d" + fm(D)} defaultValue={fm(D)} inputMode="decimal" onBlur={(e) => size(W, num(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
        <span className="muted small">= {fm(W * D)} m²</span>
      </div>
      <div className="rmfix">
        <span className="muted small">Kayan kenar:</span>
        <button className={ax === "l" ? "on" : ""} onClick={() => setAx("l")} title="Sol sabit, sağ duvar kayar">Sağ</button>
        <button className={ax === "r" ? "on" : ""} onClick={() => setAx("r")} title="Sağ sabit, sol duvar kayar">Sol</button>
        <button className={ay === "t" ? "on" : ""} onClick={() => setAy("t")} title="Üst sabit, alt duvar kayar">Alt</button>
        <button className={ay === "b" ? "on" : ""} onClick={() => setAy("b")} title="Alt sabit, üst duvar kayar">Üst</button>
      </div>
      {!free && <span className="muted small">Yandaki oda buna göre büyür ya da küçülür.</span>}
      <b>✋ {free ? "Yerini değiştir" : "Yanındaki odayla yer değiştir"}</b>
      <div className="rmpad">
        {dirs.map(([d, ic, lb]) => {
          const nb = free ? null : neighborRoom(fl, roomId, d);
          return (
            <button key={d} onClick={() => go(d)} disabled={!free && !nb} aria-label={lb} title={free ? lb : nb ? `${name(nb)} ile yer değiştir` : "Bu yönde bitişik oda yok"}>{ic}</button>
          );
        })}
        {free && (
          <select value={step} onChange={(e) => setStep(parseFloat(e.target.value))} aria-label="Adım">
            <option value={0.1}>10 cm</option><option value={0.5}>50 cm</option><option value={1}>1 m</option>
          </select>
        )}
      </div>
      {onDrag && <button className={drag ? "on" : ""} onClick={onDrag}>{drag ? (free ? "✓ Sürükleme açık: odayı tutup çek" : "✓ Sürükleme açık: başka odanın üstüne bırak") : "✋ Sürükleyerek taşı"}</button>}
      {!free && <span className="muted small">İpucu: ara duvarı tutup çekerek de odaları büyütüp küçültebilirsin.</span>}
    </div>
  );
}
