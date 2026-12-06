"use client";
import { useEffect, useState } from "react";
import type { FullData } from "@/lib/types";

type Act = "plot" | "wall" | "door" | "window" | "room" | "stair" | "balcony" | "roof" | "furn" | "env" | "3d" | "report";
type St = { saw3d: boolean; sawRep: boolean; seen: string[] };
type Step = { title: string; text: string | ((f: FullData) => string); btn: string; act: Act; done: (f: FullData, s: St) => boolean };
const cnt = (f: FullData, k: "door" | "window") => f.floors.reduce((a, l) => a + l.openings.filter((o) => o.kind === k).length, 0);

const STEPS: Step[] = [
  { title: "1. Şimdi arsanı çiz", text: "Arsa aracıyla arsanın köşelerine sırayla dokun. İlk noktaya tekrar dokunarak kapat.", btn: "Arsa aracını seç", act: "plot", done: (f) => f.plot.closed },
  { title: "2. Şimdi duvarları çiz", text: "Duvar aracıyla evin köşelerine sırayla dokun. En sonda ilk noktaya dokunup kapat.", btn: "Duvar aracını seç", act: "wall", done: (f) => f.floors.some((l) => l.walls.length >= 4) },
  { title: "3. Şimdi kapı ekle", text: (f) => `Dış giriş kapısı için bir dış duvara dokun. Şu an ${cnt(f, "door")} kapı var.`, btn: "Kapı aracını seç", act: "door", done: (f) => cnt(f, "door") > 0 },
  { title: "4. Şimdi pencere ekle", text: (f) => `Odaların dış duvarlarına dokun, her odaya en az bir pencere. Şu an ${cnt(f, "window")} pencere var.`, btn: "Pencere aracını seç", act: "window", done: (f) => cnt(f, "window") >= 2 },
  { title: "5. Şimdi oda adlarını ver", text: "Oda aracıyla kapalı bir alanın içine dokun; alan otomatik hesaplanır, adını seçersin.", btn: "Oda aracını seç", act: "room", done: (f) => f.floors.some((l) => l.rooms.length > 0) },
  { title: "6. Merdiven (2 katlıysa)", text: "Üst kata çıkacaksan merdiven aracını seç ve plana dokun. Tek katlıysa Atla.", btn: "Merdiven aracını seç", act: "stair", done: (f, s) => f.floors.some((l) => l.stairs.length > 0) || s.seen.includes("stair") },
  { title: "7. Balkon / veranda", text: "İstersen balkon aracıyla bir dış duvara dokun. İstemiyorsan Atla.", btn: "Balkon aracını seç", act: "balcony", done: (f, s) => s.seen.includes("balcony") },
  { title: "8. Şimdi çatıyı seç", text: "Çatı aracında çatı türünü (beşik, kırma…) ve eğimi seç.", btn: "Çatı aracını seç", act: "roof", done: (f, s) => s.seen.includes("roof") },
  { title: "9. Şimdi eşya yerleştir", text: "Eşya aracını seç, listeden bir eşya al, plana dokun.", btn: "Eşya aracını seç", act: "furn", done: (f) => f.floors.some((l) => l.items.length > 0) },
  { title: "10. Hobi yeri, garaj, çevre", text: "Çevre aracında (veya ana panelde) hobi yeri, garaj, ağaç ve yol ekleyebilirsin.", btn: "Çevre aracını seç", act: "env", done: (f, s) => s.seen.includes("env") },
  { title: "11. 3D'de gör", text: "Evini 3D görüntüle, içine girip gez, renk ve malzeme seç.", btn: "3D görünüme geç", act: "3d", done: (_f, s) => s.saw3d },
  { title: "12. Rapor al", text: "Alanları, malzeme miktarlarını gör ve PDF indir.", btn: "Raporu aç", act: "report", done: (_f, s) => s.sawRep },
];

export default function Guide({ full, is3d, tool, onAct, onHint, forceOpen, onForceDone }: { full: FullData; is3d: boolean; tool: string; onAct: (a: Act) => void; onHint?: (t: string | null) => void; forceOpen: boolean; onForceDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [saw3d, setSaw3d] = useState(false);
  const [sawRep, setSawRep] = useState(false);
  const [seen, setSeen] = useState<string[]>([]);
  useEffect(() => { setSeen((a) => (a.includes(tool) ? a : [...a, tool])); }, [tool]);

  useEffect(() => {
    let off = false;
    try {
      off = localStorage.getItem("kte_guide") === "off";
    } catch {
      /* yok say */
    }
    const empty = !full.plot.closed || !full.floors.some((l) => l.walls.length > 0);
    setOpen(!off && empty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (is3d) setSaw3d(true);
  }, [is3d]);
  useEffect(() => {
    if (forceOpen) {
      setOpen(true);
      setSkipped([]);
      onForceDone();
    }
  }, [forceOpen, onForceDone]);

  const st: St = { saw3d, sawRep, seen };
  const idx = open ? STEPS.findIndex((s, i) => !s.done(full, st) && !skipped.includes(i)) : -1;
  const hint = open && idx >= 0 ? STEPS[idx].act : null;
  useEffect(() => { onHint?.(hint); }, [hint]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem("kte_guide", "off");
    } catch {
      /* yok say */
    }
  };
  if (idx < 0)
    return (
      <div className="guide">
        <div className="gtxt">
          <b>🎉 Tüm adımlar tamam.</b> İstediğin zaman değişiklik yapmaya devam edebilirsin.
        </div>
        <button onClick={close}>Kapat</button>
      </div>
    );
  const s = STEPS[idx];
  return (
    <div className="guide">
      <div className="gtxt">
        <b>{s.title}</b>
        <span>{typeof s.text === "function" ? s.text(full) : s.text}</span>
      </div>
      <div className="gbtn">
        <button
          className="go"
          onClick={() => {
            if (s.act === "report") setSawRep(true);
            onAct(s.act);
          }}
        >
          {s.btn}
        </button>
        <button onClick={() => setSkipped((a) => [...a, idx])}>Atla</button>
        <button onClick={close} aria-label="Yönlendirmeyi kapat">✕</button>
      </div>
      <div className="gdots">
        {STEPS.map((x, i) => (
          <i key={i} className={i === idx ? "cur" : x.done(full, st) ? "ok" : skipped.includes(i) ? "sk" : ""} />
        ))}
      </div>
    </div>
  );
}
