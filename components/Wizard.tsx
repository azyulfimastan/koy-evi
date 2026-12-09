"use client";
import type { FullData } from "@/lib/types";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { planFrame, planSvg } from "@/lib/planSvg";
import { inRegion, rasterize, regionAt } from "@/lib/rooms";
import { RT, autoHouse, wizardSpec, floorName, generate, newId, shapePreset, type RoomType, type WBalcony, type WRoom, type WSpec, type WWing } from "@/lib/wizard";
import { dressRooms, furnishFloor } from "@/lib/furnish";
import { floorBases, type V3 } from "@/lib/scene3d";
import type { Pick3 } from "./View3D";
import { ROOM_PRESETS as RP2 } from "./WizEdit";
import { DOOR_STYLES, STEEL_DOORS, WIN_STYLES } from "@/lib/openingStyles";
import { ROOM_PRESETS, WizPlan, useWizEdit, type WTool } from "./WizEdit";

/** sihirbazın kaldığı yer (bu cihazda) */
const WKEY = "kte_wiz_v10";
export type Saved = { s: WSpec; step: number; sty?: unknown; ed?: FullData | null; draft?: { ed: FullData; key: string } | null; locked?: FullData | null };
/** ev oluşturulunca sihirbaz durumu saklanır; editörden "Sihirbaza dön" ile aynı ekrana dönülür */
export const WIZ_PROJ = (id: string) => `kte_wizproj_${id}`;
export type WizResume = { saved: Saved; plot: Embed["plot"]; name: string };
export const loadWizResume = (id: string): WizResume | null => { try { const v = localStorage.getItem(WIZ_PROJ(id)); return v ? (JSON.parse(v) as WizResume) : null; } catch { return null; } };
const loadW = (): Saved | null => { try { const v = localStorage.getItem(WKEY); return v ? (JSON.parse(v) as Saved) : null; } catch { return null; } };
import RoomEdit from "./editor/RoomEdit";
import { houseBox, scaleHouse } from "@/lib/houseSize";
import { styleHouse, type StyleOpts } from "@/lib/modernHouses";
import { addPorch } from "@/lib/quickHouse";
import { addAwning } from "@/lib/awning";
import { buildPreset, type PresetDef } from "@/lib/presets";
import { getWho } from "@/lib/who";
import ShopPanel from "./ShopPanel";
import { SITE0, SITE_COLORS, applySite, moveHouse, rewalkPath, type SiteSpec } from "@/lib/siteComplete";
import { FENCES, GATE_KINDS } from "@/lib/land";
import { GARAGE_LABEL, GARAGE_ROOFS, isCustomGarage, isGarage, isHobi, type GarageKind, type GarageRoof } from "@/lib/outb";

const f2 = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
const n2 = (v: string) => parseFloat(v.replace(",", "."));

const View3D = dynamic(() => import("./View3D"), { ssr: false, loading: () => <div className="wz3load">3D hazırlanıyor…</div> });
const V3_ALL: V3 = { floors: "all", roof: true, items: true, sec: "none" };
const SIDES = { S: "Ön (yol tarafı)", N: "Arka", E: "Sağ", W: "Sol" } as const;
const STEPS = ["Arsa ve kat", "Ev şekli", "Odalar", "Balkonlar", "Çatı ve görünüm", "Çit, garaj, hobi"];
/** serbest düzenlemeden gelen kilitli planda seçilebilen ilk adım (Çatı ve görünüm) */
const LOCK_FROM = 4;
/** Görünüm seçenekleri (eski "Hızlı ev"den) */
type Sty = { on: boolean; look: string; windows: StyleOpts["windows"]; rail: StyleOpts["rail"]; fence: StyleOpts["fence"]; gate: StyleOpts["gate"]; porch: "none" | "col" | "arch"; pfull: boolean; proof: "flat" | "shed"; pcols: number; pdeco: boolean; prail: "none" | "bars" | "x"; cafe: boolean; cafeOpen: boolean; cantilever: number; site: SiteSpec };
const STY0: Sty = { on: true, look: "ustahsap", windows: "modern", rail: "glass", fence: "lama", gate: "surgulu", porch: "arch", pfull: true, proof: "shed", pcols: 0, pdeco: true, prail: "bars", cafe: false, cafeOpen: true, cantilever: 0, site: SITE0 };
const STY_ROWS: { k: keyof Sty; t: string; o: [unknown, string][] }[] = [
  { k: "look", t: "Dış görünüm", o: [["ustahsap", "Modern: krem + üst kat ahşap"], ["modern", "Modern: krem + ahşap vurgu"], ["koyu", "Koyu ahşap + gri"], ["tas", "Taş kaide + açık sıva"], ["koy", "Klasik köy (kiremit)"]] },
  { k: "windows", t: "Pencereler", o: [["modern", "Modern tek cam"], ["roller", "Kepenkli"], ["panjur", "Ahşap panjurlu"], ["classic", "Klasik bölmeli"]] },
  { k: "rail", t: "Balkon korkuluğu", o: [["glass", "Çerçevesiz cam"], ["concglass", "Beton + cam"], ["hbar", "Yatay çubuk"], ["wood", "Ahşap lamel"], ["solid", "Dolu beton"]] },
  { k: "porch", t: "Giriş (veranda)", o: [["none", "Yok"], ["col", "🏛 Direkli"], ["arch", "⌒ Kemerli direkli"]] },
  { k: "pfull", t: "Giriş genişliği", o: [[false, "Kapı önü"], [true, "Boydan boya"]] },
  { k: "proof", t: "Giriş çatısı", o: [["flat", "Düz"], ["shed", "Eğimli"]] },
  { k: "prail", t: "Giriş korkuluğu (kapı önü açık)", o: [["none", "Yok"], ["bars", "▥ Dikey çıta"], ["x", "✕ Çapraz"]] },
  { k: "pdeco", t: "Giriş eşyaları", o: [[true, "🛋 Masa, sandalye, koltuk, puf, yastık"], [false, "Boş"]] },
  { k: "cafe", t: "☕ Kahve alanı (tente + masa)", o: [[false, "Yok"], [true, "Var"]] },
  { k: "cafeOpen", t: "Tente", o: [[true, "Açık"], [false, "Kapalı (manivela)"]] },
  { k: "fence", t: "Arsa çiti", o: [["lama", "Modern lama"], ["panel", "Yeşil panel"], ["kafes", "Siyah kafes"], ["tas", "Taş duvar"], ["tahta", "Ahşap"]] },
  { k: "gate", t: "Giriş kapısı", o: [["surgulu", "Elektrikli sürgülü"], ["cift", "Elektrikli çift kanat"], ["normal", "Normal"]] },
];
const SIDE_LABEL = { S: "Ön (yol tarafı)", N: "Arka", E: "Sağ", W: "Sol" } as const;
const SHAPES: [WSpec["shape"], string][] = [["rect", "▭ Dikdörtgen"], ["L", "L"], ["T", "T"], ["U", "U"], ["custom", "✏️ Kendi şeklim"]];

/** Arsa haritası: çit, ev, garaj ve hobi yeri; garaj/hobi yerini tutup sürükle, üstüne tıklayınca seçilir */
function SiteMap({ full, onMove, sel, onSel }: { full: FullData; onMove: (k: "garage" | "hobi", x: number, y: number) => void; sel: "garage" | "hobi" | null; onSel: (k: "garage" | "hobi" | null) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const pl = full.plot.points;
  if (!pl.length) return null;
  const hp = full.floors[0]?.walls ?? [];
  const xs = pl.map((p) => p.x), ys = pl.map((p) => p.y);
  const x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + 2, y0 = Math.min(...ys) - 2, y1 = Math.max(...ys) + 2;
  const objs = full.env.objs;
  const gar = objs.find((o) => isGarage(o) || isCustomGarage(o));
  const hob = objs.find(isHobi);
  const gates = objs.filter((o) => o.kind === "fence" && o.name.startsWith("Arsa giriş kapısı"));
  const toPlan = (e: { clientX: number; clientY: number }) => {
    const el = svg.current; const m = el?.getScreenCTM();
    if (!el || !m) return null;
    const pt = el.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  };
  const drag = (k: "garage" | "hobi", o: { x: number; y: number }) => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    onSel(k);
    const start = toPlan(e); if (!start) return;
    const ox = o.x, oy = o.y;
    const el = e.currentTarget as SVGElement;
    el.setPointerCapture(e.pointerId);
    const mv = (ev: PointerEvent) => { const p = toPlan(ev); if (!p) return; onMove(k, Math.round((ox + p.x - start.x) * 10) / 10, Math.round((oy + p.y - start.y) * 10) / 10); };
    const up = () => { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  };
  const box = (o: { x: number; y: number; w: number; d: number; rot: number }, k: "garage" | "hobi", fill: string, label: string) => (
    <g key={k} transform={`translate(${o.x} ${o.y}) rotate(${o.rot})`} style={{ cursor: "grab", touchAction: "none" }} onPointerDown={drag(k, o)}>
      <rect x={-o.w / 2} y={-o.d / 2} width={o.w} height={o.d} fill={fill} stroke={sel === k ? "#1f7a4d" : "#555"} strokeWidth={sel === k ? 0.35 : 0.15} />
      <text x={0} y={0.5} textAnchor="middle" fontSize={Math.min(1.6, o.w / 3)} fill="#222" style={{ pointerEvents: "none" }}>{label}</text>
    </g>
  );
  return (
    <svg ref={svg} className="sitemap" viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} onPointerDown={() => onSel(null)} role="img" aria-label="Arsa yerleşim haritası">
      <polygon points={pl.map((p) => `${p.x},${p.y}`).join(" ")} fill="#e6f0d8" stroke="#6b8f4a" strokeWidth={0.25} strokeDasharray="1 0.6" />
      {hp.map((w) => <line key={w.id} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke="#333" strokeWidth={0.3} />)}
      {gates.map((g) => <rect key={g.id} x={g.x - 0.6} y={g.y - 0.6} width={1.2} height={1.2} fill="#6b4a2b" />)}
      {gar && box(gar, "garage", gar.color, "Garaj")}
      {hob && box(hob, "hobi", hob.color, "Hobi")}
    </svg>
  );
}

/** Ondalık virgül/nokta kabul eden küçük sayı kutusu */
function Num({ v, on, min = 0, max = 99, step = 0.1, label }: { v: number; on: (n: number) => void; min?: number; max?: number; step?: number; label: string }) {
  const [t, setT] = useState(String(v).replace(".", ","));
  useEffect(() => { if (parseFloat(t.replace(",", ".")) !== v) setT(String(v).replace(".", ",")); }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (n: number) => on(Math.min(max, Math.max(min, Math.round(n / step) * step)));
  return (
    <label className="wnum">
      <span>{label}</span>
      <div>
        <button type="button" aria-label={label + " azalt"} onClick={() => commit(v - step * (step < 1 ? 5 : 1))}>−</button>
        <input inputMode="decimal" value={t} onChange={(e) => { setT(e.target.value); const n = parseFloat(e.target.value.replace(",", ".")); if (!isNaN(n)) on(Math.min(max, Math.max(min, n))); }} onBlur={() => setT(String(v).replace(".", ","))} aria-label={label} />
        <button type="button" aria-label={label + " artır"} onClick={() => commit(v + step * (step < 1 ? 5 : 1))}>+</button>
      </div>
    </label>
  );
}

const PRESETS: { name: string; types: RoomType[] }[] = [
  { name: "1+1", types: ["salonmutfak", "yatak", "banyo"] },
  { name: "2+1", types: ["salonmutfak", "yatak", "yatak", "banyo"] },
  { name: "3+1", types: ["salon", "mutfak", "yatak", "yatak", "cocuk", "banyo"] },
  { name: "4+1", types: ["salon", "mutfak", "yatak", "yatak", "cocuk", "cocuk", "banyo", "wc"] },
];
const mkRoom = (type: RoomType): WRoom => ({ id: newId(), type, w: RT[type].w, d: RT[type].d });

/** Yeni ev penceresinden gelince: arsa ve ad orada seçildi */
export type Embed = { preset?: PresetDef; /** editörden dönüş: kayıtlı sihirbaz durumu ve güncellenecek ev */ resume?: Saved; projectId?: string; name: string; plot: { rupca: true; tri: boolean } | { rupca: false; w: number; d: number }; finish?: (f: FullData) => FullData; onBack: () => void };

export default function Wizard({ onClose, onCreated, initName, embed }: { onClose: () => void; onCreated: (id: string) => void; initName?: string; embed?: Embed }) {
  const saved0 = useRef<Saved | null | undefined>(undefined);
  if (saved0.current === undefined) saved0.current = embed?.resume ?? (embed && !embed.preset && typeof window !== "undefined" ? loadW() : null);
  const pre0 = useRef<ReturnType<typeof buildPreset> | null | undefined>(undefined);
  if (pre0.current === undefined) pre0.current = embed?.preset ? buildPreset(embed.preset, embed.plot) : null;
  const [s, setS] = useState<WSpec>(() => {
    const sv = saved0.current;
    if (pre0.current) return pre0.current.spec;
    if (embed?.resume && sv?.s) return sv.s;
    if (sv?.s && embed?.plot.rupca) return { ...sv.s, ourPlot: true, rupca: true, tri: embed.plot.tri };
    const d = wizardSpec();
    if (!embed) return d;
    return embed.plot.rupca ? { ...d, ourPlot: true, rupca: true, tri: embed.plot.tri, plot2: false, plot3: false } : { ...d, ourPlot: false, rupca: false, plotW: embed.plot.w, plotD: embed.plot.d };
  });
  const sRef = useRef(s);
  sRef.current = s;
  const [step, setStep] = useState(() => (pre0.current || embed?.resume ? LOCK_FROM : saved0.current?.step ?? 0));
  const [name, setName] = useState(initName ?? "");
  const [fl, setFl] = useState(0);
  const [siteSel, setSiteSel] = useState<"garage" | "hobi" | null>(null);
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ds = useDeferredValue(s);
  const res = useMemo(() => generate(ds), [ds]);
  const upd = (p: Partial<WSpec>) => setS((x) => ({ ...x, ...p }));
  const nudge = (dx: number, dy: number) => setS((x) => ({ ...x, hx: Math.round(((x.hx ?? 0) + dx) * 10) / 10, hy: Math.round(((x.hy ?? 0) + dy) * 10) / 10 }));
  /** "Yapıların yerini değiştir": hangi yapı taşınıyor (null = menü kapalı) */
  const [moveWhat, setMoveWhat] = useState<null | "ev" | "garage" | "hobi">(null);
  const [moveMenu, setMoveMenu] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const moveSite = (k: "garage" | "hobi", dx: number, dy: number, dr = 0) => setSty((v) => {
    const cur = v.site[k], pl = placedRef.current[k];
    const x = (cur.x ?? pl?.x ?? 0) + dx, y = (cur.y ?? pl?.y ?? 0) + dy;
    return { ...v, site: { ...v.site, touched: true, [k]: { ...cur, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, rot: (((cur.rot ?? 0) + dr) % 360 + 360) % 360 } } };
  });
  const hbase = useRef({ hx: 0, hy: 0, hrot: 0 });
  const onHouseDrag = (kind: "move" | "rot", dx: number, dy: number, phase: "start" | "move" | "end") => {
    if (phase === "start") { hbase.current = { hx: sRef.current.hx ?? 0, hy: sRef.current.hy ?? 0, hrot: sRef.current.hrot ?? 0 }; return; }
    if (phase !== "move") return;
    const b = hbase.current;
    if (kind === "move") setS((x) => ({ ...x, hx: Math.round((b.hx + dx) * 10) / 10, hy: Math.round((b.hy + dy) * 10) / 10 }));
    else setS((x) => ({ ...x, hrot: Math.round((((b.hrot + dx * 0.5) % 360) + 360) % 360 * 10) / 10 }));
  };
  /** serbest düzenleme bitti: plan kilitli, son adımda çatı ve görünüm bunun üstüne uygulanır */
  const [locked, setLocked] = useState<FullData | null>(() => pre0.current?.full ?? (saved0.current as { locked?: FullData } | null)?.locked ?? null);
  const [sty, setSty] = useState<Sty>(() => { const v = { ...STY0, ...((pre0.current && embed?.preset ? embed.preset.sty : saved0.current?.sty) as Partial<Sty> ?? {}) }; if (typeof v.porch !== "string") v.porch = "arch"; v.site = { ...SITE0, ...(v.site ?? {}), garage: { ...SITE0.garage, ...(v.site?.garage ?? {}) }, hobi: { ...SITE0.hobi, ...(v.site?.hobi ?? {}) } }; return v; });
  /** sihirbaz evi + görünüm seçimleri */
  const fullV0 = useMemo(() => {
    let base0 = locked ? { ...locked, roof: { ...locked.roof, kind: s.roof, pitch: s.pitch } } : res.full;
    // hazır / kilitli planda ev taşındıysa ya da döndüyse: ev gelir, giriş yolu da yeni kapıya uzanır
    if (locked && (s.hx || s.hy || s.hrot)) { base0 = JSON.parse(JSON.stringify(base0)) as FullData; moveHouse(base0, s.hx ?? 0, s.hy ?? 0, s.hrot ?? 0); rewalkPath(base0, newId); }
    // kilitli (hazır / serbest düzenlenmiş) planda da gerçekçi eşyalama: boş odalar doldurulur
    if (locked && s.furnish) base0 = { ...base0, floors: base0.floors.map((fl) => { const r = furnishFloor(fl, newId); return { ...fl, rooms: dressRooms(fl.rooms), items: [...fl.items, ...r.items] }; }) };
    if (!sty.on) return base0;
    try {
      const f = styleHouse(JSON.parse(JSON.stringify(base0)), { look: sty.look, windows: sty.windows, rail: sty.rail, fence: sty.fence, gate: sty.gate, cantilever: (locked ?? res.full).floors.length > 1 ? sty.cantilever : 0, roof: "keep", furnish: false });
      if (sty.porch !== "none") {
        const oldPc = f.floors[0].porches?.[0];
        addPorch(f);
        const fl0 = f.floors[0];
        const pc = fl0.porches?.[0];
        const w = pc && fl0.walls.find((q) => q.id === pc.wall);
        if (pc && w) {
          const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
          if (sty.pfull) { pc.w = Math.round((L - 0.1) * 10) / 10; pc.pos = L / 2; }
          pc.arch = sty.porch === "arch";
          pc.roof = sty.proof;
          pc.concrete = true;
          pc.d = 2.4;
          if (sty.pcols > 0) pc.cols = sty.pcols;
          else {
            pc.cols = Math.max(2, Math.round(pc.w / (sty.porch === "arch" ? 2.6 : 3.2)) + 1);
            if (pc.cols % 2 === 1) pc.cols += 1; // çift sütun: giriş kapısının önü açık kalsın
          }
          pc.deco = sty.pdeco;
          if (oldPc?.colX && oldPc.colX.length === pc.cols && oldPc.wall === pc.wall) pc.colX = oldPc.colX; // elle yerleştirilen direkler korunur
          pc.rail = sty.prail;
          pc.seat = false;
          fl0.stairs = fl0.stairs.filter((q) => !q.ext); // basamaklar verandada
        }
      }
      if (sty.cafe) addAwning(f, sty.cafeOpen);
      return f;
    } catch { return base0; }
  }, [res.full, sty, locked, s.roof, s.pitch, s.furnish, s.hx, s.hy, s.hrot]);
  /** çit, garaj, hobi yeri (6. adım): dokunulduysa evin arsasına uygulanır */
  const placedRef = useRef<{ garage?: { x: number; y: number }; hobi?: { x: number; y: number } }>({});
  const fullV = useMemo(() => {
    if (!sty.site.touched) return fullV0;
    try { const f = JSON.parse(JSON.stringify(fullV0)) as FullData; const r = applySite(f, sty.site, newId, !!s.rupca); placedRef.current = r.placed ?? {}; return f; } catch { return fullV0; }
  }, [fullV0, sty.site, s.rupca]);
  const fi = Math.min(fl, res.full.floors.length - 1);
  /** serbest düzenleme: o anki plan dondurulur, aynı ekranda elle değiştirilir */
  const we = useWizEdit();
  const lastPorch = useRef<NonNullable<FullData["floors"][number]["porches"]>[number] | null>(null);
  const ed = we.ed;
  /** sihirbaza dönünce düzenleme saklanır; ayarlar değişmediyse Serbest düzenle kaldığı yerden açar */
  const [draft, setDraft] = useState<{ ed: FullData; key: string } | null>(() => saved0.current?.draft ?? null);
  const specKey = JSON.stringify(s) + JSON.stringify(sty);
  const [restored, setRestored] = useState(!!saved0.current);
  useEffect(() => { const e0 = saved0.current?.ed; if (e0) { we.resume(e0); setMode("2d"); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!embed || embed.projectId) return; // editörden dönüşte yeni-ev taslağını ezme
    const t = window.setTimeout(() => { try { localStorage.setItem(WKEY, JSON.stringify({ s, step, sty, ed, draft, locked })); } catch { /* yer yoksa yok say */ } }, 300);
    return () => window.clearTimeout(t);
  }, [s, step, sty, ed, draft, locked, embed]);
  const resetAll = () => {
    if (!window.confirm("Sihirbaz ve serbest düzenleme baştan başlasın mı? Kaydedilmemiş değişiklikler silinir.")) return;
    try { localStorage.removeItem(WKEY); } catch { /* yok say */ }
    saved0.current = null;
    we.stop(); setDraft(null); setLocked(null); setStep(0); setSty(STY0); setRestored(false);
    setS(() => { const d = wizardSpec(); return embed?.plot.rupca ? { ...d, ourPlot: true, rupca: true, tri: embed.plot.tri, plot2: false, plot3: false } : d; });
  };
  const svg = useMemo(() => planSvg(locked ?? res.full, fi, 520, 380), [res.full, locked, fi]);
  /** önizlemede odaya tıkla → "Odalar" adımında o oda seçili gelsin */
  const [hot, setHot] = useState<string | null>(null);
  const [addMenu, setAddMenu] = useState(false);
  /** 3D görünüm seçenekleri: hangi kat, çatı, tepeden kesit */
  const [vfl, setVfl] = useState<"all" | number>("all");
  const [vroof, setVroof] = useState(true);
  const [vsec, setVsec] = useState(false);
  /** 3D sağ tık menüsü (tam ekranda da çalışır) */
  const [m3, setM3] = useState<null | { p: Pick3 | null; pt: { x: number; y: number; h: number } | null; floor: number; x: number; y: number }>(null);
  useEffect(() => {
    if (!m3) return;
    const close = (e: Event) => { if (!(e.target as Element)?.closest?.(".m3menu")) setM3(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setM3(null); };
    window.addEventListener("pointerdown", close); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", esc); };
  }, [m3]);
  const [vcmd, setVcmd] = useState<{ preset: "top" | "corner"; n: number } | undefined>(undefined);
  const [hover, setHover] = useState<string | null>(null);
  const hits = useMemo(() => {
    const fl0 = res.full.floors[fi];
    if (!fl0 || !fl0.walls.length) return null;
    const ras = rasterize(fl0.walls);
    return { fr: planFrame(res.full, fi, 520, 380), regs: fl0.rooms.map((r) => ({ id: r.id, g: regionAt(ras, r.seed) })) };
  }, [res.full, fi]);
  const roomAt = (e: React.MouseEvent<HTMLDivElement>): string | null => {
    const el = (e.currentTarget as HTMLDivElement).querySelector("svg");
    const m = el?.getScreenCTM();
    if (!el || !m) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    if (!hits) return null;
    const p = hits.fr.toPlan(pt.x, pt.y);
    for (const { id, g } of hits.regs) if (g && !g.open && inRegion(g, p)) return res.roomSrc?.[id] ?? null;
    return null;
  };
  const pickRoom = (e: React.MouseEvent<HTMLDivElement>) => {
    if (locked) return;
    const id = roomAt(e);
    if (!id) return;
    setFl(fi);
    setStep(2);
    setHot(id);
    window.setTimeout(() => {
      const row = document.querySelector(`[data-wroom="${id}"]`) as HTMLElement | null;
      row?.scrollIntoView({ block: "center", behavior: "smooth" });
      (row?.querySelector("input") as HTMLInputElement | null)?.focus();
    }, 60);
  };
  const auto = autoHouse(s);

  function setFloors(n: number) {
    setS((x) => {
      const rooms = [...x.rooms];
      while (rooms.length < n) rooms.push(rooms.length === 1 ? [mkRoom("yatak"), mkRoom("cocuk"), mkRoom("banyo")] : rooms[rooms.length - 1].map((r) => ({ ...r, id: newId() })));
      return { ...x, floors: n, rooms, balconies: x.balconies.filter((b) => b.floor < n) };
    });
    setFl((f) => Math.min(f, n - 1));
  }
  const setRooms = (f: number, list: WRoom[]) => setS((x) => ({ ...x, rooms: x.rooms.map((r, i) => (i === f ? list : r)) }));
  const rooms = s.rooms[fl] ?? [];
  const moveRoom = (i: number, d: number) => { const l = [...rooms]; const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setRooms(fl, l); };
  const patchRoom = (id: string, p: Partial<WRoom>) => setRooms(fl, rooms.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const patchBal = (id: string, p: Partial<WBalcony>) => upd({ balconies: s.balconies.map((b) => (b.id === id ? { ...b, ...p } : b)) });

  function pickShape(k: WSpec["shape"]) {
    if (k === "rect") return upd({ shape: k, wings: [], autoSize: true });
    if (k === "custom") return upd({ shape: k, autoSize: false, wings: s.wings.length ? s.wings : [{ id: newId(), to: 0, side: "E", align: 0, w: 4, d: 4 }], houseW: s.wings.length ? s.houseW : Math.round(res.houseW * 2) / 2, houseD: s.wings.length ? s.houseD : Math.round(res.houseD * 2) / 2 });
    const p = shapePreset(k, s);
    upd({ shape: k, autoSize: false, houseW: p.houseW, houseD: p.houseD, wings: p.wings });
  }
  const patchWing = (id: string, p: Partial<WWing>) => upd({ wings: s.wings.map((g) => (g.id === id ? { ...g, ...p } : g)), shape: "custom" });
  const delWing = (gi: number) => upd({ shape: "custom", wings: s.wings.filter((_, i) => i !== gi).map((g) => ({ ...g, to: g.to === gi + 1 ? 0 : g.to > gi + 1 ? g.to - 1 : g.to })) });

  async function create() {
    setBusy(true);
    setErr("");
    const data = embed?.finish ? embed.finish(ed ?? fullV) : ed ?? fullV;
    if (embed?.projectId) {
      // editörden dönüş: aynı evi güncelle (eski hâli sürüm geçmişinde kalır)
      const r = await fetch("/api/projects/" + embed.projectId, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data, by: getWho(), force: true }) });
      setBusy(false);
      if (!r.ok) return setErr("Ev güncellenemedi, tekrar dene.");
      try { localStorage.setItem(WIZ_PROJ(embed.projectId), JSON.stringify({ saved: { s, step: STEPS.length - 1, sty, ed, draft, locked }, plot: embed.plot, name: embed.name })); } catch { /* yer yoksa yok say */ }
      onCreated(embed.projectId);
      return;
    }
    const r = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: (embed ? embed.name : name) || "Sihirbaz evi", data }) });
    setBusy(false);
    if (!r.ok) { const j = (await r.json().catch(() => ({}))) as { error?: string }; return setErr(j.error === "depo-askida" ? "Ev oluşturulamadı: kayıt deposu (Vercel Blob) askıya alınmış. Vercel hesabındaki depoyu yeniden etkinleştirmek gerekiyor." : "Ev oluşturulamadı, tekrar dene."); }
    const p = await r.json();
    try { localStorage.removeItem(WKEY); } catch { /* yok say */ }
    if (embed) { try { localStorage.setItem(WIZ_PROJ(p.id), JSON.stringify({ saved: { s, step: STEPS.length - 1, sty, ed, draft, locked }, plot: embed.plot, name: embed.name || "Sihirbaz evi" })); } catch { /* yer yoksa yok say */ } }
    onCreated(p.id);
  }

  const bad = res.rooms.filter((r) => r.a < r.want * 0.8 || r.a > r.want * 1.25);

  return (
    <div className="wiz" role="dialog" aria-label="Hadi beraber oluşturalım">
      <div className="wzbar">
        {embed ? <button onClick={embed.onBack}>◀ Geri</button> : null}
        <b>{embed ? "➕ Yeni ev · 📐 Oda oda" : "✨ Hadi beraber oluşturalım"}</b>
        <button onClick={onClose}>✕ Kapat</button>
      </div>
      <div className="wzbody">
        <div className="wzprev">
          <div className="wztabs">
            <button className={mode === "2d" ? "on" : ""} onClick={() => setMode("2d")}>2D plan</button>
            <button className={mode === "3d" ? "on" : ""} onClick={() => setMode("3d")}>3D</button>
            {mode === "2d" && res.full.floors.length > 1 && res.full.floors.map((f, i) => (
              <button key={f.id} className={"fl" + (fi === i ? " on" : "")} onClick={() => setFl(i)}>{f.name}</button>
            ))}
            {restored && <button className="wzreset" onClick={resetAll} title="Kaldığın yerden devam ediyorsun; baştan başlamak için">↺ Baştan</button>}
            {!ed ? <button className="wz2d" onClick={() => { if (locked) { we.resume(locked); setLocked(null); } else if (draft && draft.key === specKey) we.resume(draft.ed); else we.start(fullV); setMode("2d"); }} title="Bu planı burada elle düzenle: odaya tıkla ölçü yaz, sürükle taşı, kendi şeklini çiz">✏️ Serbest düzenle</button> : <span className="wz2don">✏️ Serbest düzenleme</span>}
            <span className="wzdim">{(() => { const hb = ed ? houseBox(ed.floors[fi]) : null; return hb ? `${f2(hb.W)} × ${f2(hb.D)} m` : `${res.houseW.toFixed(1).replace(".", ",")} × ${res.houseD.toFixed(1).replace(".", ",")} m`; })()}</span>
          </div>
          {shopOpen && <ShopPanel full={ed ?? fullV} onClose={() => setShopOpen(false)} />}
          {!ed && mode === "3d" && <div className="hmove" role="group" aria-label="Yapıların yerini değiştir">
            <button className={"hmbtn" + (moveMenu ? " on" : "")} onClick={() => { setMoveMenu((m) => !m); if (!moveMenu && !moveWhat) setMoveWhat("ev"); }}>📍 Yapıların yerini değiştir</button>
            {moveMenu && <>
              <span className="hmsep" />
              <button className={moveWhat === "ev" ? "on" : ""} onClick={() => setMoveWhat("ev")}>🏠 Ev</button>
              <button className={moveWhat === "garage" ? "on" : ""} disabled={!sty.site.garage.on} onClick={() => setMoveWhat("garage")} title={sty.site.garage.on ? "" : "Önce 6. adımda garajı ekle"}>🚗 Garaj</button>
              <button className={moveWhat === "hobi" ? "on" : ""} disabled={!sty.site.hobi.on} onClick={() => setMoveWhat("hobi")} title={sty.site.hobi.on ? "" : "Önce 6. adımda hobi yerini ekle"}>🛠 Hobi yeri</button>
              <span className="hmsep" />
              {(() => {
                const w = moveWhat === "garage" && !sty.site.garage.on ? "ev" : moveWhat === "hobi" && !sty.site.hobi.on ? "ev" : (moveWhat ?? "ev");
                const mv = (dx: number, dy: number) => (w === "ev" ? nudge(dx, dy) : moveSite(w, dx * 0.5, dy * 0.5));
                const rt = (d: number) => (w === "ev" ? upd({ hrot: Math.round((((s.hrot ?? 0) + d) % 360) * 10) / 10 }) : moveSite(w, 0, 0, d * 3));
                const reset = () => (w === "ev" ? upd({ hx: 0, hy: 0, hrot: 0 }) : setSty((v) => ({ ...v, site: { ...v.site, [w]: { ...v.site[w], x: undefined, y: undefined, rot: 0 } } })));
                return <>
                  <button onClick={() => mv(-1, 0)} aria-label="Sola">◀</button>
                  <button onClick={() => mv(0, -1)} aria-label="Yukarı (kuzey)">▲</button>
                  <button onClick={() => mv(0, 1)} aria-label="Aşağı (güney)">▼</button>
                  <button onClick={() => mv(1, 0)} aria-label="Sağa">▶</button>
                  <button onClick={() => rt(-5)} aria-label="Sola döndür">⟲</button>
                  <button onClick={() => rt(5)} aria-label="Sağa döndür">⟳</button>
                  <button onClick={reset}>Sıfırla</button>
                  <span className="hmt2">{w === "ev" ? "3D'de evi tutup da sürükleyebilirsin · Shift veya sağ tuş: döndür" : "Ok her basışta 50 cm kaydırır, döndürme 15°; haritadan sürüklemek de olur (6. adım)"}</span>
                </>;
              })()}
            </>}
          </div>}
          {mode === "3d" && (
            <div className="wzv3bar" role="group" aria-label="3D görünüm">
              <button className={vfl === "all" ? "on" : ""} onClick={() => setVfl("all")}>🏠 Tüm ev</button>
              {(ed ?? fullV).floors.map((f, i) => <button key={f.id} className={vfl === i ? "on" : ""} onClick={() => setVfl(i)}>{f.name}</button>)}
              <span className="sep" />
              <button className={vroof && vfl === "all" && !vsec ? "on" : ""} disabled={vfl !== "all" || vsec} onClick={() => { const on = !vroof; setVroof(on); if (on && s.roof === "none") upd({ roof: "hip" }); }} title="Yalnız tüm ev görünümünde">{vroof ? "🏠 Çatı dahil" : "Çatı hariç"}</button>
              <button className="wzfs" onClick={() => setShopOpen(true)} title="Eşyaları oda oda gerçek ürün, model ve fiyatla gör">🛒 Eşyaları görüntüle</button>
              <button className="wzfs" onClick={() => { const el = document.querySelector(".wzprev") as HTMLElement | null; if (document.fullscreenElement) void document.exitFullscreen(); else void el?.requestFullscreen?.(); }} title="3D'yi tam ekran gör (çıkmak için Esc)">⤢ Tam ekran</button>
              <button className={vsec ? "on" : ""} onClick={() => { const on = !vsec; setVsec(on); setVcmd((c) => ({ preset: on ? "top" : "corner", n: (c?.n ?? 0) + 1 })); }} title="Katı tepeden kesip içini gör">✂️ Tepeden kesit</button>
            </div>
          )}
          <div className="wzview">
            {m3 && mode === "3d" && (() => {
              const base = ed ?? locked ?? fullV;
              const fiM = Math.max(0, Math.min(base.floors.length - 1, m3.floor >= 0 ? m3.floor : 0));
              const flM = base.floors[fiM];
              const ensure = () => { if (!we.ed) { if (locked) { we.resume(locked); setLocked(null); } else we.start(fullV); } };
              const run = (fn: () => void, later = false) => { ensure(); if (later) window.setTimeout(fn, 60); else fn(); setM3(null); };
              const B = ({ on, children, danger, later }: { on: () => void; children: React.ReactNode; danger?: boolean; later?: boolean }) => <button className={danger ? "danger" : ""} onClick={() => run(on, later)}>{children}</button>;
              const p = m3.p, pt = m3.pt;
              const W2 = typeof window !== "undefined" ? window.innerWidth : 1200, H2 = typeof window !== "undefined" ? window.innerHeight : 800;
              const style = { position: "fixed" as const, left: Math.min(m3.x, W2 - 250), top: Math.min(m3.y, H2 - 420), right: "auto", bottom: "auto", width: "auto", height: "auto", zIndex: 2000 };
              let body: React.ReactNode = null;
              if (p?.k === "wall") {
                const w = flM.walls.find((q) => q.id === p.id);
                if (w) {
                  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
                  const at = pt ? Math.max(0, Math.min(L, ((pt.x - w.a.x) * (w.b.x - w.a.x) + (pt.y - w.a.y) * (w.b.y - w.a.y)) / (L || 1))) : L / 2;
                  body = (<>
                    <b>🧱 Duvar · {f2(L)} m</b>
                    <B on={() => we.wallOps.opening(fiM, w.id, "door", at)}>🚪 Buraya kapı ekle</B>
                    <B on={() => we.wallOps.opening(fiM, w.id, "window", at)}>🪟 Buraya pencere ekle</B>
                    <B on={() => we.wallOps.split(fiM, w.id, at)}>✂️ Buradan böl</B>
                    <div className="wctxrow">Kalınlık:{[0.1, 0.15, 0.2, 0.3].map((t) => <button key={t} className={Math.abs(w.t - t) < 0.01 ? "on" : ""} onClick={() => run(() => we.wallOps.thick(fiM, w.id, t))}>{Math.round(t * 100)}</button>)}cm</div>
                    <B danger on={() => we.delWall(fiM, w.id)}>🗑 Duvarı sil</B>
                  </>);
                }
              } else if (p?.k === "op") {
                const o = flM.openings.find((q) => q.id === p.id);
                if (o) body = (<>
                  <b>{o.kind === "door" ? "🚪 Kapı" : "🪟 Pencere"} · {f2(o.w)} m</b>
                  <div className="wctxrow">Genişlik:{(o.kind === "door" ? [0.8, 0.9, 1, 1.2] : [0.6, 1, 1.4, 2]).map((v) => <button key={v} className={Math.abs(o.w - v) < 0.01 ? "on" : ""} onClick={() => run(() => we.wallOps.opSet(fiM, o.id, { w: v }))}>{f2(v)}</button>)}m</div>
                  {o.kind === "door" && <B on={() => we.wallOps.opSet(fiM, o.id, { flip: !o.flip })}>↔ Açılış yönünü çevir</B>}
                  <div className="wctxgrid">
                    {o.kind === "door"
                      ? DOOR_STYLES.map(({ k, l, g }, i) => (<span key={k} style={{ display: "contents" }}>{(i === 0 || DOOR_STYLES[i - 1].g !== g) && <i>{g}</i>}<button className={(o.style ?? "wood") === k ? "on" : ""} onClick={() => run(() => we.wallOps.opSet(fiM, o.id, { style: k === "wood" ? undefined : k, ...(k === "slide" && o.w < 2 ? { w: 2.4 } : {}), ...(STEEL_DOORS.includes(k) && o.w < 0.9 ? { w: 1 } : {}) }))}>{l}</button></span>))
                      : WIN_STYLES.map(({ k, l }) => <button key={l} className={o.style === k ? "on" : ""} onClick={() => run(() => we.wallOps.opSet(fiM, o.id, { style: k }))}>{l}</button>)}
                  </div>
                  <B danger on={() => we.wallOps.opDel(fiM, o.id)}>🗑 Sil</B>
                </>);
              } else if (p?.k === "stair") {
                const q = flM.stairs.find((x) => x.id === p.id);
                if (q) body = (<>
                  <b>🪜 Merdiven</b>
                  <B on={() => we.stairOps.set(fiM, q.id, { rot: (q.rot + 90) % 360 })}>⟳ 90° döndür</B>
                  <B on={() => we.stairOps.set(fiM, q.id, { mirror: !q.mirror })}>⇋ Aynala</B>
                  <div className="wctxrow">Tür:{([["straight", "Düz"], ["L", "L"], ["U", "U"], ["spiral", "Döner"]] as const).map(([k, l]) => <button key={k} className={q.kind === k ? "on" : ""} onClick={() => run(() => we.stairOps.set(fiM, q.id, { kind: k }))}>{l}</button>)}</div>
                  <B danger on={() => we.stairOps.del(fiM, q.id)}>🗑 Merdiveni sil</B>
                </>);
              } else if (p?.k === "porch") {
                const pc = (base.floors[0].porches ?? []).find((x) => x.id === p.id);
                if (pc) {
                  const set = (q: Partial<typeof pc>) => run(() => we.patch(0, (fl) => ({ ...fl, porches: (fl.porches ?? []).map((x) => (x.id === pc.id ? { ...x, ...q } : x)) }), "Giriş güncellendi."));
                  const w = base.floors[0].walls.find((q) => q.id === pc.wall);
                  const L = w ? Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) : pc.w;
                  body = (<>
                    <b>🏛 Giriş (veranda)</b>
                    <div className="wctxrow">Kemer:<button className={pc.arch ? "on" : ""} onClick={() => set({ arch: true })}>Var</button><button className={!pc.arch ? "on" : ""} onClick={() => set({ arch: false })}>Yok</button></div>
                    <div className="wctxrow">Çatı:<button className={pc.roof !== "shed" ? "on" : ""} onClick={() => set({ roof: "flat" })}>Düz</button><button className={pc.roof === "shed" ? "on" : ""} onClick={() => set({ roof: "shed" })}>Eğimli</button></div>
                    <div className="wctxrow">Direk:{[2, 4, 6, 8].map((n) => <button key={n} className={pc.cols === n ? "on" : ""} onClick={() => set({ cols: n })}>{n}</button>)}<input type="number" min={0} max={20} defaultValue={pc.cols} style={{ width: 54 }} onKeyDown={(e) => { if (e.key === "Enter") { const n = parseInt((e.target as HTMLInputElement).value); if (n >= 0 && n <= 20) set({ cols: n }); } }} title="Sayı yaz + Enter" /></div>
                    <div className="wctxrow">Eşyalar:<button className={pc.deco ? "on" : ""} onClick={() => set({ deco: true })}>🛋 Var</button><button className={!pc.deco ? "on" : ""} onClick={() => set({ deco: false })}>Yok</button></div>
                    <div className="wctxrow">Derinlik:{[1.6, 2.4, 3.2].map((d) => <button key={d} className={Math.abs(pc.d - d) < 0.05 ? "on" : ""} onClick={() => set({ d })}>{f2(d)}</button>)}m</div>
                    <div className="wctxrow">Genişlik:<button onClick={() => set({ w: Math.round((L - 0.1) * 10) / 10, pos: L / 2 })}>Boydan boya</button><button onClick={() => set({ w: 3.2 })}>Kapı önü</button></div>
                    <div className="wctxrow">Korkuluk:<button className={pc.rail === "none" ? "on" : ""} onClick={() => set({ rail: "none" })}>Yok</button><button className={pc.rail === "x" ? "on" : ""} onClick={() => set({ rail: "x" })}>Çapraz</button><button className={pc.rail === "bars" ? "on" : ""} onClick={() => set({ rail: "bars" })}>Çubuk</button></div>
                    <B danger on={() => we.patch(0, (fl) => ({ ...fl, porches: (fl.porches ?? []).filter((x) => x.id !== pc.id) }), "Giriş kaldırıldı.")}>🗑 Girişi kaldır</B>
                  </>);
                }
              } else if (p?.k === "awning") {
                const aw = (base.floors[0].awnings ?? []).find((x) => x.id === p.id);
                if (aw) {
                  const set = (q: Partial<typeof aw>) => run(() => we.patch(0, (fl) => ({ ...fl, awnings: (fl.awnings ?? []).map((x) => (x.id === aw.id ? { ...x, ...q } : x)) }), "Kahve alanı güncellendi."));
                  body = (<>
                    <b>☕ Kahve alanı</b>
                    <div className="wctxrow">Tente (manivela):<button className={aw.open ? "on" : ""} onClick={() => { set({ open: true }); setSty((v) => ({ ...v, cafeOpen: true })); }}>Açık</button><button className={!aw.open ? "on" : ""} onClick={() => { set({ open: false }); setSty((v) => ({ ...v, cafeOpen: false })); }}>Kapalı</button></div>
                    <div className="wctxrow">Masa + sandalye:<button className={aw.table ? "on" : ""} onClick={() => set({ table: true })}>Var</button><button className={!aw.table ? "on" : ""} onClick={() => set({ table: false })}>Yok</button></div>
                    <div className="wctxrow">Kumaş:{["#5d6166", "#2f5d8a", "#8b2e2e", "#d9c9a0", "#3f6b2a"].map((c) => <button key={c} className={aw.color === c ? "on" : ""} style={{ background: c, width: 26, height: 26 }} onClick={() => set({ color: c })} aria-label={c} />)}</div>
                    <div className="wctxrow">Derinlik:{[2, 2.8, 3.6].map((d) => <button key={d} className={Math.abs(aw.d - d) < 0.05 ? "on" : ""} onClick={() => set({ d })}>{f2(d)}</button>)}m</div>
                    <div className="wctxrow">Genişlik:{[3, 4, 5].map((w2) => <button key={w2} className={Math.abs(aw.w - w2) < 0.05 ? "on" : ""} onClick={() => set({ w: w2 })}>{w2}</button>)}m</div>
                    <B danger on={() => { we.patch(0, (fl) => ({ ...fl, awnings: (fl.awnings ?? []).filter((x) => x.id !== aw.id) }), "Kahve alanı kaldırıldı."); setSty((v) => ({ ...v, cafe: false })); }}>🗑 Kahve alanını kaldır</B>
                  </>);
                }
              } else if (p?.k === "room") {
                const r = flM.rooms.find((x) => x.id === p.id);
                body = (<>
                  <b>🏠 {r?.name ?? "Oda"}</b>
                  <B on={() => { setMode("2d"); window.setTimeout(() => we.setSel(p.id), 80); }}>📐 2D'de ölçüsünü değiştir</B>
                  {pt && <B on={() => we.stairOps.add(fiM, { x: pt.x, y: pt.y })}>🪜 Buraya merdiven koy</B>}
                </>);
              }
              if (!body && pt) body = (<>
                <b>Buraya ekle</b>
                <B on={() => we.stairOps.add(fiM, { x: pt.x, y: pt.y })}>🪜 Merdiven</B>
                {RP2.slice(0, 7).map(([n, rw, rd]) => <B key={n} later on={() => we.placeRoom(fiM, n, rw, rd, { x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 })}>➕ {n}</B>)}
              </>);
              if (!body) return null;
              return <div className="wctx m3menu" style={style} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>{body}<span className="muted small" style={{ padding: "2px 6px" }}>Değişiklik serbest düzenlemeye yazılır.</span></div>;
            })()}
            {mode === "2d" && ed ? <div className="wzsvg"><WizPlan st={we} fi={fi} /></div> : mode === "2d" ? <div className={"wzsvg" + (hover ? " pick" : "")} title={hover ? "Tıkla: bu odanın ölçüsünü değiştir" : undefined} onClick={pickRoom} onMouseMove={(e) => setHover(roomAt(e))} onMouseLeave={() => setHover(null)} dangerouslySetInnerHTML={{ __html: svg }} /> : <View3D full={ed ?? fullV} fi={vfl === "all" ? 0 : Math.min(vfl, (ed ?? fullV).floors.length - 1)} v3={vfl === "all" && !vsec ? { ...V3_ALL, roof: vroof } : { floors: vsec && vfl === "all" ? "all" : "upto", roof: vfl === "all" && vroof && !vsec, items: true, sec: vsec ? "h" : "none" }} secPos={(floorBases(ed ?? fullV)[vfl === "all" ? (ed ?? fullV).floors.length - 1 : Math.min(vfl, (ed ?? fullV).floors.length - 1)] ?? 0) + 1.3} cmd={vcmd} camKey={`${vfl}|${vsec}`} onMenu={(p, pt, floor, cx, cy) => setM3({ p, pt, floor, x: cx, y: cy })} name="Sihirbaz" walk={null} pan={false} sel={null} onPick={() => {}} onExit={() => {}} onHouseDrag={ed ? undefined : onHouseDrag} />}
          </div>
        </div>

        {ed ? (() => {
          const efl = ed.floors[fi];
          const sr = efl?.rooms.find((r) => r.id === we.sel);
          const T: [WTool, string][] = [["sel", "👆 Seç / taşı"], ["marq", "⬚ Kutuyla seç"], ["line", "／ Çizgi"], ["rect", "▭ Dikdörtgen"], ["poly", "⬠ Şekil"], ["circle", "◯ Daire"]];
          return (
            <div className="wzform wedpanel">
              <h3>✏️ Serbest düzenleme</h3>
              <div className="wedtools">
                {T.map(([k, l]) => <button key={k} className={we.tool === k ? "on" : ""} onClick={() => { we.setTool(k); we.setSel(null); we.setNote(k === "marq" ? "Basılı tutup sürükle: seçim kutusu. Soldan sağa: tamamen içine giren, sağdan sola: değen duvarlar turuncu olur; Delete ya da 🗑 ile hepsini sil." : k === "circle" ? "Daire: merkeze bas, sürükle (yarıçap), bırak. Sonra ✂️ Kes." : k === "line" ? "Çizgi: başlangıca tıkla, sonra köşelere tıkla (zincir). Rakam yazıp Enter: o uzunlukta çizer. Çift tık ya da Esc: bitir. Yatay/dikey ve duvar uçlarına kendiliğinden yapışır." : k === "rect" ? "Basılı tutup sürükle: dikdörtgen çizilir. Evin dışına taşırmak için “Evi dışa büyüt”ü seç." : k === "poly" ? "Köşelere sırayla tıkla (L, T, çokgen, ne istersen). İlk noktaya tıkla, çift tıkla ya da Enter: şekil kapanır. Evin dışına taşırmak için “Evi dışa büyüt”ü seç." : "Odaya tıkla: ölçüsünü yaz. Tutup sürükle: taşı ya da yer değiştir. Boş yerde basılı tutup sürükle: seçim kutusu."); }}>{l}</button>)}
                {we.tool === "poly" && <button className="primary" onClick={() => we.api.current.finishPoly()}>✓ Şekli kapat</button>}
                <button className={we.tool === "trim" ? "on" : ""} onClick={() => we.startTrim(fi)} title="Kesişen duvarları böler, sonra tıkladığın parçayı siler">✂️ Kes</button>
                <span className="rmwrap wedadd">
                  <button className={we.tool === "place" ? "on" : ""} onClick={() => setAddMenu((v) => !v)}>{we.tool === "place" && we.preset ? `➕ ${we.preset[0]} (Esc: çık)` : "➕ Oda ekle ▾"}</button>
                  {addMenu && (
                    <div className="rmmenu down" role="menu">
                      {ROOM_PRESETS.map(([n, w, d]) => (
                        <button key={n} role="menuitem" onClick={() => { we.setPreset([n, w, d]); we.setTool("place"); we.setSel(null); setAddMenu(false); we.setNote(`${n}: plana tıkla, oraya konur (iç ölçü ${f2(w)} × ${f2(d)} m). Sonra tıklayıp ölçüsünü değiştirebilirsin.`); }}>
                          {n} <em>{f2(w)}×{f2(d)} m</em>
                        </button>
                      ))}
                    </div>
                  )}
                </span>
                <button className={we.tool === "con" ? "on" : ""} onClick={() => { we.setTool(we.tool === "con" ? "sel" : "con"); we.setNote("🔗 Bağ: duvara ya da köşeye tıkla (en çok 2) → Paralel, Eşit, Dik, Yatay, Dikey, Ölçü bağı çıkar. Ctrl+tık da aynı işi yapar. Esc: çık."); }} title="Kalıcı bağ: paralel, eşit, dik, yatay, dikey, sabit ölçü (SolidWorks gibi). Ctrl+tık da olur">🔗 Bağ{we.ed && (we.ed.floors[fi]?.cons?.length ?? 0) > 0 ? ` (${we.ed.floors[fi].cons!.length})` : ""}</button>
                <button onClick={() => { if (window.confirm("Tüm katlardaki her şey silinsin, boş sayfa kalsın mı? (Arsa kalır. Geri al ile döner.)")) we.clearAll(); }} title="Boş sayfa: duvar, kapı, pencere, oda, eşya hepsi silinir">🧹 Temizle</button>
                <button onClick={we.undo} disabled={!we.hist.length} title="Ctrl+Z">↶ Geri al</button>
                <button onClick={we.redo} disabled={!we.fut.length} title="Ctrl+Y">↷ İleri al</button>
                <button className={we.dims ? "on" : ""} onClick={() => we.setDims(!we.dims)} title="Tüm duvar ölçülerini göster">📏 Ölçüler</button>
                <button onClick={() => we.api.current.fit()}>Sığdır</button>
              </div>
              <div className="wedsnap" title="Çizerken yakalama. Shift basılıyken geçici olarak kapanır.">
                <span>🧲 Yakalama:</span>
                <button className={we.snap.on ? "on" : ""} onClick={() => we.setSnap({ ...we.snap, on: !we.snap.on })}>{we.snap.on ? "Açık" : "Kapalı"}</button>
                {([["end", "Uç nokta"], ["mid", "Orta nokta"], ["ortho", "Yatay/dikey"], ["grid", "Izgara 10 cm"]] as const).map(([k, l]) => (
                  <button key={k} disabled={!we.snap.on} className={we.snap.on && we.snap[k] ? "on" : ""} onClick={() => we.setSnap({ ...we.snap, [k]: !we.snap[k] })}>{l}</button>
                ))}
              </div>
              {(we.tool === "rect" || we.tool === "poly" || we.tool === "line" || we.tool === "circle") && (
                <div className="wedext">
                  <button className={!we.ext ? "on" : ""} onClick={() => we.setExt(false)}>🏠 Evin içine (oda böl)</button>
                  <button className={we.ext ? "on" : ""} onClick={() => we.setExt(true)}>↔ Evi dışa büyüt / yeni şekil</button>
                </div>
              )}
              {we.note && <div className="wednote">{we.note}</div>}
              {(() => {
                const hb = efl ? houseBox(efl) : null;
                if (!hb) return null;
                const setHS = (w: number, d: number) => {
                  if (!(w >= 3 && d >= 3 && w <= 60 && d <= 60) || (Math.abs(w - hb.W) < 0.005 && Math.abs(d - hb.D) < 0.005)) return;
                  we.patchAll((f) => scaleHouse(f, hb, w, d), `Ev ${f2(w)} × ${f2(d)} m oldu; odalar orantılı değişti.`);
                  window.setTimeout(() => we.api.current.fit(), 30);
                };
                return (
                  <div className="wedhouse">
                    <b>🏠 Ev ölçüsü (dış, duvar dahil)</b>
                    <div className="row">
                      <label>En <input key={"hw" + f2(hb.W)} defaultValue={f2(hb.W)} inputMode="decimal" onBlur={(e) => setHS(n2(e.target.value), hb.D)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
                      <label>Boy <input key={"hd" + f2(hb.D)} defaultValue={f2(hb.D)} inputMode="decimal" onBlur={(e) => setHS(hb.W, n2(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
                      <span className="muted small">= {f2(hb.W * hb.D)} m²</span>
                    </div>
                    <span className="muted small">Bütün ev büyür/küçülür, odalar orantılı değişir. Kapı-pencere genişliği aynı kalır.</span>
                  </div>
                );
              })()}
              {(() => {
                const po = ed?.floors[0]?.porches?.[0];
                const setCols = (n: number) => {
                  if (!(n >= 2 && n <= 20)) return;
                  we.patchAll((f) => { const q = f.floors[0].porches?.[0]; if (q) { q.cols = n; q.colX = undefined; } return f; }, `Sundurma direk sayısı ${n} oldu.`);
                  setSty((v) => ({ ...v, porch: v.porch === "none" ? "arch" : v.porch, pcols: n }));
                };
                const remove = () => {
                  if (po) lastPorch.current = JSON.parse(JSON.stringify(po));
                  we.patchAll((f) => { f.floors[0].porches = []; return f; }, "Sundurma kaldırıldı. Beğenmezsen Geri al.");
                  setSty((v) => ({ ...v, porch: "none" }));
                };
                const add = () => {
                  const n0 = sty.pcols > 0 ? sty.pcols : 0;
                  we.patchAll((f) => {
                    const lp = lastPorch.current;
                    if (lp && f.floors[0].walls.some((q) => q.id === lp.wall)) {
                      f.floors[0].porches = [{ ...lp, cols: n0 >= 2 ? n0 : lp.cols }];
                      if (f.build && (f.build.plinth ?? 0) < 0.3) f.build = { ...f.build, plinth: 0.45 };
                      return f;
                    }
                    addPorch(f);
                    const fl0 = f.floors[0], pc = fl0.porches?.[0], w = pc && fl0.walls.find((q) => q.id === pc.wall);
                    if (pc && w) {
                      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
                      pc.w = Math.round((L - 0.1) * 10) / 10; pc.pos = L / 2; pc.arch = true; pc.roof = sty.proof; pc.concrete = true; pc.d = 2.4; pc.rail = sty.prail; pc.seat = false; pc.deco = sty.pdeco;
                      pc.cols = n0 >= 2 ? n0 : Math.max(2, Math.round(pc.w / 2.6) + 1) + (Math.max(2, Math.round(pc.w / 2.6) + 1) % 2);
                      fl0.stairs = fl0.stairs.filter((q) => !q.ext);
                    }
                    if (f.build && (f.build.plinth ?? 0) < 0.3) f.build = { ...f.build, plinth: 0.45 };
                    return f;
                  }, "Sundurma eklendi. Direk sayısını değiştirebilirsin.");
                  setSty((v) => ({ ...v, porch: v.porch === "none" ? "arch" : v.porch }));
                };
                return (
                  <div className="wedhouse">
                    <b>☂ Sundurma (giriş önü)</b>
                    {po ? (
                      <div className="row">
                        <label>Direk sayısı
                          <button onClick={() => setCols((po.cols ?? 4) - 1)} aria-label="Direk azalt">−</button>
                          <input key={"pc" + po.cols} type="number" min={2} max={20} defaultValue={po.cols ?? 4} onBlur={(e) => setCols(parseInt(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} style={{ width: 56 }} />
                          <button onClick={() => setCols((po.cols ?? 4) + 1)} aria-label="Direk artır">+</button>
                        </label>
                        <button className="danger" onClick={remove}>🗑 Sundurmayı çıkar</button>
                        <button onClick={() => we.patchAll((f) => { const q = f.floors[0].porches?.[0]; if (q) q.colX = undefined; return f; }, "Direkler eşit dağıtıldı.")}>↔ Eşit dağıt</button>
                        <span className="muted small">Direği 2D planda tutup kaydır.</span>
                      </div>
                    ) : (
                      <div className="row"><button onClick={add}>➕ Sundurma ekle</button><span className="muted small">Giriş tarafındaki dış duvara eklenir.</span></div>
                    )}
                  </div>
                );
              })()}
              {(() => {
                const aw = ed?.floors[0]?.awnings?.[0];
                const remove = () => { we.patchAll((f) => { f.floors[0].awnings = []; return f; }, "Kahve alanı kaldırıldı. Beğenmezsen Geri al."); setSty((v) => ({ ...v, cafe: false })); };
                const add = () => {
                  we.patchAll((f) => { if (!addAwning(f, sty.cafeOpen)) return f; return f; }, "Kahve alanı eklendi: tente + masa-sandalye. Manivelayla aç/kapat.");
                  setSty((v) => ({ ...v, cafe: true }));
                };
                const toggle = () => { we.patchAll((f) => { const q = f.floors[0].awnings?.[0]; if (q) q.open = !q.open; return f; }, aw?.open ? "Tente kapandı." : "Tente açıldı."); setSty((v) => ({ ...v, cafeOpen: !(aw?.open ?? v.cafeOpen) })); };
                return (
                  <div className="wedhouse">
                    <b>☕ Kahve alanı (tente + masa)</b>
                    {aw ? (
                      <div className="row">
                        <button onClick={toggle}>{aw.open ? "🔽 Tenteyi kapat (manivela)" : "🔼 Tenteyi aç (manivela)"}</button>
                        <button className="danger" onClick={remove}>🗑 Kaldır</button>
                      </div>
                    ) : (
                      <div className="row"><button onClick={add}>➕ Kahve alanı ekle</button><span className="muted small">Salon tarafındaki dış duvara eklenir.</span></div>
                    )}
                  </div>
                );
              })()}
              {we.selS && efl?.stairs.some((q) => q.id === we.selS) ? (() => {
                const q = efl.stairs.find((x) => x.id === we.selS)!;
                const K: [typeof q.kind, string][] = [["straight", "Düz"], ["L", "L dönüşlü"], ["U", "U dönüşlü"], ["spiral", "Döner"]];
                return (
                  <div className="wedroom">
                    <b>🪜 Merdiven</b>
                    <div className="wedtools">{K.map(([k, l]) => <button key={k} className={q.kind === k ? "on" : ""} onClick={() => we.stairOps.set(fi, q.id, { kind: k })}>{l}</button>)}</div>
                    <label className="wedlen">Genişlik <input key={"sw" + q.id + q.w} defaultValue={f2(q.w)} inputMode="decimal" onBlur={(e) => { const v = n2(e.target.value); if (v >= 0.6 && v <= 2) we.stairOps.set(fi, q.id, { w: v }); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /> m</label>
                    <div className="wedtools">
                      <button onClick={() => we.stairOps.set(fi, q.id, { rot: (q.rot + 90) % 360 })}>⟳ 90° döndür</button>
                      <button onClick={() => we.stairOps.set(fi, q.id, { mirror: !q.mirror })}>⇋ Aynala</button>
                    </div>
                    <span className="muted small">Tutup sürükle: taşı. Sağ tık: tüm seçenekler.</span>
                    <button className="danger" onClick={() => we.stairOps.del(fi, q.id)}>🗑 Merdiveni sil</button>
                  </div>
                );
              })() : sr ? (
                <div className="wedroom">
                  <div className="rmhead">
                    <input value={sr.name} onChange={(e) => { const v = e.target.value; we.patch(fi, (f) => ({ ...f, rooms: f.rooms.map((r) => (r.id === sr.id ? { ...r, name: v } : r)) })); }} aria-label="Oda adı" />
                    <button onClick={() => we.setSel(null)} aria-label="Kapat">✕</button>
                  </div>
                  <RoomEdit fl={efl} roomId={sr.id} onApply={(fn, nt) => we.patch(fi, (f) => fn(f), nt)} />
                  <button className="danger" onClick={() => { we.patch(fi, (f) => ({ ...f, rooms: f.rooms.filter((r) => r.id !== sr.id) })); we.setSel(null); }}>🗑 Odayı sil</button>
                </div>
              ) : we.selW && efl?.walls.some((w) => w.id === we.selW) ? (() => {
                const w = efl.walls.find((q) => q.id === we.selW)!;
                return (
                  <div className="wedroom">
                    <b>🧱 Duvar</b>
                    <label className="wedlen">Uzunluk <input key={"wl" + w.id + f2(Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y))} defaultValue={f2(Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y))} inputMode="decimal" onBlur={(e) => we.setWallLen(fi, w.id, n2(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /> m</label>
                    <span className="muted small">Fazla duvarı silersen iki alan birleşir (ör. eve eklediğin kanatla ev arasındaki duvar).</span>
                    <button className="danger" onClick={() => we.delWall(fi, w.id)}>🗑 Duvarı sil</button>
                  </div>
                );
              })() : we.tool === "sel" && <p className="muted small">Soldaki planda bir odaya ya da duvara tıkla.</p>}
              <div className="wnav">
                <button onClick={() => { if (ed) setDraft({ ed, key: specKey }); we.stop(); }} title="Düzenlemen saklanır: sihirbazda bir şey değiştirmezsen Serbest düzenle kaldığın yerden açar">◀ Sihirbaza dön</button>
                <button className="go" onClick={() => { if (!ed) return; setLocked(ed); setDraft({ ed, key: specKey }); we.stop(); setStep(LOCK_FROM); }}>İleri ▶</button>
              </div>
              {err && <div className="err">{err}</div>}
            </div>
          );
        })() : (
        <div className="wzform">
          <div className="wzsteps">
            {STEPS.map((t, i) => (
              <button key={t} disabled={!!locked && i < LOCK_FROM} className={step === i ? "on" : i < step ? "done" : ""} onClick={() => setStep(i)}><i>{i + 1}</i> {t}</button>
            ))}
          </div>
          {locked && (
            <div className="wzlock">
              <span>🔒 Plan serbest düzenlemeden geliyor. Şimdi çatıyı ve görünümü seç, sonra evi oluştur.</span>
              <div>
                <button onClick={() => { we.resume(locked); setLocked(null); setMode("2d"); }}>✏️ Düzenlemeye dön</button>
                <button onClick={() => { if (window.confirm("Elle düzenlenen plan bırakılsın, sihirbazın planına dönülsün mü?")) setLocked(null); }}>Sihirbaz planına dön</button>
              </div>
            </div>
          )}

          {step === 0 && (
            <section>
              {embed ? (
                <p className="muted small">Arsa: <b>{embed.plot.rupca ? `Rupça arsamız (${embed.plot.tri ? "1794" : "1618"} m²)` : `${embed.plot.w} × ${embed.plot.d} m`}</b>. Ev arsanın içinde en ferah yere yerleşir; soldan taşıyabilirsin.</p>
              ) : (
                <>
                            <h3>Arsan ne kadar?</h3>
                <div className="wzchips">
                  <button className={!s.ourPlot ? "on" : ""} onClick={() => upd({ ourPlot: false, plot2: false, plot3: false })}>📐 Ölçüyü kendim gireyim</button>
                  <button className={s.ourPlot && !s.plot2 && !s.plot3 ? "on" : ""} onClick={() => upd({ ourPlot: true, plot2: false, plot3: false })}>🗺 Bizim köy arsası (~1466 m²)</button>
                  <button className={s.ourPlot && s.plot2 ? "on" : ""} onClick={() => upd({ ourPlot: true, plot2: true, plot3: false })}>🗺 2. arsa (1735 m²)</button>
                  <button className={s.ourPlot && s.plot3 ? "on" : ""} onClick={() => upd({ ourPlot: true, plot2: false, plot3: true })}>🗺 3. arsa (1848 m²)</button>
                </div>
                {s.ourPlot ? (
                  <p className="muted small">Haritadan ölçülen 5 köşeli gerçek şekil kullanılır. Ev arsanın içinde en ferah yere otomatik yerleşir.</p>
                ) : (
                  <div className="wzrow">
                    <Num label="Arsa genişliği (m)" v={s.plotW} on={(n) => upd({ plotW: n })} min={6} max={200} step={1} />
                    <Num label="Arsa derinliği (m)" v={s.plotD} on={(n) => upd({ plotD: n })} min={6} max={200} step={1} />
                  </div>
                )}
                </>
              )}
              <h3>Kaç katlı?</h3>
              <div className="wzchips">
                {[1, 2, 3].map((n) => <button key={n} className={s.floors === n ? "on" : ""} onClick={() => setFloors(n)}>{n} kat</button>)}
              </div>
              <Num label="Kat yüksekliği (m)" v={s.height} on={(n) => upd({ height: n })} min={2.3} max={4} step={0.1} />
              <h3>Ev zeminden yüksekte mi? (kaide)</h3>
              <Num label="Zeminden yükseklik (cm)" v={Math.round(s.plinth * 100)} on={(n) => upd({ plinth: n / 100 })} min={0} max={250} step={10} />
              {s.plinth > 0.3 && <label className="wchk"><input type="checkbox" checked={s.entryStair} onChange={(e) => upd({ entryStair: e.target.checked })} /> Girişe dış merdiven koy</label>}
              {s.floors > 1 && (
                <>
                  <h3>Katlar arası merdiven</h3>
                  <label className="wchk"><input type="checkbox" checked={!!s.apartments} onChange={(e) => upd({ apartments: e.target.checked })} /> 🏢 Her kat ayrı daire: giriş merdiven holüne açılır, her katta holden daire kapısı</label>
              <label className="wchk"><input type="checkbox" checked={s.innerStair} onChange={(e) => upd({ innerStair: e.target.checked })} /> İç merdiven (hol içinde)</label>
                  <label className="wchk"><input type="checkbox" checked={s.upperExt} onChange={(e) => upd({ upperExt: e.target.checked })} /> 1. kata dış merdiven (sağ cephe)</label>
                </>
              )}
            </section>
          )}

          {step === 1 && (
            <section>
              <h3>Evin şekli</h3>
              <div className="wzchips">
                {SHAPES.map(([k, l]) => <button key={k} className={s.shape === k ? "on" : ""} onClick={() => pickShape(k)}>{l}</button>)}
              </div>
              <h3>{s.shape === "rect" ? "Evin dış ölçüsü" : "Ana blok"}</h3>
              {s.shape === "rect" && (
                <label className="wchk"><input type="checkbox" checked={s.autoSize} onChange={(e) => upd({ autoSize: e.target.checked, houseW: e.target.checked ? s.houseW : res.houseW, houseD: e.target.checked ? s.houseD : res.houseD })} /> Oda toplamına göre otomatik ({auto.W.toString().replace(".", ",")} × {auto.D.toString().replace(".", ",")} m)</label>
              )}
              {(s.shape !== "rect" || !s.autoSize) && (
                <div className="wzrow">
                  <Num label="Genişlik (m)" v={s.houseW} on={(n) => upd({ houseW: n })} min={4} max={40} step={0.5} />
                  <Num label="Derinlik (m)" v={s.houseD} on={(n) => upd({ houseD: n })} min={4} max={40} step={0.5} />
                </div>
              )}
              {s.shape !== "rect" && (
                <>
                  <h3>Kanatlar</h3>
                  <p className="wznote">Kanat, bir bloğun yanına eklenen dikdörtgendir. Birkaç kanatla istediğin şekli çıkarırsın. Kanatlar birbirinin üstüne binemez.</p>
                  {s.wings.map((g, gi) => (
                    <div className="wroom bal" key={g.id}>
                      <label className="wsel"><span>Bağlı blok</span>
                        <select value={g.to} onChange={(e) => patchWing(g.id, { to: +e.target.value })}>
                          <option value={0}>Ana blok</option>
                          {s.wings.slice(0, gi).map((_, k) => <option key={k} value={k + 1}>Kanat {k + 1}</option>)}
                        </select></label>
                      <label className="wsel"><span>Hangi cephe</span>
                        <select value={g.side} onChange={(e) => patchWing(g.id, { side: e.target.value as WWing["side"] })}>
                          {(Object.keys(SIDE_LABEL) as (keyof typeof SIDE_LABEL)[]).map((k) => <option key={k} value={k}>{SIDE_LABEL[k]}</option>)}
                        </select></label>
                      <label className="wsel"><span>Hizalama</span>
                        <select value={g.align} onChange={(e) => patchWing(g.id, { align: +e.target.value as WWing["align"] })}>
                          <option value={0}>Başta</option><option value={0.5}>Ortada</option><option value={1}>Sonda</option>
                        </select></label>
                      <label className="wchk"><input type="checkbox" checked={!!g.upper} onChange={(e) => patchWing(g.id, { upper: e.target.checked })} /> Sadece üst katta (üst kat çıkıntı yapar, altı boş kalır)</label>
                      <span className="wzarea">Kanat {gi + 1}: {(g.w * g.d).toFixed(1).replace(".", ",")} m²</span>
                      <Num label="Genişlik (m)" v={g.w} on={(n) => patchWing(g.id, { w: n })} min={2.5} max={30} step={0.5} />
                      <Num label="Derinlik (m)" v={g.d} on={(n) => patchWing(g.id, { d: n })} min={2.5} max={30} step={0.5} />
                      <button className="wdel" aria-label="Kanadı sil" onClick={() => delWing(gi)}>🗑</button>
                    </div>
                  ))}
                  <button className="wadd" onClick={() => upd({ wings: [...s.wings, { id: newId(), to: 0, side: "E", align: 0, w: 4, d: 4 }], shape: "custom" })}>+ Kanat ekle</button>
                </>
              )}
              <p className="wznote">Toplam yerleşim: {res.houseW.toFixed(1).replace(".", ",")} × {res.houseD.toFixed(1).replace(".", ",")} m kutu içinde, zemin kat odaları {res.rooms.filter((r) => r.floor === 0).reduce((a, r) => a + r.a, 0).toFixed(1).replace(".", ",")} m².</p>
            </section>
          )}

          {step === 2 && (
            <section>
              <label className="wchk wcor"><input type="checkbox" checked={s.corridor === true} onChange={(e) => upd({ corridor: e.target.checked })} /> 🚪 <b>Hol / koridor</b>: ana giriş hole açılır, her odaya holden kapıyla girilir</label>
              {s.floors > 1 && (
                <div className="wzchips">
                  {Array.from({ length: s.floors }, (_, i) => <button key={i} className={fl === i ? "on" : ""} onClick={() => setFl(i)}>{floorName(i)}</button>)}
                </div>
              )}
              <h3>{floorName(fl)} odaları</h3>
              <div className="wzchips small">
                <span>Hazır:</span>
                {PRESETS.map((p) => <button key={p.name} onClick={() => setRooms(fl, p.types.map(mkRoom))}>{p.name}</button>)}
              </div>
              {rooms.map((r, ri) => (
                <div className={"wroom" + (hot === r.id ? " hot" : "")} key={r.id} data-wroom={r.id}>
                  <select value={r.type} onChange={(e) => patchRoom(r.id, { type: e.target.value as RoomType, w: RT[e.target.value as RoomType].w, d: RT[e.target.value as RoomType].d })} aria-label="Oda türü">
                    {(Object.keys(RT) as RoomType[]).map((k) => <option key={k} value={k}>{RT[k].name}</option>)}
                  </select>
                  <Num label="En (m)" v={r.w} on={(n) => patchRoom(r.id, { w: n })} min={1} max={15} step={0.1} />
                  <Num label="Boy (m)" v={r.d} on={(n) => patchRoom(r.id, { d: n })} min={1} max={15} step={0.1} />
                  <button className="wdel" aria-label="Odayı sil" onClick={() => setRooms(fl, rooms.filter((x) => x.id !== r.id))}>🗑</button>
                  <div className="wopts">
                    <button aria-label="Yukarı taşı" disabled={ri === 0} onClick={() => moveRoom(ri, -1)}>▲</button>
                    <button aria-label="Aşağı taşı" disabled={ri === rooms.length - 1} onClick={() => moveRoom(ri, 1)}>▼</button>
                    <label>Yer
                      <select value={r.band ?? ""} onChange={(e) => patchRoom(r.id, { band: (e.target.value || undefined) as WRoom["band"] })} aria-label="Odanın yeri">
                        <option value="">Otomatik</option><option value="S">Ön (yol)</option><option value="N">Arka</option>
                      </select></label>
                    {s.wings.length > 0 && (
                      <label>Blok
                        <select value={r.block ?? ""} onChange={(e) => patchRoom(r.id, { block: e.target.value === "" ? undefined : +e.target.value })} aria-label="Odanın bloğu">
                          <option value="">Otomatik</option><option value={0}>Ana blok</option>
                          {s.wings.map((_, k) => <option key={k} value={k + 1}>Kanat {k + 1}</option>)}
                        </select></label>
                    )}
                    <label>Eşya yönü
                      <select value={r.turn ?? 0} onChange={(e) => patchRoom(r.id, { turn: +e.target.value as WRoom["turn"] })} aria-label="Eşya yönü">
                        <option value={0}>Normal</option><option value={1}>Yatay ayna</option><option value={2}>Dikey ayna</option><option value={3}>180° çevir</option>
                      </select></label>
                  </div>
                </div>
              ))}
              <div className="wzchips small">
                <span>+ Ekle:</span>
                {(Object.keys(RT) as RoomType[]).map((k) => <button key={k} onClick={() => setRooms(fl, [...rooms, mkRoom(k)])}>{RT[k].name}</button>)}
              </div>
              <p className="wznote">Ölçüler istek olarak alınır; odalar birbirine oranlanıp sığdırılır. Sıra (▲ ▼) soldan sağa dizilişi, “Yer” ön/arka bölgeyi, “Eşya yönü” odadaki eşyaların yönünü belirler. Gerçek ölçüleri aşağıda görürsün.</p>
              {res.full.floors[fi] && (
                <div className="wzlist">
                  {res.rooms.filter((r) => r.floor === Math.min(fl, res.full.floors.length - 1)).map((r, i) => (
                    <div key={i} className={r.a < r.want * 0.8 || r.a > r.want * 1.25 ? "off" : ""}><span>{r.name}</span><b>{r.w.toFixed(1).replace(".", ",")} × {r.d.toFixed(1).replace(".", ",")} m = {r.a.toFixed(1).replace(".", ",")} m²</b></div>
                  ))}
                </div>
              )}
            </section>
          )}

          {step === 3 && (
            <section>
              <h3>Balkon ister misin?</h3>
              {s.balconies.length === 0 && <p className="wznote">Balkon yok. Eklemek için aşağıya dokun.</p>}
              {s.balconies.map((b) => (
                <div className="wroom bal" key={b.id}>
                  <label className="wsel"><span>Kat</span>
                    <select value={b.floor} onChange={(e) => patchBal(b.id, { floor: +e.target.value })}>
                      {Array.from({ length: s.floors }, (_, i) => <option key={i} value={i}>{floorName(i)}</option>)}
                    </select></label>
                  <label className="wsel"><span>Cephe</span>
                    <select value={b.side} onChange={(e) => patchBal(b.id, { side: e.target.value as WBalcony["side"] })}>
                      {(Object.keys(SIDES) as (keyof typeof SIDES)[]).map((k) => <option key={k} value={k}>{SIDES[k]}</option>)}
                    </select></label>
                  <Num label="Genişlik (m)" v={b.w} on={(n) => patchBal(b.id, { w: n })} min={1} max={10} step={0.1} />
                  <Num label="Çıkma (m)" v={b.d} on={(n) => patchBal(b.id, { d: n })} min={0.8} max={3} step={0.1} />
                  <span className="wzarea">{(b.w * b.d).toFixed(1).replace(".", ",")} m²</span>
                  <button className="wdel" aria-label="Balkonu sil" onClick={() => upd({ balconies: s.balconies.filter((x) => x.id !== b.id) })}>🗑</button>
                </div>
              ))}
              <button className="wadd" onClick={() => upd({ balconies: [...s.balconies, { id: newId(), floor: Math.min(1, s.floors - 1), side: "S", w: 2.4, d: 1.2 }] })}>+ Balkon ekle</button>
            </section>
          )}

          {step === 4 && (
            <section>
              <h3>Çatı</h3>
              <div className="wzchips">
                {([["gable", "Beşik"], ["hip", "Kırma (4 yön)"], ["pyramid", "Piramit (4 yön, tek tepe)"], ["halfhip", "Yarım kırma"], ["mansard", "Mansard (kırık, 4 yön)"], ["shed", "Tek eğimli"], ["flat", "Düz"], ["none", "Yok"]] as [WSpec["roof"], string][]).map(([k, l]) => <button key={k} className={s.roof === k ? "on" : ""} onClick={() => upd({ roof: k })}>{l}</button>)}
              </div>
              {s.roof !== "flat" && s.roof !== "none" && <Num label="Çatı eğimi (°)" v={s.pitch} on={(n) => upd({ pitch: n })} min={10} max={60} step={1} />}
              <label className="wchk"><input type="checkbox" checked={s.furnish} onChange={(e) => upd({ furnish: e.target.checked })} /> Eşyaları da yerleştir</label>
              <h3>Görünüm</h3>
              <label className="wchk"><input type="checkbox" checked={sty.on} onChange={(e) => setSty({ ...sty, on: e.target.checked })} /> Hazır dış görünüm uygula (cephe, pencere, çit…)</label>
              {sty.on && STY_ROWS.filter((row) => !((row.k === "pfull" || row.k === "proof" || row.k === "pdeco" || row.k === "prail") && sty.porch === "none") && !(row.k === "cafeOpen" && !sty.cafe)).map((row) => (
                <div key={row.k} className="qhrow">
                  <h4>{row.t}</h4>
                  <div className="wzchips">
                    {row.o.map(([v, l]) => <button key={String(v)} className={sty[row.k] === v ? "on" : ""} onClick={() => { setSty({ ...sty, [row.k]: v }); setMode("3d"); if (row.k === "porch" && v !== "none" && s.plinth < 0.3) upd({ plinth: 0.45 }); }}>{l}</button>)}
                  </div>
                </div>
              ))}
              {sty.on && sty.porch !== "none" && (
                <div className="qhrow">
                  <h4>Direk sayısı</h4>
                  <div className="wzchips">
                    <button className={sty.pcols === 0 ? "on" : ""} onClick={() => { setSty({ ...sty, pcols: 0 }); setMode("3d"); }}>Otomatik</button>
                    <label className="wedlen">Elle: <input type="number" min={2} max={20} value={sty.pcols || ""} placeholder="ör. 6" onChange={(e) => { const n = parseInt(e.target.value); setSty({ ...sty, pcols: n >= 2 && n <= 20 ? n : 0 }); setMode("3d"); }} /> direk</label>
                  </div>
                </div>
              )}
              {sty.on && res.full.floors.length > 1 && <label className="wchk"><input type="checkbox" checked={sty.cantilever > 0} onChange={(e) => setSty({ ...sty, cantilever: e.target.checked ? 0.6 : 0 })} /> Üst kat 60 cm çıkmalı</label>}
            </section>
          )}

          {step === 5 && (() => {
            const st = sty.site;
            const set = (p: Partial<SiteSpec>) => { setSty({ ...sty, site: { ...st, ...p, touched: true } }); setMode("3d"); };
            const setG = (p: Partial<SiteSpec["garage"]>) => set({ garage: { ...st.garage, ...p } });
            const setH = (p: Partial<SiteSpec["hobi"]>) => set({ hobi: { ...st.hobi, ...p } });
            const roofChips = (cur: GarageRoof, on: (r: GarageRoof) => void) => (
              <div className="wzchips">{GARAGE_ROOFS.map((r) => <button key={r.key} className={cur === r.key ? "on" : ""} onClick={() => on(r.key)}>{r.label}</button>)}</div>
            );
            const colorChips = (cur: string, on: (c: string) => void) => (
              <div className="wzchips">{SITE_COLORS.map(([c, l]) => <button key={c} className={cur === c ? "on" : ""} onClick={() => on(c)}>{c !== "same" && <i className="swatch" style={{ background: c }} />}{l}</button>)}</div>
            );
            return (
              <section>
                <p className="muted small">Burada seçtiklerin evin arsasına konur. Garaj ve hobi yeri evin sıvasıyla aynı gelir, istersen rengini değiştir. Haritada tutup sürükleyerek yerlerini değiştir; sonra 3D'de de taşınabilir.</p>
                <SiteMap full={fullV} onMove={(k, x, y) => (k === "garage" ? setG({ x, y }) : setH({ x, y }))} sel={siteSel} onSel={setSiteSel} />
                <h3>Arsa çiti</h3>
                <div className="wzchips">
                  <button className={st.fence === "yok" ? "on" : ""} onClick={() => set({ fence: "yok" })}>Çit yok</button>
                  {FENCES.map((f) => <button key={f.key} className={st.fence === f.key ? "on" : ""} onClick={() => set({ fence: f.key })}>{f.name}</button>)}
                </div>
                {st.fence !== "yok" && (<>
                  <h4>Araç kapısı</h4>
                  <div className="wzchips">
                    <button className={st.gate === "yok" ? "on" : ""} onClick={() => set({ gate: "yok" })}>Yok</button>
                    {GATE_KINDS.map((g) => <button key={g.key} className={st.gate === g.key ? "on" : ""} onClick={() => set({ gate: g.key })}>{g.name}</button>)}
                  </div>
                </>)}
                <h3 className={siteSel === "garage" ? "siteon" : ""} onClick={() => setSiteSel("garage")}>🚗 Garaj</h3>
                <div className="wzchips">
                  <button className={!st.garage.on ? "on" : ""} onClick={() => setG({ on: false })}>Yok</button>
                  {(["g1", "g2", "g2w"] as GarageKind[]).map((k) => <button key={k} className={st.garage.on && st.garage.kind === k ? "on" : ""} onClick={() => { setG({ on: true, kind: k, x: undefined, y: undefined }); setSiteSel("garage"); }}>{GARAGE_LABEL[k]}</button>)}
                  <button className={st.garage.on && st.garage.kind === "ozel" ? "on" : ""} onClick={() => { setG({ on: true, kind: "ozel", x: undefined, y: undefined }); setSiteSel("garage"); }}>Özel ölçü (çelik kepenkli)</button>
                </div>
                {st.garage.on && (<>
                  <h4>Garaj çatısı</h4>
                  {roofChips(st.garage.roof, (r) => setG({ roof: r }))}
                  <h4>Garaj rengi</h4>
                  {colorChips(st.garage.color, (c) => setG({ color: c }))}
                  {st.garage.kind === "ozel" ? (
                    <div className="wzgrid">
                      <Num label="Genişlik (m)" v={st.garage.w} on={(n) => setG({ w: n })} min={3} max={12} step={0.1} />
                      <Num label="Derinlik (m)" v={st.garage.d} on={(n) => setG({ d: n })} min={4} max={14} step={0.1} />
                      <Num label="Yükseklik (m)" v={st.garage.h} on={(n) => setG({ h: n })} min={2.2} max={4.5} step={0.1} />
                    </div>
                  ) : (
                    <label className="wchk"><input type="checkbox" checked={st.garage.cars} onChange={(e) => setG({ cars: e.target.checked })} /> İçine örnek araba koy</label>
                  )}
                </>)}
                <h3 className={siteSel === "hobi" ? "siteon" : ""} onClick={() => setSiteSel("hobi")}>🛠 Hobi yeri</h3>
                <div className="wzchips">
                  <button className={!st.hobi.on ? "on" : ""} onClick={() => setH({ on: false })}>Yok</button>
                  <button className={st.hobi.on ? "on" : ""} onClick={() => { setH({ on: true, x: undefined, y: undefined }); setSiteSel("hobi"); }}>Var</button>
                </div>
                {st.hobi.on && (<>
                  <h4>Hobi yeri çatısı</h4>
                  {roofChips(st.hobi.roof, (r) => setH({ roof: r }))}
                  <h4>Hobi yeri rengi</h4>
                  {colorChips(st.hobi.color, (c) => setH({ color: c }))}
                  <div className="wzgrid">
                    <Num label="Genişlik (m)" v={st.hobi.w} on={(n) => setH({ w: n })} min={3} max={14} step={0.5} />
                    <Num label="Derinlik (m)" v={st.hobi.d} on={(n) => setH({ d: n })} min={3} max={16} step={0.5} />
                  </div>
                </>)}
                {st.touched && <button className="wsmall" onClick={() => { if (window.confirm("Çit, garaj ve hobi yeri seçimleri sıfırlansın mı?")) setSty({ ...sty, site: SITE0 }); }}>↩ Seçimleri sıfırla</button>}
                {!embed && (<>
                <h3>Evin adı</h3>
                <input className="wname" placeholder="örn. Alternatif A" value={name} onChange={(e) => setName(e.target.value)} />
                </>)}
                {bad.length > 0 && <p className="wznote">ℹ️ {bad.length} odanın ölçüsü istenenden belirgin farklı çıktı (2. adımda turuncu). Ev ölçüsünü büyütebilir ya da odaları küçültebilirsin.</p>}
              </section>
            );
          })()}

          {res.warnings.length > 0 && <div className="wwarn">{res.warnings.map((w, i) => <div key={i}>⚠️ {w}</div>)}</div>}
          {err && <div className="err">{err}</div>}

          <div className="wnav">
            <button onClick={() => setStep((x) => Math.max(0, x - 1))} disabled={step === 0}>◀ Geri</button>
            {step < STEPS.length - 1 ? (
              <button className="go" onClick={() => setStep((x) => x + 1)}>İleri ▶</button>
            ) : (
              <button className="go" onClick={() => create()} disabled={busy}>{busy ? (embed?.projectId ? "Güncelleniyor…" : "Oluşturuluyor…") : embed?.projectId ? "✅ Evi güncelle ve aç" : "✅ Evi oluştur ve aç"}</button>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
