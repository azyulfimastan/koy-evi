"use client";
/* Sihirbaz ekranında serbest 2D düzenleme: odaya tıkla-ölçü, sürükle-taşı/yer değiştir, dikdörtgen ve şekil çiz, duvarları kes */
import { useEffect, useMemo, useRef, useState } from "react";
import { trimAt as trimWallAt, slideWall, trimRange } from "@/lib/wallops";
import type { Floor, FullData, Pt } from "@/lib/types";
import { uid } from "@/lib/types";
import type { Balcony, Wall } from "@/lib/types";
import { balconyRect } from "@/lib/balcony";
import { porchColXs } from "@/lib/porch";
import { inRegion, rasterize, regionAt } from "@/lib/rooms";
import { boxCorners, frameAngle, inBox, mainWalls, moveRoom, roomBox, standalone, swapRooms, vecToLocal } from "@/lib/roomOps";
import type { RoomBox } from "@/lib/roomOps";
import { autoRooms, cutWalls } from "@/lib/wallCut";
import { stairBox, stairRise } from "@/lib/stairs";
import { applyCons, CON_LABEL, CON_SYM, type Con } from "@/lib/cons";
import { dressRooms, furnishRoom, roomKind } from "@/lib/furnish";
import { itemLocal } from "@/lib/furniture";
import type { Opening, Stair } from "@/lib/types";

export type WTool = "sel" | "marq" | "line" | "rect" | "poly" | "circle" | "trim" | "place" | "con";
export const ROOM_PRESETS: [string, number, number][] = [["Yatak odası", 3.6, 4], ["Çocuk odası", 3.2, 3.5], ["Salon", 5, 4.5], ["Mutfak", 3.5, 3.5], ["Banyo", 2.2, 2.6], ["WC", 1.3, 1.7], ["Hol", 3, 2], ["Koridor", 4, 1.2], ["Antre", 3, 1.6], ["Çalışma odası", 3, 3.2], ["Kiler / depo", 2, 2], ["Boş oda", 4, 3.5]];
const rotP = (p: Pt, a: number): Pt => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
/** merkez c, iç ölçü w×d, duvar kalınlığı t, evin açısı th: duvar orta çizgisi köşeleri */
export const roomRect = (c: Pt, w: number, d: number, t: number, th: number): Pt[] => {
  const W = (w + t) / 2, D = (d + t) / 2;
  return [[-W, -D], [W, -D], [W, D], [-W, D]].map(([x, y]) => { const q = rotP({ x, y }, th); return { x: r3(c.x + q.x), y: r3(c.y + q.y) }; });
};
const COLORS = ["#f2d9a6", "#bfe0c4", "#c9d9f0", "#f0c9c9", "#e4d0f0", "#f0e6a8"];
const W = 520, H = 380;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const fm = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
const G = 0.1; // ızgara (m)
const sn = (p: Pt): Pt => ({ x: r3(Math.round(p.x / G) * G), y: r3(Math.round(p.y / G) * G) });

/** Düzenleme durumu (Wizard tutar) */
export function useWizEdit(onDone?: () => void) {
  const [ed, setEd] = useState<FullData | null>(null);
  const [hist, setHist] = useState<FullData[]>([]);
  const [fut, setFut] = useState<FullData[]>([]);
  /** çizim yakalamaları */
  const [snap, setSnap] = useState({ on: true, end: true, mid: true, ortho: true, grid: true });
  /** tüm duvar ölçülerini göster */
  const [dims, setDims] = useState(true);
  const [tool, setTool] = useState<WTool>("sel");
  const [sel, setSel] = useState<string | null>(null);
  /** seçili merdiven */
  const [selS, setSelS] = useState<string | null>(null);
  /** seçili duvar */
  const [selW, setSelW] = useState<string | null>(null);
  /** çizilen şekil evi dışa doğru büyütsün mü (dışarıda kalan parçalar silinmez) */
  const [ext, setExt] = useState(false);
  const [note, setNote] = useState("");
  const rectNew = useRef(new Set<string>());
  /** saklanan düzenlemeye kaldığı yerden devam */
  const resume = (f: FullData) => { setEd(f); setHist([]); setFut([]); setSel(null); setTool("sel"); rectNew.current = new Set(); setNote("↺ Kaldığın yerden devam ediyorsun."); };
  const start = (f: FullData) => { setEd(JSON.parse(JSON.stringify(f))); setHist([]); setFut([]); setSel(null); setTool("sel"); rectNew.current = new Set(); setNote("Odaya tıkla: ölçüsünü yaz. Tutup sürükle: taşı ya da yer değiştir. Boş yerde / köşeden basılı tutup sürükle: seçim kutusu (soldan sağa: içine tamamen giren, sağdan sola: değen duvarlar). Kapı/pencereyi tutup duvar boyunca kaydır."); };
  const stop = () => { setEd(null); setHist([]); setSel(null); onDone?.(); };
  /** fi katına değişiklik uygula (geri alınabilir) */
  /** ölçü kutusundan gelen düzenlemede duvarın iki ucu da sabit kalsın (bağlı öbür duvarlar ona uysun) */
  const pinRef = useRef<Pt[]>([]);
  const patch = (fi: number, fn: (fl: Floor) => Floor, nt?: string) => {
    const pins = pinRef.current;
    pinRef.current = [];
    setEd((cur) => {
      if (!cur) return cur;
      const q = cur.floors[fi];
      let nx = fn(q);
      if (q.cons?.length || nx.cons?.length) {
        const r = applyCons(q, nx, pins);
        if (!r.ok) { setNote("⚠️ Bu değişiklik koyduğun bağlarla çelişiyor, uygulanmadı. Bağı kaldırıp tekrar dene (🔗 Bağ)."); return cur; }
        nx = r.floor;
      }
      setHist((h) => [...h.slice(-40), cur]);
      setFut([]);
      return { ...cur, floors: cur.floors.map((f, i) => (i === fi ? nx : f)) };
    });
    if (nt) setNote(nt);
  };
  const patchAll = (fn: (f: FullData) => FullData, nt?: string) => {
    setEd((cur) => { if (!cur) return cur; setHist((h) => [...h.slice(-40), cur]); setFut([]); return fn(cur); });
    if (nt) setNote(nt);
  };
  const edRef = useRef(ed);
  edRef.current = ed;
  const undo = () => setHist((h) => { if (!h.length) return h; const cur = edRef.current; if (cur) setFut((f) => [...f, cur]); setEd(h[h.length - 1]); return h.slice(0, -1); });
  const redo = () => setFut((f) => { if (!f.length) return f; const cur = edRef.current; if (cur) setHist((h) => [...h, cur]); setEd(f[f.length - 1]); return f.slice(0, -1); });
  /** akıllı ölçü: duvarın b ucunu yeni uzunluğa taşı; o uca bağlı duvarlar da gelir */
  const setWallLen = (fi: number, id: string, L: number) => {
    if (!(L >= 0.2 && L <= 100)) return;
    const w0 = edRef.current?.floors[fi]?.walls.find((q) => q.id === id);
    if (w0) {
      const L0 = Math.hypot(w0.b.x - w0.a.x, w0.b.y - w0.a.y) || 1;
      pinRef.current = [w0.a, { x: r3(w0.a.x + ((w0.b.x - w0.a.x) / L0) * L), y: r3(w0.a.y + ((w0.b.y - w0.a.y) / L0) * L) }];
    }
    patch(fi, (fl) => {
      const w = fl.walls.find((q) => q.id === id);
      if (!w) return fl;
      const L0 = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
      const nb = { x: r3(w.a.x + ((w.b.x - w.a.x) / L0) * L), y: r3(w.a.y + ((w.b.y - w.a.y) / L0) * L) };
      const ob = w.b, near = (p: Pt) => Math.hypot(p.x - ob.x, p.y - ob.y) < 0.01;
      // bu duvarın sabit ölçü bağı varsa yeni ölçüye güncellenir
      const cons = fl.cons?.map((c) => (c.k === "len" && c.r[0].w === id ? { ...c, v: L } : c));
      return { ...fl, ...(cons ? { cons } : {}), walls: fl.walls.map((q) => (q.id === id ? { ...q, b: nb } : { ...q, a: near(q.a) ? nb : q.a, b: near(q.b) ? nb : q.b })) };
    }, `Duvar ${fm(L)} m yapıldı. Bağlı duvarlar da uzadı/kısaldı.`);
  };
  /** kalıcı bağ ekle (paralel, eşit, dik, yatay, dikey, sabit ölçü...) */
  const addCon = (fi: number, c: Con) => {
    patch(fi, (fl) => ({ ...fl, cons: [...(fl.cons ?? []).filter((q) => !(q.k === c.k && q.r.length === c.r.length && q.r.every((r, i) => r.w === c.r[i].w && r.e === c.r[i].e))), c] }), `🔗 ${CON_LABEL[c.k]} bağı eklendi. Artık ölçü değişince bağlı parçalar birlikte oynar. Beğenmezsen Geri al.`);
  };
  const delCon = (fi: number, id: string) => patch(fi, (fl) => ({ ...fl, cons: (fl.cons ?? []).filter((q) => q.id !== id) }), "Bağ kaldırıldı.");
  /** boş sayfa: tüm katlardaki her şey silinir (arsa kalır) */
  const clearAll = () => patchAll((f) => ({ ...f, floors: f.floors.map((fl) => ({ ...fl, walls: [], openings: [], rooms: [], stairs: [], items: [], cols: [], balconies: [], porches: [], awnings: [], cons: [] })) }), "🧹 Sayfa temizlendi. Dikdörtgen / Çizgi / Şekil ile çizmeye başla. Beğenmezsen Geri al.");
  /** kapalı bir bölgeyi oda yap ve adını ver */
  const createRoom = (fi: number, p: Pt, name: string) => {
    const nm = name.trim() || "Oda";
    patch(fi, (fl) => ({ ...fl, rooms: dressRooms([...fl.rooms, { id: uid(), name: nm, seed: { x: r3(p.x), y: r3(p.y) }, color: COLORS[fl.rooms.length % COLORS.length] }]) }), `🏠 "${nm}" odası oluşturuldu. Sağ tık → 🛋 Eşyayla doldur.`);
  };
  /** odayı hazır eşyalarla doldur (eskiler silinir) */
  const furnishRoomOp = (fi: number, roomId: string) => {
    const fl = edRef.current?.floors[fi];
    const room = fl?.rooms.find((q) => q.id === roomId);
    if (!fl || !room) return;
    if (!roomKind(room.name)) { setNote(`"${room.name}" için hazır düzen yok. Odaya Salon, Mutfak, Yatak odası, Çocuk odası, Banyo, WC, Çalışma gibi bir ad ver.`); return; }
    const reg = regionAt(rasterize(fl.walls), room.seed);
    const rest = fl.items.filter((it) => !inRegion(reg, it));
    const its = furnishRoom({ ...fl, items: rest }, roomId, uid);
    if (!its.length) { setNote("Bu odaya hazır eşyalar sığmadı (oda küçük ya da kapılar engelliyor)."); return; }
    patch(fi, (f) => ({ ...f, rooms: dressRooms(f.rooms.map((q) => (q.id === roomId ? { ...q, floor: undefined } : q))), items: [...rest, ...its] }), `🛋 ${room.name}: ${its.length} eşya yerleştirildi. Eşyayı basılı tutup sürükleyerek taşıyabilirsin.`);
  };
  const clearRoomItems = (fi: number, roomId: string) => {
    const fl = edRef.current?.floors[fi];
    const room = fl?.rooms.find((q) => q.id === roomId);
    if (!fl || !room) return;
    const reg = regionAt(rasterize(fl.walls), room.seed);
    patch(fi, (f) => ({ ...f, items: f.items.filter((it) => !inRegion(reg, it)) }), `${room.name}: eşyalar silindi.`);
  };
  const itemOps = {
    move: (fi: number, id: string, x: number, y: number) => patch(fi, (f) => ({ ...f, items: f.items.map((q) => (q.id === id ? { ...q, x: r3(x), y: r3(y) } : q)) }), "Eşya taşındı. Beğenmezsen Geri al."),
    rot: (fi: number, id: string) => patch(fi, (f) => ({ ...f, items: f.items.map((q) => (q.id === id ? { ...q, rot: (q.rot + 90) % 360 } : q)) }), "Eşya 90° döndü."),
    del: (fi: number, id: string) => patch(fi, (f) => ({ ...f, items: f.items.filter((q) => q.id !== id) }), "Eşya silindi."),
  };
  /** Kes aracı: önce kesişen her şeyi böl, sonra tıklanan parçalar silinir */
  const startTrim = (fi: number) => {
    setTool("trim"); setSel(null); setSelW(null);
    const cur = edRef.current?.floors[fi];
    if (!cur) return;
    const nw = rectNew.current;
    const old = new Set(cur.walls.filter((w) => !nw.has(w.id)).map((w) => w.id));
    const r = cutWalls(cur.walls, cur.openings, uid, nw.size && old.size ? old : undefined);
    if (r.cuts || r.removed) {
      const rooms = autoRooms(r.walls, cur.rooms, uid, COLORS);
      rectNew.current = new Set();
      patch(fi, (fl) => ({ ...fl, walls: r.walls, openings: r.openings, rooms }), `✂️ ${r.cuts} yerden bölündü${r.removed ? `, dışarıda kalan ${r.removed} parça silindi` : ""}. Şimdi silmek istediğin çizgi parçasına tıkla (kırmızı yanan). Bitince 👆 Seç.`);
    } else setNote("✂️ Silmek istediğin çizgi parçasına tıkla (kırmızı yanan). Bitince 👆 Seç.");
  };
  const cut = (fi: number) => {
    if (!ed) return;
    const cur = ed.floors[fi];
    const nw = rectNew.current;
    const old = new Set(cur.walls.filter((w) => !nw.has(w.id)).map((w) => w.id));
    const r = cutWalls(cur.walls, cur.openings, uid, nw.size && old.size ? old : undefined);
    if (!r.cuts && !r.removed) { setNote("Kesişen duvar bulunamadı."); return; }
    const rooms = autoRooms(r.walls, cur.rooms, uid, COLORS);
    rectNew.current = new Set();
    patch(fi, (fl) => ({ ...fl, walls: r.walls, openings: r.openings, rooms }), `✂️ ${r.cuts} yerden kesildi${r.removed ? `, dışarıda kalan ${r.removed} parça silindi` : ""}${rooms.length > cur.rooms.length ? `, ${rooms.length - cur.rooms.length} yeni oda` : ""}. Beğenmezsen Geri al.`);
  };
  const [preset, setPreset] = useState<[string, number, number] | null>(null);
  /** hazır oda koy: duvarları ekle, kes, adını ver; içine düştüğü odanın adı korunur */
  const placeRoom = (fi: number, name: string, w: number, d: number, c: Pt) => {
    const cur = edRef.current?.floors[fi];
    if (!cur) return;
    const th = frameAngle({ walls: mainWalls(cur) });
    const pts = roomRect(c, w, d, edRef.current!.defT, th);
    const ras0 = cur.walls.length ? rasterize(cur.walls) : null;
    const host = ras0 ? cur.rooms.find((r) => { const g = regionAt(ras0, r.seed); return g && !g.open && inRegion(g, c); }) : undefined;
    const hostReg = host && ras0 ? regionAt(ras0, host.seed) : null;
    const grp = uid();
    const nw = pts.map((a, k) => ({ id: uid(), a, b: pts[(k + 1) % 4], t: edRef.current!.defT, color: "#7a7266", grp }));
    const walls0 = [...cur.walls, ...nw];
    const old = new Set(cur.walls.map((q) => q.id));
    const r = cutWalls(walls0, cur.openings, uid, old.size ? old : undefined);
    const inNew = (p: Pt) => { const l = rotP({ x: p.x - c.x, y: p.y - c.y }, -th); return Math.abs(l.x) <= (w + 0.3) / 2 && Math.abs(l.y) <= (d + 0.3) / 2; };
    let rooms = cur.rooms.map((rm) => {
      if (rm !== host || !inNew(rm.seed) || !hostReg) return rm;
      // ev sahibi odanın adı kalsın: tohumunu yeni odanın dışına taşı
      for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
        const q = { x: hostReg.x0 + (hostReg.w * i) / 12, y: hostReg.y0 + (hostReg.h * j) / 12 };
        if (inRegion(hostReg, q) && !inNew(q)) return { ...rm, seed: { x: r3(q.x), y: r3(q.y) } };
      }
      return rm;
    });
    rooms = [...rooms, { id: uid(), name, seed: { x: r3(c.x), y: r3(c.y) }, color: COLORS[rooms.length % COLORS.length] }];
    rooms = autoRooms(r.walls, rooms, uid, COLORS);
    patch(fi, (fl) => ({ ...fl, walls: r.walls, openings: r.openings, rooms }), `${name} eklendi (${fm(w)} × ${fm(d)} m). Kapıyı sonra 3D'de ekleyebilirsin. Fazla çizgiyi ✂️ Kes ile sil.`);
  };
  /** odayı evden çıkar: dışarıdaki boş yere (merkez c) yeni oda olarak taşı; komşuyla ortak duvarlar yerinde kalır */
  const takeOut = (fi: number, roomId: string, c: Pt, others: RoomBox[]): string | null => {
    const cur = edRef.current?.floors[fi];
    if (!cur) return "Kat bulunamadı.";
    const b = roomBox(cur, roomId);
    if (!b || !b.rect) return "Bu oda dikdörtgen değil, dışarı taşınamaz.";
    if (Math.abs(b.th ?? 0) > 0.01) return "Eğik evde oda yalnız yer değiştirir.";
    const w = b.x1 - b.x0, d = b.y1 - b.y0, t = edRef.current!.defT;
    const hw = (w + t) / 2 + 0.25, hd = (d + t) / 2 + 0.25;
    for (const q of cur.walls) {
      for (let k = 0; k <= 24; k++) {
        const x = q.a.x + ((q.b.x - q.a.x) * k) / 24, y = q.a.y + ((q.b.y - q.a.y) * k) / 24;
        if (!b.owned.has(q.id) && Math.abs(x - c.x) < hw && Math.abs(y - c.y) < hd) return "Orası boş değil. Evin dışında, duvarsız bir yere bırak.";
      }
    }
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, dx = c.x - cx, dy = c.y - cy;
    const shared = (wl: Wall) => {
      const mx = (wl.a.x + wl.b.x) / 2, my = (wl.a.y + wl.b.y) / 2;
      const vert = Math.abs(wl.a.x - wl.b.x) < 0.012;
      const o = wl.t / 2 + 0.15;
      const q = vert ? { x: mx + (mx > cx ? o : -o), y: my } : { x: mx, y: my + (my > cy ? o : -o) };
      return others.some((ob) => inBox(ob, q));
    };
    const gone = new Set([...b.owned].filter((id) => { const wl = cur.walls.find((x) => x.id === id); return wl && !shared(wl); }));
    const inside = (x: number, y: number) => x >= b.x0 - 0.01 && x <= b.x1 + 0.01 && y >= b.y0 - 0.01 && y <= b.y1 + 0.01;
    const grp = uid();
    const pts = roomRect(c, w, d, t, 0);
    const nw = pts.map((a, k) => ({ id: uid(), a, b: pts[(k + 1) % 4], t, color: "#7a7266", grp }));
    const keep = cur.walls.filter((q) => !gone.has(q.id));
    const old = new Set(keep.map((q) => q.id));
    void old;
    const r = { walls: [...keep, ...nw], openings: cur.openings.filter((o) => !gone.has(o.wall)) }; // dışarıdaki yeni oda: kesme yok
    let rooms = cur.rooms.map((rm) => (rm.id === roomId ? { ...rm, seed: { x: r3(rm.seed.x + dx), y: r3(rm.seed.y + dy) } } : rm));
    rooms = autoRooms(r.walls, rooms, uid, COLORS);
    patch(fi, (fl) => ({
      ...fl, walls: r.walls, openings: r.openings, rooms,
      items: fl.items.map((it) => (inside(it.x, it.y) ? { ...it, x: r3(it.x + dx), y: r3(it.y + dy) } : it)),
      stairs: fl.stairs.map((s2) => (inside(s2.x, s2.y) ? { ...s2, x: r3(s2.x + dx), y: r3(s2.y + dy) } : s2)),
    }), "Oda evin dışına taşındı. Eski yeri açıkta kaldıysa duvarlarını ✂️ ile düzenle. Beğenmezsen Geri al.");
    return null;
  };
  /** duvar işlemleri (sağ tık menüsü) */
  const wallOps = {
    split: (fi: number, id: string, at?: number) => patch(fi, (fl) => {
      const w = fl.walls.find((q) => q.id === id);
      if (!w) return fl;
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      const t = Math.min(L - 0.1, Math.max(0.1, at ?? L / 2));
      const m = { x: r3(w.a.x + ((w.b.x - w.a.x) / L) * t), y: r3(w.a.y + ((w.b.y - w.a.y) / L) * t) };
      const w1 = { ...w, b: m }, w2 = { ...w, id: uid(), a: m };
      return { ...fl, walls: fl.walls.flatMap((q) => (q.id === id ? [w1, w2] : [q])), openings: fl.openings.map((o) => (o.wall === id && o.pos > t ? { ...o, wall: w2.id, pos: r3(o.pos - t) } : o)) };
    }, "Duvar ikiye bölündü."),
    opening: (fi: number, id: string, kind: "door" | "window", at: number) => patch(fi, (fl) => {
      const w = fl.walls.find((q) => q.id === id);
      if (!w) return fl;
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      const ow = kind === "door" ? 0.9 : 1.2;
      if (L < ow + 0.2) return fl;
      const pos = r3(Math.min(Math.max(at, ow / 2 + 0.1), L - ow / 2 - 0.1));
      return { ...fl, openings: [...fl.openings, { id: uid(), wall: id, pos, w: ow, h: kind === "door" ? 2.1 : 1.3, sill: kind === "door" ? 0 : 0.9, kind, shape: "rect" as const, flip: false, hinge: false }] };
    }, kind === "door" ? "Kapı eklendi." : "Pencere eklendi."),
    thick: (fi: number, id: string, t: number) => patch(fi, (fl) => ({ ...fl, walls: fl.walls.map((q) => (q.id === id ? { ...q, t } : q)) }), `Duvar kalınlığı ${Math.round(t * 100)} cm.`),
    delOps: (fi: number, id: string) => patch(fi, (fl) => ({ ...fl, openings: fl.openings.filter((o) => o.wall !== id) }), "Kapı/pencereler kaldırıldı."),
    opSet: (fi: number, id: string, p: Partial<Pick<Opening, "w" | "h" | "flip" | "hinge" | "style">>) => patch(fi, (fl) => ({ ...fl, openings: fl.openings.map((o) => (o.id === id ? { ...o, ...p } : o)) }), "Güncellendi."),
    opDel: (fi: number, id: string) => patch(fi, (fl) => ({ ...fl, openings: fl.openings.filter((o) => o.id !== id) }), "Silindi."),
    delRoom: (fi: number, id: string) => { patch(fi, (fl) => ({ ...fl, rooms: fl.rooms.filter((r) => r.id !== id) }), "Oda adı silindi (duvarlar duruyor)."); setSel(null); },
  };
  /** aynı çizimle eklenen duvarları (ve içindeki oda adını) birlikte taşı */
  const moveGroup = (fi: number, grp: string, dx: number, dy: number) => patch(fi, (fl) => {
    const gw = fl.walls.filter((w) => w.grp === grp);
    if (!gw.length) return fl;
    const xs = gw.flatMap((w) => [w.a.x, w.b.x]), ys = gw.flatMap((w) => [w.a.y, w.b.y]);
    const bx = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const mv = (p: Pt) => ({ x: r3(p.x + dx), y: r3(p.y + dy) });
    return {
      ...fl,
      walls: fl.walls.map((w) => (w.grp === grp ? { ...w, a: mv(w.a), b: mv(w.b) } : w)),
      rooms: fl.rooms.map((r) => (r.seed.x > bx.x0 && r.seed.x < bx.x1 && r.seed.y > bx.y0 && r.seed.y < bx.y1 && gw.length >= 3 ? { ...r, seed: mv(r.seed) } : r)),
      items: fl.items.map((it) => (it.x > bx.x0 && it.x < bx.x1 && it.y > bx.y0 && it.y < bx.y1 && gw.length >= 3 ? { ...it, ...mv({ x: it.x, y: it.y }) } : it)),
    };
  }, "Şekil taşındı. Duvarlara değiyorsa ✂️ Kes ile birleştir.");
  /** duvarları (şekli) başka kata kopyala / taşı; içindeki oda adı ve kapı-pencereler de gider */
  const toFloor = (from: number, to: number, ids: string[], move: boolean) => {
    const cur = edRef.current;
    if (!cur || to < 0 || to >= cur.floors.length) return;
    const src = cur.floors[from], set = new Set(ids);
    const ws = src.walls.filter((w) => set.has(w.id));
    if (!ws.length) return;
    const xs = ws.flatMap((w) => [w.a.x, w.b.x]), ys = ws.flatMap((w) => [w.a.y, w.b.y]);
    const inB = (p: Pt) => ws.length >= 3 && p.x > Math.min(...xs) && p.x < Math.max(...xs) && p.y > Math.min(...ys) && p.y < Math.max(...ys);
    const idm = new Map(ws.map((w) => [w.id, uid()]));
    const grp = uid();
    const nWalls = ws.map((w) => ({ ...w, id: idm.get(w.id)!, grp }));
    const nOps = src.openings.filter((o) => set.has(o.wall)).map((o) => ({ ...o, id: uid(), wall: idm.get(o.wall)! }));
    const rms = src.rooms.filter((r) => inB(r.seed));
    patchAll((f) => ({
      ...f,
      floors: f.floors.map((fl, i) => {
        if (i === to) return { ...fl, walls: [...fl.walls, ...nWalls], openings: [...fl.openings, ...nOps], rooms: [...fl.rooms, ...rms.map((r) => ({ ...r, id: uid() }))] };
        if (i === from && move) return { ...fl, walls: fl.walls.filter((w) => !set.has(w.id)), openings: fl.openings.filter((o) => !set.has(o.wall)), rooms: fl.rooms.filter((r) => !rms.includes(r)) };
        return fl;
      }),
    }), `${move ? "Taşındı" : "Kopyalandı"}: ${cur.floors[to].name}. Görmek için üstten o katı seç. Duvarlara değiyorsa ✂️ Kes.`);
    setSelW(null);
  };
  const stairOps = {
    set: (fi: number, id: string, p: Partial<Stair>, nt = "Merdiven güncellendi.") => patch(fi, (fl) => ({ ...fl, stairs: fl.stairs.map((q) => (q.id === id ? { ...q, ...p } : q)) }), nt),
    del: (fi: number, id: string) => { patch(fi, (fl) => ({ ...fl, stairs: fl.stairs.filter((q) => q.id !== id) }), "Merdiven silindi."); setSelS(null); },
    add: (fi: number, c: Pt) => { const id = uid(); patch(fi, (fl) => ({ ...fl, stairs: [...fl.stairs, { id, kind: "U", x: r3(c.x), y: r3(c.y), rot: 0, w: 1, mirror: false }] }), "Merdiven eklendi. Tutup sürükleyerek taşı, sağ tıkla değiştir."); setSelS(id); },
  };
  const api = useRef({ finishPoly: () => {}, fit: () => {} });
  const delWalls = (fi: number, ids: string[], note = "Duvar silindi. Beğenmezsen Geri al.") => {
    const gone = new Set(ids);
    patch(fi, (fl) => {
      const walls = fl.walls.filter((w) => !gone.has(w.id));
      // aynı alana düşen odalardan birini bırak
      const ras = walls.length ? rasterize(walls) : null;
      const seen: { cx: number; cy: number; a: number }[] = [];
      const rooms = fl.rooms.filter((r) => {
        const g = ras ? regionAt(ras, r.seed) : null;
        if (!g || g.open) return true;
        if (seen.some((q) => Math.abs(q.cx - g.cx) < 1e-6 && Math.abs(q.cy - g.cy) < 1e-6 && Math.abs(q.a - g.area) < 1e-6)) return false;
        seen.push({ cx: g.cx, cy: g.cy, a: g.area });
        return true;
      });
      return { ...fl, walls, openings: fl.openings.filter((o) => !gone.has(o.wall)), balconies: (fl.balconies ?? []).filter((b) => !gone.has(b.wall)), rooms };
    }, note);
    setSelW(null);
  };
  const delWall = (fi: number, id: string) => delWalls(fi, [id]);
  /** ✂️ Kes: tıklanan noktanın iki yanındaki en yakın köşeye kadar olan parçayı sil */
  const trimWall = (fi: number, id: string, p: Pt) => {
    const cur = edRef.current?.floors[fi];
    if (!cur) return;
    const r = trimWallAt(cur.walls, cur.openings, id, p, uid);
    if (!r) return;
    patch(fi, (fl) => {
      const walls = r.walls;
      const ras = walls.length ? rasterize(walls) : null;
      const seen: { cx: number; cy: number; a: number }[] = [];
      const rooms = fl.rooms.filter((q) => {
        const g = ras ? regionAt(ras, q.seed) : null;
        if (!g || g.open) return true;
        if (seen.some((z) => Math.abs(z.cx - g.cx) < 1e-6 && Math.abs(z.cy - g.cy) < 1e-6 && Math.abs(z.a - g.area) < 1e-6)) return false;
        seen.push({ cx: g.cx, cy: g.cy, a: g.area });
        return true;
      });
      const ids = new Set(walls.map((w) => w.id));
      return { ...fl, walls, openings: r.openings, balconies: (fl.balconies ?? []).filter((b) => ids.has(b.wall)), rooms };
    }, `✂️ En yakın köşelere kadar ${r.removed.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} m silindi. Beğenmezsen Geri al.`);
    setSelW(null);
  };
  /** duvarı kendi dik yönünde kaydır (bağlı duvar uçları onunla gelir) */
  const slideWallBy = (fi: number, id: string, dist: number) => patch(fi, (fl) => ({ ...fl, walls: slideWall(fl.walls, id, dist) }), "Duvar kaydırıldı. Beğenmezsen Geri al.");
  return { ed, toFloor, snap, setSnap, moveGroup, selS, setSelS, stairOps, wallOps, preset, setPreset, placeRoom, resume, startTrim, hist, fut, redo, dims, setDims, setWallLen, addCon, delCon, clearAll, createRoom, furnishRoomOp, clearRoomItems, itemOps, patchAll, selW, setSelW, ext, setExt, delWall, delWalls, trimWall, slideWallBy, takeOut, tool, setTool, sel, setSel, note, setNote, start, stop, patch, undo, cut, rectNew, api };
}
export type WizEditState = ReturnType<typeof useWizEdit>;

/** Düzenlenebilir plan (SVG) */
export function WizPlan({ st, fi }: { st: WizEditState; fi: number }) {
  const { ed, tool, sel, setSel, patch, setNote, rectNew } = st;
  const fl = ed!.floors[fi];
  const svgRef = useRef<SVGSVGElement>(null);
  // çerçeve: düzenleme başında sabit (sürüklerken plan kaymasın); "Sığdır" ile yenilenir
  const [fk, setFk] = useState(0);
  const frame = useMemo(() => {
    const pts = fl.walls.flatMap((w) => [w.a, w.b]);
    if (!pts.length) pts.push({ x: 0, y: 0 }, { x: 10, y: 8 });
    const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
    const mx = Math.max(2, (maxX - minX) * 0.25), my = Math.max(2, (maxY - minY) * 0.25);
    const x0 = minX - mx, x1 = maxX + mx, y0 = minY - my, y1 = maxY + my;
    const s = Math.min(W / (x1 - x0), H / (y1 - y0));
    const ox = (W - (x1 - x0) * s) / 2 - x0 * s, oy = (H - (y1 - y0) * s) / 2 - y0 * s;
    return { s, ox, oy };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fi, fk, !!ed]);
  // yakınlaştırma / kaydırma (tekerlek, orta tuş): ekran = k·çerçeve + t
  const [zv, setZv] = useState({ k: 1, tx: 0, ty: 0 });
  useEffect(() => { setZv({ k: 1, tx: 0, ty: 0 }); }, [fk, fi]);
  const s = frame.s * zv.k, ox = frame.ox * zv.k + zv.tx, oy = frame.oy * zv.k + zv.ty;
  const svgPt = (e: { clientX: number; clientY: number }) => { const m = svgRef.current?.getScreenCTM(); if (!m) return { x: 0, y: 0 }; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return { x: p.x, y: p.y }; };
  const panR = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = svgPt(e);
      setZv((v) => {
        const k = Math.min(12, Math.max(0.3, v.k * Math.exp(-e.deltaY * 0.0015)));
        const f = k / v.k;
        return { k, tx: p.x - (p.x - v.tx) * f, ty: p.y - (p.y - v.ty) * f };
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const X = (x: number) => x * s + ox, Y = (y: number) => y * s + oy;
  const th = useMemo(() => frameAngle({ walls: mainWalls(fl) }), [fl]);

  const info = useMemo(() => {
    const ras = fl.walls.length ? rasterize(fl.walls) : null;
    return fl.rooms.map((r) => {
      const g = ras ? regionAt(ras, r.seed) : null;
      let b = null;
      try { b = roomBox(fl, r.id); } catch { b = null; }
      return { r, g, b };
    });
  }, [fl]);

  const [ghost, setGhost] = useState<{ pts: Pt[]; label: string; ok: boolean } | null>(null);
  const [poly, setPolyS] = useState<Pt[] | null>(null);
  const polyR = useRef<Pt[] | null>(null);
  const setPoly = (v: Pt[] | null) => { polyR.current = v; setPolyS(v); };
  const [hov, setHov] = useState<Pt | null>(null);
  const [hovW, setHovW] = useState<string | null>(null);
  const sBox = (q: Stair) => { try { return stairBox(q, stairRise(ed!, fi, q)); } catch { return { W: q.w, D: 3 }; } };
  const sCorners = (q: Stair, dx = 0, dy = 0) => { const b = sBox(q), a = (q.rot * Math.PI) / 180; return [[-b.W / 2, -b.D / 2], [b.W / 2, -b.D / 2], [b.W / 2, b.D / 2], [-b.W / 2, b.D / 2]].map(([x, y]) => { const r = rotP({ x, y }, a); return { x: q.x + dx + r.x, y: q.y + dy + r.y }; }); };
  const stairAt = (p: Pt) => fl.stairs.find((q) => { const b = sBox(q), l = rotP({ x: p.x - q.x, y: p.y - q.y }, (-q.rot * Math.PI) / 180); return Math.abs(l.x) <= b.W / 2 && Math.abs(l.y) <= b.D / 2; })?.id ?? null;
  const [ctx, setCtx] = useState<null | { x: number; y: number; p: Pt; wall?: string; room?: string; stair?: string; len?: boolean; item?: string }>(null);
  const onCtx = (e: React.MouseEvent) => {
    e.preventDefault();
    const p = toPlan(e);
    const host = (e.currentTarget as Element).getBoundingClientRect();
    const iid = [...fl.items].reverse().find((it) => { const l = itemLocal(it, p); return Math.abs(l.x) <= it.w / 2 + 0.04 && Math.abs(l.y) <= it.d / 2 + 0.04; })?.id ?? null;
    const sid = iid ? null : stairAt(p);
    const wid = sid || iid ? null : wallAt(p, 10);
    const rid = wid || sid || iid ? null : roomAt(p);
    if (tool === "sel" && !iid && !sid) {
      // kapı / pencereye sağ tık: ayar paneli (boydan boya, yerden tavana, genişlik, sil)
      let hit: Opening | null = null, bd = Math.max(8 / s, 0.14);
      for (const o of fl.openings) {
        const w = fl.walls.find((q) => q.id === o.wall);
        if (!w) continue;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
        const t = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy, n = Math.abs(-(p.x - w.a.x) * uy + (p.y - w.a.y) * ux);
        if (Math.abs(t - o.pos) <= o.w / 2 + 0.05 && n < bd) { bd = n; hit = o; }
      }
      if (hit) {
        st.setSelW(null); setSel(null); setSelItem(null); setCtx(null); setCs([]);
        setOpPanel({ id: hit.id, x: Math.max(4, Math.min(e.clientX - host.left + 8, host.width - 250)), y: Math.max(4, Math.min(e.clientY - host.top + 8, host.height - 200)) });
        return;
      }
    }
    if (wid && tool === "sel") {
      // duvara sağ tık: 🔗 Bağ paneli (Yatay/Dikey/Sabit ölçü); Ctrl basılıyken ikinci duvara sağ tık: ikisi arası bağ (paralel, eşit, dik)
      st.setSelW(wid); setSel(null); st.setSelS(null); setSelItem(null); setCtx(null);
      setConPos({ x: Math.max(4, Math.min(e.clientX - host.left + 8, host.width - 270)), y: Math.max(4, Math.min(e.clientY - host.top + 8, host.height - 330)) });
      const rf = { w: wid };
      setCs((prev) => {
        if (!(e.ctrlKey || e.metaKey) || !prev.length || prev[0].e) return [rf];
        if (prev.some((x) => x.w === wid)) return prev.filter((x) => x.w !== wid);
        return [...prev, rf].slice(-2);
      });
      return;
    }
    if (iid) { setSelItem(iid); st.setSelW(null); setSel(null); }
    st.setSelS(sid);
    if (wid) { st.setSelW(wid); setSel(null); } else if (rid) { setSel(rid); st.setSelW(null); }
    setCtx({ x: Math.min(e.clientX - host.left, host.width - 240), y: Math.min(e.clientY - host.top, host.height - 520), p, wall: wid ?? undefined, room: rid ?? undefined, stair: sid ?? undefined, item: iid ?? undefined });
  };
  useEffect(() => {
    if (!ctx) return;
    const close = (e: Event) => { if (!(e.target as Element)?.closest?.(".wctx")) setCtx(null); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [ctx]);
  const wallAt = (p: Pt, px = 8) => {
    let best: string | null = null, bd = px / s;
    for (const w of fl.walls) {
      const vx = w.b.x - w.a.x, vy = w.b.y - w.a.y, L2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - w.a.x) * vx + (p.y - w.a.y) * vy) / L2));
      const d = Math.hypot(p.x - (w.a.x + vx * t), p.y - (w.a.y + vy * t)) - w.t / 2;
      if (d < bd) { bd = d; best = w.id; }
    }
    return best;
  };
  const circlePts = (c: Pt, r: number) => { const n = Math.max(12, Math.min(48, Math.round(r * 8))); return Array.from({ length: n }, (_, i) => ({ x: r3(c.x + r * Math.cos((i / n) * Math.PI * 2)), y: r3(c.y + r * Math.sin((i / n) * Math.PI * 2)) })); };
  const [gs, setGs] = useState<{ grp: string; dx: number; dy: number } | null>(null);
  const [trimSeg, setTrimSeg] = useState<{ a: Pt; b: Pt } | null>(null);
  const [wsl, setWsl] = useState<{ id: string; dist: number } | null>(null);
  const [conPos, setConPos] = useState<{ x: number; y: number } | null>(null);
  const [opPanel, setOpPanel] = useState<{ id: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!opPanel) return;
    const close = (e: Event) => { if (!(e.target as Element)?.closest?.(".wcon")) setOpPanel(null); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [opPanel]);
  const drag = useRef<null | { k: "wall"; id: string; s0: Pt; nx: number; ny: number; moved: boolean; dist?: number } | { k: "grp"; grp: string; s0: Pt; moved: boolean; dx?: number; dy?: number } | { k: "stair"; id: string; s0: Pt; moved: boolean; dx?: number; dy?: number } | { k: "circle"; c: Pt; moved: boolean } | { k: "room"; id: string; s0: Pt; base: Floor; free: boolean; th: number; moved: boolean; to: string | null } | { k: "rect"; a: Pt; moved: boolean } | { k: "marq"; a: Pt; moved: boolean } | { k: "op"; id: string; wall: string; moved: boolean; off: number; pos?: number } | { k: "col"; id: string; i: number; xs: number[]; moved: boolean } | { k: "item"; id: string; ox: number; oy: number; moved: boolean; x?: number; y?: number }>(null);
  const [colLive, setColLive] = useState<{ id: string; xs: number[] } | null>(null);
  const [opLive, setOpLive] = useState<{ id: string; pos: number } | null>(null);
  const [multi, setMulti] = useState<string[]>([]);
  /** kalıcı bağ seçimi (Ctrl+tık ya da 🔗 Bağ aracı): en çok 2 duvar ya da 2 köşe */
  const [cs, setCs] = useState<{ w: string; e?: "a" | "b" }[]>([]);
  const [selItem, setSelItem] = useState<string | null>(null);
  const [itemLive, setItemLive] = useState<{ id: string; x: number; y: number } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const toggleCs = (p: Pt) => {
    let ref: { w: string; e?: "a" | "b" } | null = null, bd = 1e9;
    for (const w of fl.walls) for (const k of ["a", "b"] as const) { const q = w[k], d = Math.hypot(p.x - q.x, p.y - q.y); if (d * s < 12 && d < bd) { ref = { w: w.id, e: k }; bd = d; } }
    if (!ref) { const id = wallAt(p, 9); if (id) ref = { w: id }; }
    if (!ref) { setCs([]); return; }
    const key = (r: { w: string; e?: string }) => r.w + (r.e ?? "");
    const rf = ref;
    setCs((prev) => {
      if (prev.length && !!prev[0].e !== !!rf.e) return [rf];
      if (prev.some((x) => key(x) === key(rf))) return prev.filter((x) => key(x) !== key(rf));
      const n = [...prev, rf];
      return n.length > 2 ? n.slice(-2) : n;
    });
  };
  const [box, setBox] = useState<{ a: Pt; b: Pt } | null>(null);
  useEffect(() => { setMulti([]); }, [fi]);
  const lastTap = useRef<{ t: number; p: Pt } | null>(null);
  useEffect(() => { setPoly(null); setGhost(null); setLineA(null); setTyped(""); }, [tool, fi]); // eslint-disable-line react-hooks/exhaustive-deps
  const addLine = (a: Pt, b: Pt) => {
    const id = uid();
    if (!st.ext) rectNew.current.add(id);
    patch(fi, (f) => ({ ...f, walls: [...f.walls, { id, a, b, t: ed!.defT, color: "#7a7266" }] }), `Çizgi ${fm(Math.hypot(b.x - a.x, b.y - a.y))} m. Devam et ya da Esc / çift tık ile bitir. Rakam yazıp Enter: o uzunlukta çizer.`);
  };

  const toPlan = (e: { clientX: number; clientY: number }): Pt => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: (p.x - ox) / s, y: (p.y - oy) / s };
  };
  const roomAt = (p: Pt) => info.find((q) => q.g && !q.g.open && inRegion(q.g, p))?.r.id ?? null;
  const rectPts = (a: Pt, b: Pt) => {
    const co = Math.cos(th), si = Math.sin(th);
    const dx = b.x - a.x, dy = b.y - a.y;
    const lx = dx * co + dy * si, ly = -dx * si + dy * co;
    const P = (x: number, y: number) => ({ x: r3(a.x + x * co - y * si), y: r3(a.y + x * si + y * co) });
    return { pts: [P(0, 0), P(lx, 0), P(lx, ly), P(0, ly)], w: Math.abs(lx), d: Math.abs(ly) };
  };
  const [lineA, setLineAS] = useState<Pt | null>(null);
  const lineR = useRef<Pt | null>(null);
  const setLineA = (v: Pt | null) => { lineR.current = v; setLineAS(v); };
  const [typed, setTyped] = useState("");
  const shiftR = useRef(false);
  const snapK = useRef<"" | "end" | "mid" | "ortho" | "first">("");
  const polySnap = (raw: Pt): Pt => {
    const sp = st.snap, off = !sp.on || shiftR.current;
    snapK.current = "";
    const poly = tool === "line" ? (lineR.current ? [lineR.current] : null) : polyR.current;
    if (off) return { x: r3(raw.x), y: r3(raw.y) };
    const tol = 10 / s;
    if (poly && poly.length >= 3 && Math.hypot(poly[0].x - raw.x, poly[0].y - raw.y) < tol) { snapK.current = "first"; return poly[0]; }
    if (sp.end) for (const w of fl.walls) for (const e of [w.a, w.b]) if (Math.hypot(e.x - raw.x, e.y - raw.y) < tol) { snapK.current = "end"; return { ...e }; }
    if (sp.mid) for (const w of fl.walls) { const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }; if (Math.hypot(m.x - raw.x, m.y - raw.y) < tol) { snapK.current = "mid"; return { x: r3(m.x), y: r3(m.y) }; } }
    let q = sp.grid ? sn(raw) : { x: r3(raw.x), y: r3(raw.y) };
    const L = poly?.[poly.length - 1];
    if (L && sp.ortho) {
      const ax = Math.abs(q.x - L.x), ay = Math.abs(q.y - L.y), k = 0.09;
      if (ay < ax * k) { q = { x: q.x, y: L.y }; snapK.current = "ortho"; } else if (ax < ay * k) { q = { x: L.x, y: q.y }; snapK.current = "ortho"; }
    }
    return q;
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { shiftR.current = e.shiftKey; };
    window.addEventListener("keydown", k); window.addEventListener("keyup", k);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("keyup", k); };
  }, []);
  const addWalls = (pts: Pt[], msg: string) => {
    const ids = pts.map(() => uid());
    if (!st.ext) ids.forEach((id) => rectNew.current.add(id));
    const grp = uid();
    patch(fi, (f) => ({ ...f, walls: [...f.walls, ...pts.map((a, k) => ({ id: ids[k], a, b: pts[(k + 1) % pts.length], t: ed!.defT, color: "#7a7266", grp }))] }), msg + " Şekli tutup sürükleyerek taşıyabilirsin.");
  };
  const finishPoly = () => {
    const pts = polyR.current;
    setPoly(null);
    if (!pts || pts.length < 3) return;
    addWalls(pts, `${pts.length} köşeli şekil eklendi. Bitince “✂️ Duvarları kes”.`);
  };
  st.api.current.finishPoly = finishPoly;
  st.api.current.fit = () => { setFk((k) => k + 1); setZv({ k: 1, tx: 0, ty: 0 }); };

  function down(e: React.PointerEvent) {
    if (e.button === 1) { e.preventDefault(); (e.currentTarget as Element).setPointerCapture?.(e.pointerId); const p = svgPt(e); panR.current = { x: p.x, y: p.y, tx: zv.tx, ty: zv.ty }; return; }
    if (e.button !== 0) return;
    setCtx(null);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = toPlan(e);
    setSelItem(null); setFocusId(null);
    if (tool === "line") {
      const q = polySnap(p);
      const A = lineR.current;
      const now = performance.now(), lt = lastTap.current;
      lastTap.current = { t: now, p };
      if (A && lt && now - lt.t < 400 && Math.hypot(lt.p.x - p.x, lt.p.y - p.y) * s < 8) { setLineA(null); setTyped(""); return; }
      if (A && Math.hypot(A.x - q.x, A.y - q.y) >= 0.05) addLine(A, q);
      setLineA(q);
      setTyped("");
      return;
    }
    if (tool === "place" && st.preset) { const [n, w, d] = st.preset; st.placeRoom(fi, n, w, d, sn(p)); return; }
    if (tool === "trim") { const id = wallAt(p, 10); if (id) { st.trimWall(fi, id, p); setHovW(null); setTrimSeg(null); } return; }
    if (tool === "con" || (tool === "sel" && (e.ctrlKey || e.metaKey))) { setSel(null); st.setSelW(null); if (!cs.length) { const hr = svgRef.current?.getBoundingClientRect(); if (hr) setConPos({ x: Math.max(4, Math.min(e.clientX - hr.left + 8, hr.width - 270)), y: Math.max(4, Math.min(e.clientY - hr.top + 8, hr.height - 330)) }); } toggleCs(p); return; }
    if (cs.length) setCs([]);
    if (tool === "marq" || (tool === "sel" && e.shiftKey)) { setMulti([]); setSel(null); st.setSelW(null); drag.current = { k: "marq", a: p, moved: false }; return; }
    if (tool === "circle") { drag.current = { k: "circle", c: polySnap(p), moved: false }; return; }
    if (tool === "rect") { drag.current = { k: "rect", a: polySnap(p), moved: false }; return; }
    if (tool === "poly") {
      const poly = polyR.current;
      const q = polySnap(p);
      const now = performance.now(), lt = lastTap.current;
      lastTap.current = { t: now, p };
      if (poly && poly.length >= 3) {
        if (q === poly[0] || (lt && now - lt.t < 400 && Math.hypot(lt.p.x - p.x, lt.p.y - p.y) * s < 8)) { finishPoly(); return; }
      }
      const L = poly?.[poly.length - 1];
      if (L && Math.hypot(L.x - q.x, L.y - q.y) < 0.05) return;
      setPoly([...(poly ?? []), q]);
      return;
    }
    if (tool === "sel") {
      // eşya: basılı tutup sürükle
      const hit = [...fl.items].reverse().find((it) => { const l = itemLocal(it, p); return Math.abs(l.x) <= it.w / 2 + 0.04 && Math.abs(l.y) <= it.d / 2 + 0.04; });
      if (hit) { setSel(null); st.setSelW(null); st.setSelS(null); setMulti([]); setSelItem(hit.id); drag.current = { k: "item", id: hit.id, ox: hit.x - p.x, oy: hit.y - p.y, moved: false }; return; }
    }
    if (fi === 0) {
      // veranda sütunu: basılı tutup veranda boyunca kaydır
      for (const pc of fl.porches ?? []) {
        const w = fl.walls.find((q) => q.id === pc.wall);
        if (!w) continue;
        const r = balconyRect(w, pc as unknown as Balcony), xs = porchColXs(fl, pc);
        for (let i = 0; i < xs.length; i++) {
          const q = r.P(xs[i], r.o0 + pc.d - 0.2);
          if (Math.hypot(p.x - q.x, p.y - q.y) * s < 11) { setSel(null); st.setSelW(null); setMulti([]); drag.current = { k: "col", id: pc.id, i, xs, moved: false }; return; }
        }
      }
    }
    {
      // kapı / pencere: basılı tutup duvar boyunca kaydır
      let hit: { o: Opening; t: number } | null = null, bd = Math.max(8 / s, 0.12);
      for (const o of fl.openings) {
        const w = fl.walls.find((q) => q.id === o.wall);
        if (!w) continue;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
        const t = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy, n = Math.abs(-(p.x - w.a.x) * uy + (p.y - w.a.y) * ux);
        if (Math.abs(t - o.pos) <= o.w / 2 + 0.05 && n < bd) { bd = n; hit = { o, t }; }
      }
      if (hit) { setSel(null); st.setSelW(null); setMulti([]); drag.current = { k: "op", id: hit.o.id, wall: hit.o.wall, moved: false, off: hit.t - hit.o.pos }; return; }
    }
    if (fl.walls.some((w) => Math.min(Math.hypot(p.x - w.a.x, p.y - w.a.y), Math.hypot(p.x - w.b.x, p.y - w.b.y)) * s < 11)) {
      // köşeden basılı tutup sürükle: seçim kutusu
      setSel(null); st.setSelW(null); st.setSelS(null); setMulti([]); drag.current = { k: "marq", a: p, moved: false }; return;
    }
    const sid = stairAt(p);
    st.setSelS(sid);
    {
      const wid = sid ? null : wallAt(p, 7);
      const g = wid ? fl.walls.find((w) => w.id === wid)?.grp : undefined;
      if (g) { setSel(null); st.setSelW(wid); drag.current = { k: "grp", grp: g, s0: p, moved: false }; return; }
      if (wid) {
        // grupsuz duvar: sol tuşla basılı tutup sürükle → dik yönde kayar (bağlı duvarlar uzar/kısalır)
        const w = fl.walls.find((q) => q.id === wid)!;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
        setSel(null); st.setSelW(wid); setMulti([]);
        drag.current = { k: "wall", id: wid, s0: p, nx: -(w.b.y - w.a.y) / L, ny: (w.b.x - w.a.x) / L, moved: false };
        return;
      }
    }
    if (sid) { setSel(null); st.setSelW(null); drag.current = { k: "stair", id: sid, s0: p, moved: false }; return; }
    const id = roomAt(p);
    setSel(id);
    st.setSelW(null);
    if (!id) {
      let best: string | null = null, bd = 8 / s;
      for (const w of fl.walls) {
        const vx = w.b.x - w.a.x, vy = w.b.y - w.a.y, L2 = vx * vx + vy * vy || 1;
        const t = Math.max(0, Math.min(1, ((p.x - w.a.x) * vx + (p.y - w.a.y) * vy) / L2));
        const d = Math.hypot(p.x - (w.a.x + vx * t), p.y - (w.a.y + vy * t)) - w.t / 2;
        if (d < bd) { bd = d; best = w.id; }
      }
      st.setSelW(best);
      setMulti([]);
      drag.current = { k: "marq", a: p, moved: false }; // boş yerde / duvar kenarında basılı tutup sürükle: seçim kutusu
      return;
    }
    setMulti([]);
    const b = info.find((q) => q.r.id === id)?.b;
    if (b?.rect) drag.current = { k: "room", id, s0: p, base: fl, free: standalone(fl, id), th: b.th ?? 0, moved: false, to: null };
  }
  function move(e: React.PointerEvent) {
    if (panR.current) { const p = svgPt(e), r = panR.current; setZv((v) => ({ ...v, tx: r.tx + (p.x - r.x), ty: r.ty + (p.y - r.y) })); return; }
    const p = toPlan(e);
    const d = drag.current;
    if (!d && tool === "place" && st.preset) { const c = sn(p); const [n, w, dd] = st.preset; setGhost({ pts: roomRect(c, w, dd, ed!.defT, th), label: `${n} ${fm(w)}×${fm(dd)}`, ok: true }); return; }
    if (!d) { if (tool === "poly" || tool === "line" || tool === "circle" || tool === "rect") setHov(polySnap(p)); if (tool === "trim") { const hw = wallAt(p, 10); setHovW(hw); setTrimSeg(hw ? trimRange(fl.walls, hw, p) : null); } return; }
    if (d.k === "item") {
      const it = fl.items.find((q) => q.id === d.id);
      if (!it) return;
      const nx = Math.round((p.x + d.ox) / 0.05) * 0.05, ny = Math.round((p.y + d.oy) / 0.05) * 0.05;
      if (!d.moved && Math.hypot(p.x + d.ox - it.x, p.y + d.oy - it.y) * s < 4) return;
      d.moved = true; d.x = nx; d.y = ny;
      setItemLive({ id: d.id, x: nx, y: ny });
      return;
    }
    if (d.k === "col") {
      const pc = fl.porches?.find((q) => q.id === d.id), w = pc && fl.walls.find((q) => q.id === pc.wall);
      if (!pc || !w) return;
      const r = balconyRect(w, pc as unknown as Balcony);
      const du = (p.x - r.c.x) * r.u.x + (p.y - r.c.y) * r.u.y;
      if (!d.moved && Math.abs(du - d.xs[d.i]) * s < 4) return;
      d.moved = true;
      const lim = pc.w / 2 - 0.2;
      const xs = d.xs.slice();
      xs[d.i] = r3(Math.min(lim, Math.max(-lim, Math.round(du / 0.05) * 0.05)));
      d.xs = xs;
      setColLive({ id: d.id, xs });
      return;
    }
    if (d.k === "op") {
      const o = fl.openings.find((q) => q.id === d.id), w = fl.walls.find((q) => q.id === d.wall);
      if (!o || !w) return;
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
      const t = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy - d.off;
      if (!d.moved && Math.abs(t - o.pos) * s < 4) return;
      d.moved = true;
      const lo = o.w / 2 + 0.05, hi = L - o.w / 2 - 0.05;
      const pos = r3(Math.min(Math.max(Math.round(t / 0.05) * 0.05, lo), Math.max(lo, hi)));
      d.pos = pos;
      setOpLive({ id: d.id, pos });
      return;
    }
    if (d.k === "marq") {
      if (!d.moved && Math.hypot(p.x - d.a.x, p.y - d.a.y) * s < 5) return;
      d.moved = true;
      setBox({ a: d.a, b: p });
      return;
    }
    if (d.k === "wall") {
      if (!d.moved && Math.hypot(p.x - d.s0.x, p.y - d.s0.y) * s < 5) return;
      const dist = Math.round(((p.x - d.s0.x) * d.nx + (p.y - d.s0.y) * d.ny) / G) * G;
      d.moved = true; d.dist = dist;
      setWsl({ id: d.id, dist });
      return;
    }
    if (d.k === "grp") {
      const dx = Math.round((p.x - d.s0.x) / G) * G, dy = Math.round((p.y - d.s0.y) / G) * G;
      if (!d.moved && Math.hypot(p.x - d.s0.x, p.y - d.s0.y) * s < 5) return;
      d.moved = true; d.dx = dx; d.dy = dy;
      setGs({ grp: d.grp, dx, dy });
      return;
    }
    if (d.k === "stair") {
      const dx = Math.round((p.x - d.s0.x) / G) * G, dy = Math.round((p.y - d.s0.y) / G) * G;
      if (!d.moved && Math.hypot(p.x - d.s0.x, p.y - d.s0.y) * s < 5) return;
      d.moved = true; d.dx = dx; d.dy = dy;
      const q = fl.stairs.find((x) => x.id === d.id);
      if (q) setGhost({ pts: sCorners(q, dx, dy), label: "Merdiven", ok: true });
      return;
    }
    if (d.k === "circle") {
      const r = Math.round(Math.hypot(p.x - d.c.x, p.y - d.c.y) / G) * G;
      if (!d.moved && r * s < 5) return;
      d.moved = true;
      setGhost({ pts: circlePts(d.c, r), label: `r ${fm(r)} m · ⌀ ${fm(r * 2)} m`, ok: r >= 0.3 });
      return;
    }
    if (d.k === "rect") {
      const q = rectPts(d.a, sn(p));
      if (!d.moved && Math.hypot(p.x - d.a.x, p.y - d.a.y) * s < 5) return;
      d.moved = true;
      setGhost({ pts: q.pts, label: `${fm(q.w)} × ${fm(q.d)} m`, ok: q.w >= 0.5 && q.d >= 0.5 });
      return;
    }
    const dx = p.x - d.s0.x, dy = p.y - d.s0.y;
    if (!d.moved && Math.hypot(dx, dy) * s < 5) return;
    d.moved = true;
    const lv = vecToLocal(d.th, dx, dy);
    const sx = Math.round(lv.x / G) * G, sy = Math.round(lv.y / G) * G;
    const b = roomBox(d.base, d.id);
    if (!b) return;
    let to: string | null = null;
    if (!d.free) for (const q of info) if (q.r.id !== d.id && q.b && inBox(q.b, p)) { to = q.r.id; break; }
    d.to = to;
    const nm = (id: string | null) => d.base.rooms.find((r) => r.id === id)?.name ?? "";
    const out = !d.free && !to && !info.some((q) => q.b && inBox(q.b, p));
    setGhost({ pts: boxCorners(b, sx, sy), label: d.free ? `${fm(sx)} / ${fm(sy)} m` : to ? `↔ ${nm(to)} ile yer değiştir` : out ? `${nm(d.id)}: evin dışına taşı` : `${nm(d.id)}: başka odanın üstüne bırak`, ok: d.free || !!to || out });
    (d as { sx?: number; sy?: number }).sx = sx;
    (d as { sx?: number; sy?: number }).sy = sy;
  }
  function up(e: React.PointerEvent) {
    if (panR.current) { panR.current = null; return; }
    const d = drag.current;
    drag.current = null;
    setGhost(null);
    setBox(null);
    setOpLive(null);
    setColLive(null);
    setItemLive(null);
    if (!d || !d.moved) return;
    if (d.k === "item") { if (d.x !== undefined && d.y !== undefined) st.itemOps.move(fi, d.id, d.x, d.y); return; }
    if (d.k === "col") {
      const xs = d.xs.slice().sort((a, b) => a - b);
      patch(fi, (f) => ({ ...f, porches: (f.porches ?? []).map((q) => (q.id === d.id ? { ...q, cols: xs.length, colX: xs } : q)) }), "Direk yeri değişti. Beğenmezsen Geri al.");
      return;
    }
    if (d.k === "op") {
      const o = fl.openings.find((q) => q.id === d.id);
      if (!o || d.pos === undefined) return;
      const pos = d.pos;
      if (fl.openings.some((q) => q.id !== d.id && q.wall === d.wall && Math.abs(q.pos - pos) < (q.w + o.w) / 2 + 0.02)) { setNote("Başka kapı/pencereye çarpıyor; biraz öteye bırak."); return; }
      patch(fi, (f) => ({ ...f, openings: f.openings.map((q) => (q.id === d.id ? { ...q, pos } : q)) }), `${o.kind === "window" ? "Pencere" : "Kapı"} kaydırıldı. Beğenmezsen Geri al.`);
      return;
    }
    if (d.k === "marq") {
      const q = toPlan(e);
      const x0 = Math.min(d.a.x, q.x), x1 = Math.max(d.a.x, q.x), y0 = Math.min(d.a.y, q.y), y1 = Math.max(d.a.y, q.y);
      const cross = q.x < d.a.x; // sağdan sola: değen duvarlar da seçilir; soldan sağa: yalnız tamamen içindekiler
      const inR = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
      const hits = (w: Wall) => {
        if (inR(w.a.x, w.a.y) && inR(w.b.x, w.b.y)) return true;
        if (!cross) return false;
        let t0 = 0, t1 = 1;
        const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y;
        for (const [pp, qq] of [[-dx, w.a.x - x0], [dx, x1 - w.a.x], [-dy, w.a.y - y0], [dy, y1 - w.a.y]] as const) {
          if (Math.abs(pp) < 1e-12) { if (qq < 0) return false; continue; }
          const r = qq / pp;
          if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
        }
        return t0 <= t1;
      };
      const ids = fl.walls.filter(hits).map((w) => w.id);
      setMulti(ids);
      st.setSelW(null);
      st.setNote(ids.length ? `${ids.length} duvar seçildi. Delete ya da 🗑 ile hepsini sil; Esc: vazgeç.` : "Kutunun içinde duvar yok.");
      return;
    }
    if (d.k === "wall") { setWsl(null); if (d.moved && d.dist) st.slideWallBy(fi, d.id, d.dist); return; }
    if (d.k === "grp") { setGs(null); if (d.dx || d.dy) st.moveGroup(fi, d.grp, d.dx ?? 0, d.dy ?? 0); return; }
    if (d.k === "stair") {
      const q = fl.stairs.find((x) => x.id === d.id);
      if (q && (d.dx || d.dy)) st.stairOps.set(fi, d.id, { x: r3(q.x + (d.dx ?? 0)), y: r3(q.y + (d.dy ?? 0)) }, "Merdiven taşındı.");
      return;
    }
    if (d.k === "circle") {
      const p = toPlan(e);
      const r = Math.round(Math.hypot(p.x - d.c.x, p.y - d.c.y) / G) * G;
      if (r < 0.3) { setNote("Çok küçük; biraz daha büyük sürükle."); return; }
      addWalls(circlePts(d.c, r), `Daire eklendi (çap ${fm(r * 2)} m). Bitince ✂️ Kes.`);
      return;
    }
    if (d.k === "rect") {
      const q = rectPts(d.a, sn(toPlan(e)));
      if (q.w < 0.5 || q.d < 0.5) { setNote("Çok küçük; biraz daha büyük sürükle."); return; }
      addWalls(q.pts, `Dikdörtgen eklendi (${fm(q.w)} × ${fm(q.d)} m). Bitince “✂️ Duvarları kes”.`);
      return;
    }
    const nm = (id: string | null) => d.base.rooms.find((r) => r.id === id)?.name ?? "";
    const dd = d as unknown as { sx: number; sy: number };
    if (d.free) patch(fi, (f) => moveRoom(f, d.id, dd.sx, dd.sy), `${nm(d.id)} taşındı.`);
    else if (d.to) { const to = d.to; patch(fi, (f) => swapRooms(f, d.id, to), `${nm(d.id)} ↔ ${nm(to)} yer değiştirdi.`); }
    else {
      const q = toPlan(e);
      if (!info.some((x) => x.b && inBox(x.b, q))) {
        const bb = roomBox(d.base, d.id);
        if (bb) {
          const c = { x: r3(Math.round((q.x - (d.s0.x - (bb.x0 + bb.x1) / 2)) / G) * G), y: r3(Math.round((q.y - (d.s0.y - (bb.y0 + bb.y1) / 2)) / G) * G) };
          const err = st.takeOut(fi, d.id, c, info.filter((x) => x.r.id !== d.id && x.b).map((x) => x.b as RoomBox));
          if (err) setNote(err);
        }
      }
    }
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (e.shiftKey) st.redo(); else st.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); st.redo(); return; }
      if (tool === "line" && lineR.current) {
        if (/^[0-9.,]$/.test(e.key)) { setTyped((t) => t + e.key); return; }
        if (e.key === "Backspace") { setTyped((t) => t.slice(0, -1)); return; }
        if (e.key === "Enter" && typed) {
          const L = parseFloat(typed.replace(",", "."));
          const A = lineR.current, h = hov ?? { x: A.x + 1, y: A.y };
          const dl = Math.hypot(h.x - A.x, h.y - A.y) || 1;
          if (L > 0.05) { const B = { x: r3(A.x + ((h.x - A.x) / dl) * L), y: r3(A.y + ((h.y - A.y) / dl) * L) }; addLine(A, B); setLineA(B); }
          setTyped("");
          return;
        }
      }
      if (tool === "poly" && e.key === "Enter") finishPoly();
      else if (e.key === "Escape") {
        // her komuttan çık: Seç'e dön
        drag.current = null; setGhost(null); setGs(null); setCtx(null); setHov(null);
        setPoly(null); setSel(null); setLineA(null); setTyped(""); st.setSelW(null); st.setSelS(null); setMulti([]); setBox(null); setCs([]); setSelItem(null);
        if (tool !== "sel") { st.setTool("sel"); st.setPreset(null); st.setNote("Komuttan çıkıldı (Esc)."); }
      }
      else if ((e.key === "Delete" || e.key === "Backspace") && multi.length) { st.delWalls(fi, multi, `${multi.length} duvar silindi. Beğenmezsen Geri al.`); setMulti([]); }
      else if (e.key === "Delete" && selItem) { st.itemOps.del(fi, selItem); setSelItem(null); }
      else if (e.key === "Delete" && st.selW) st.delWall(fi, st.selW);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const line = poly ? (hov ? [...poly, hov] : poly) : null;
  const fs = Math.max(9, Math.min(13, s * 0.35));
  const ctxMenu = () => {
    if (!ctx) return null;
    const w = ctx.wall ? fl.walls.find((q) => q.id === ctx.wall) : undefined;
    const r = ctx.room ? fl.rooms.find((q) => q.id === ctx.room) : undefined;
    const close = () => setCtx(null);
    const at = w ? (() => { const vx = w.b.x - w.a.x, vy = w.b.y - w.a.y, L = Math.hypot(vx, vy) || 1; return Math.max(0, Math.min(L, ((ctx.p.x - w.a.x) * vx + (ctx.p.y - w.a.y) * vy) / L)); })() : 0;
    const L = w ? Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) : 0;
    const hasOps = w ? fl.openings.some((o) => o.wall === w.id) : false;
    const Bt = ({ on, children, danger }: { on: () => void; children: React.ReactNode; danger?: boolean }) => <button className={danger ? "danger" : ""} onClick={() => { on(); close(); }}>{children}</button>;
    return (
      <div className="wctx" style={{ left: Math.max(4, ctx.x), top: Math.max(4, ctx.y) }} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
        {ctx.item ? (() => {
          const it = fl.items.find((x) => x.id === ctx.item);
          if (!it) return null;
          return (<>
            <b>🛋 {it.name}</b>
            <Bt on={() => st.itemOps.rot(fi, it.id)}>⟳ 90° döndür</Bt>
            <Bt danger on={() => { st.itemOps.del(fi, it.id); setSelItem(null); }}>🗑 Eşyayı sil</Bt>
          </>);
        })() : ctx.stair ? (() => {
          const q = fl.stairs.find((x) => x.id === ctx.stair);
          if (!q) return null;
          const K: [Stair["kind"], string][] = [["straight", "Düz"], ["L", "L"], ["U", "U"], ["spiral", "Döner"]];
          return (<>
            <b>🪜 Merdiven</b>
            <div className="wctxrow">Tür:{K.map(([k, l]) => <button key={k} className={q.kind === k ? "on" : ""} onClick={() => { st.stairOps.set(fi, q.id, { kind: k }); close(); }}>{l}</button>)}</div>
            <div className="wctxrow">Genişlik:{[0.8, 0.9, 1, 1.2].map((v) => <button key={v} className={Math.abs(q.w - v) < 0.01 ? "on" : ""} onClick={() => { st.stairOps.set(fi, q.id, { w: v }); close(); }}>{fm(v)}</button>)}m</div>
            <Bt on={() => st.stairOps.set(fi, q.id, { rot: (q.rot + 90) % 360 })}>⟳ 90° döndür</Bt>
            <Bt on={() => st.stairOps.set(fi, q.id, { mirror: !q.mirror })}>⇋ Aynala (dönüş yönü)</Bt>
            <Bt danger on={() => st.stairOps.del(fi, q.id)}>🗑 Merdiveni sil</Bt>
          </>);
        })() : w ? (<>
          <b>🧱 Duvar · {fm(L)} m</b>
          {ctx.len ? (
            <label className="wctxlen">Uzunluk <input autoFocus defaultValue={fm(L)} inputMode="decimal" onKeyDown={(e) => { if (e.key === "Enter") { st.setWallLen(fi, w.id, parseFloat((e.target as HTMLInputElement).value.replace(",", "."))); close(); } if (e.key === "Escape") close(); }} /> m ↵</label>
          ) : <button onClick={() => setCtx({ ...ctx, len: true })}>📏 Uzunluğu değiştir…</button>}
          <Bt on={() => st.wallOps.opening(fi, w.id, "door", at)}>🚪 Buraya kapı ekle</Bt>
          <Bt on={() => st.wallOps.opening(fi, w.id, "window", at)}>🪟 Buraya pencere ekle</Bt>
          <Bt on={() => st.wallOps.split(fi, w.id, at)}>✂️ Buradan böl</Bt>
          <Bt on={() => st.wallOps.split(fi, w.id)}>➗ Ortadan ikiye böl</Bt>
          <div className="wctxrow">Kalınlık:{[0.1, 0.15, 0.2, 0.3].map((t) => <button key={t} className={Math.abs(w.t - t) < 0.01 ? "on" : ""} onClick={() => { st.wallOps.thick(fi, w.id, t); close(); }}>{Math.round(t * 100)}</button>)}cm</div>
          {hasOps && <Bt on={() => st.wallOps.delOps(fi, w.id)}>Kapı/pencereleri kaldır</Bt>}
          {(() => {
            const ids = w.grp ? fl.walls.filter((q) => q.grp === w.grp).map((q) => q.id) : [w.id];
            const what = w.grp ? "Şekli" : "Duvarı";
            const n = ed!.floors.length;
            return (<>
              {fi < n - 1 && <Bt on={() => st.toFloor(fi, fi + 1, ids, false)}>⬆ {what} üst kata kopyala</Bt>}
              {fi < n - 1 && <Bt on={() => st.toFloor(fi, fi + 1, ids, true)}>⬆ {what} üst kata taşı</Bt>}
              {fi > 0 && <Bt on={() => st.toFloor(fi, fi - 1, ids, false)}>⬇ {what} alt kata kopyala</Bt>}
              {fi > 0 && <Bt on={() => st.toFloor(fi, fi - 1, ids, true)}>⬇ {what} alt kata taşı</Bt>}
            </>);
          })()}
          <Bt danger on={() => st.delWall(fi, w.id)}>🗑 Duvarı sil</Bt>
        </>) : r ? (<>
          <b>🏠 {r.name}</b>
          <Bt on={() => st.furnishRoomOp(fi, r.id)}>🛋 Odayı eşyayla doldur</Bt>
          <Bt on={() => st.clearRoomItems(fi, r.id)}>🧹 Odadaki eşyaları sil</Bt>
          <Bt on={() => { setSel(r.id); st.setTool("sel"); }}>📐 Ölçü / adı değiştir (sağ panel)</Bt>
          <Bt danger on={() => st.wallOps.delRoom(fi, r.id)}>🗑 Oda adını sil</Bt>
        </>) : (<>
          {(() => {
            const g = fl.walls.length ? regionAt(rasterize(fl.walls), ctx.p) : null;
            if (!g || g.open) return null;
            return (<>
              <b>🏠 Kapalı alan · oda oluştur</b>
              <label className="wctxlen">Oda adı <input autoFocus placeholder="Salon, Yatak odası…" style={{ width: 150 }} onKeyDown={(e) => { if (e.key === "Enter") { st.createRoom(fi, ctx.p, (e.target as HTMLInputElement).value); close(); } if (e.key === "Escape") close(); }} /> ↵</label>
              <div className="wctxrow">{["Salon", "Mutfak", "Yatak odası", "Çocuk odası", "Banyo", "WC", "Hol"].map((n) => <button key={n} onClick={() => { st.createRoom(fi, ctx.p, n); close(); }}>{n}</button>)}</div>
            </>);
          })()}
          <b>Boş alan</b>
          <Bt on={() => st.stairOps.add(fi, sn(ctx.p))}>🪜 Buraya merdiven koy</Bt>
          {ROOM_PRESETS.slice(0, 7).map(([n, rw, rd]) => <Bt key={n} on={() => st.placeRoom(fi, n, rw, rd, sn(ctx.p))}>➕ {n} koy</Bt>)}
        </>)}
      </div>
    );
  };
  /** 🔗 Bağ paneli: seçime göre uygun bağlar */
  const conPanel = () => {
    if (!(tool === "con" || cs.length)) return null;
    const cons = fl.cons ?? [];
    const isPt = cs.length > 0 && !!cs[0].e;
    const ws = cs.map((r) => fl.walls.find((q) => q.id === r.w));
    const mk = (k: Con["k"], v?: number) => { st.addCon(fi, { id: uid(), k, r: cs.map((r) => ({ ...r })), ...(v !== undefined ? { v } : {}) }); setCs([]); };
    const rel = cons.filter((c) => cs.some((r) => c.r.some((q) => q.w === r.w)));
    const list = cs.length ? rel : cons;
    const wl = (w?: Wall) => (w ? Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) : 0);
    const pp = (r: { w: string; e?: "a" | "b" }) => { const w = fl.walls.find((q) => q.id === r.w); return w ? w[r.e ?? "a"] : { x: 0, y: 0 }; };
    return (
      <div className="wctx wcon" style={{ left: conPos?.x ?? 8, top: conPos?.y ?? 8 }} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
        <b>🔗 Bağ{cs.length ? ` · ${cs.length} ${isPt ? "köşe" : "duvar"} seçili` : ""}</b>
        {!cs.length && <small className="muted">Duvara ya da köşeye tıkla (en çok 2). Ctrl+tık da olur. Sonra Paralel / Eşit / Dik / Yatay / Dikey / Ölçü bağı seç; ölçü değişince bağlı parçalar birlikte oynar.</small>}
        {cs.length === 1 && !isPt && ws[0] && (<>
          <button onClick={() => mk("h")}>─ Yatay yap</button>
          <button onClick={() => mk("v")}>│ Dikey yap</button>
          <label className="wctxlen">📏 Sabit ölçü <input key={cs[0].w} defaultValue={fm(wl(ws[0]))} inputMode="decimal" onKeyDown={(e) => { if (e.key === "Enter") { const L = parseFloat((e.target as HTMLInputElement).value.replace(",", ".")); if (L >= 0.2) { st.setWallLen(fi, cs[0].w, L); mk("len", L); } } }} /> m ↵</label>
        </>)}
        {cs.length === 1 && !isPt && ws[0] && (<div className="wctxrow">Kalınlık:{[0.1, 0.15, 0.2, 0.3].map((t) => <button key={t} className={Math.abs(ws[0]!.t - t) < 0.01 ? "on" : ""} onClick={() => st.wallOps.thick(fi, cs[0].w, t)}>{Math.round(t * 100)}</button>)}<button className="danger" onClick={() => { st.delWall(fi, cs[0].w); setCs([]); }}>🗑 Sil</button></div>)}
        {cs.length === 1 && !isPt && <small className="muted">İkinci duvar için Ctrl basılı tutup ona sağ (ya da sol) tıkla.</small>}
        {cs.length === 2 && !isPt && (<>
          <button onClick={() => mk("par")}>∥ Paralel yap</button>
          <button onClick={() => mk("eq")}>＝ Eşit uzunluk yap</button>
          <button onClick={() => mk("perp")}>⟂ Dik yap</button>
        </>)}
        {cs.length === 2 && isPt && (<>
          <button onClick={() => mk("alignH")}>↔ Aynı hizada (yatay çizgi)</button>
          <button onClick={() => mk("alignV")}>↕ Aynı hizada (dikey çizgi)</button>
          <label className="wctxlen">⟷ Mesafe <input key={cs.map((r) => r.w + r.e).join()} defaultValue={fm(Math.hypot(pp(cs[0]).x - pp(cs[1]).x, pp(cs[0]).y - pp(cs[1]).y))} inputMode="decimal" onKeyDown={(e) => { if (e.key === "Enter") { const L = parseFloat((e.target as HTMLInputElement).value.replace(",", ".")); if (L >= 0.1) mk("dist", L); } }} /> m ↵</label>
        </>)}
        {cs.length === 1 && isPt && <small className="muted">İkinci köşeyi de seç.</small>}
        {list.length > 0 && <small className="muted">{cs.length ? "Bu seçimdeki bağlar:" : `Tüm bağlar (${cons.length}):`}</small>}
        {list.slice(0, 8).map((c) => (
          <div key={c.id} className="wconrow"><span>{CON_SYM[c.k]} {CON_LABEL[c.k]}{c.v ? ` · ${fm(c.v)} m` : ""}</span><button className="danger" title="Bağı kaldır" onClick={() => st.delCon(fi, c.id)}>✕</button></div>
        ))}
        <div className="wctxrow">{cs.length > 0 && <button onClick={() => setCs([])}>Seçimi temizle</button>}<button onClick={() => { setCs([]); st.setTool("sel"); }}>Kapat</button></div>
      </div>
    );
  };
  /** kapı / pencere ayar paneli (sağ tık) */
  const opPanelEl = () => {
    if (!opPanel) return null;
    const o = fl.openings.find((q) => q.id === opPanel.id);
    const w = o ? fl.walls.find((q) => q.id === o.wall) : undefined;
    if (!o || !w) return null;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const set = (fn: (q: Opening) => Opening, note: string) => patch(fi, (f) => ({ ...f, openings: f.openings.map((q) => (q.id === o.id ? fn(q) : q)) }), note);
    const clampPos = (q: Opening, ww: number) => Math.max(ww / 2, Math.min(L - ww / 2, q.pos));
    return (
      <div className="wctx wcon" style={{ left: opPanel.x, top: opPanel.y }} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
        <b>{o.kind === "window" ? "🪟 Pencere" : "🚪 Kapı"} · {fm(o.w)} m</b>
        {o.kind === "window" && (<>
          <button title="Cam duvarın bir ucundan diğer ucuna uzanır; köşede bitişik duvarda da böyle cam varsa köşe cam olur" onClick={() => set((q) => ({ ...q, w: r3(L), pos: r3(L / 2), shape: "rect" }), "Cam boydan boya yapıldı. Beğenmezsen Geri al.")}>↔ Boydan boya</button>
          <button onClick={() => set((q) => ({ ...q, sill: 0.05, h: 2.3, shape: "rect" }), "Cam yerden tavana yapıldı.")}>↕ Yerden tavana</button>
        </>)}
        <div className="wctxrow">Genişlik:
          <button onClick={() => set((q) => { const ww = r3(Math.max(0.4, q.w - 0.2)); return { ...q, w: ww, pos: r3(clampPos(q, ww)) }; }, "Daraltıldı.")}>−20 cm</button>
          <button onClick={() => set((q) => { const ww = r3(Math.min(L, q.w + 0.2)); return { ...q, w: ww, pos: r3(clampPos(q, ww)) }; }, "Genişletildi.")}>+20 cm</button>
        </div>
        <div className="wctxrow"><button className="danger" onClick={() => { patch(fi, (f) => ({ ...f, openings: f.openings.filter((q) => q.id !== o.id) }), (o.kind === "window" ? "Pencere" : "Kapı") + " silindi."); setOpPanel(null); }}>🗑 Sil</button><button onClick={() => setOpPanel(null)}>Kapat</button></div>
      </div>
    );
  };
  /** seçili duvarın ölçüsünü hemen yazma kutusu (kenara ya da ölçü yazısına tıkla) */
  const lenBar = () => {
    const w = st.selW && tool === "sel" && !ctx ? fl.walls.find((q) => q.id === st.selW) : undefined;
    if (!w) return null;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const apply = (el: HTMLInputElement) => st.setWallLen(fi, w.id, parseFloat(el.value.replace(",", ".")));
    return (
      <div className="wlenbar" onPointerDown={(e) => e.stopPropagation()}>
        🧱 Duvar <b>{fm(L)} m</b> · Yeni ölçü
        <input key={w.id + ":" + fm(L)} autoFocus={focusId === w.id} defaultValue={fm(L)} inputMode="decimal" onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === "Enter") apply(e.currentTarget); }} />
        m <button onClick={(e) => apply((e.currentTarget.previousElementSibling as HTMLInputElement))}>↵ Uygula</button>
      </div>
    );
  };
  return (<>
    {ctxMenu()}
    {conPanel()}
    {opPanelEl()}
    {lenBar()}
    <svg ref={svgRef} onContextMenu={onCtx} onAuxClick={(e) => e.preventDefault()} onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }} className={"wedsvg t-" + tool} onMouseLeave={() => { setHovW(null); if (tool === "place") setGhost(null); }} viewBox={`0 0 ${W} ${H}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHov(null)}>
      {info.map(({ r, b }) => b?.rect ? <polygon key={"f" + r.id} points={boxCorners(b).map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill={sel === r.id ? "#f6dcb4" : "#faf6ec"} /> : null)}
      {(wsl ? slideWall(fl.walls, wsl.id, wsl.dist) : fl.walls).map((w0) => { const w = gs && w0.grp === gs.grp ? { ...w0, a: { x: w0.a.x + gs.dx, y: w0.a.y + gs.dy }, b: { x: w0.b.x + gs.dx, y: w0.b.y + gs.dy } } : w0; return <line key={w.id} x1={X(w.a.x)} y1={Y(w.a.y)} x2={X(w.b.x)} y2={Y(w.b.y)} stroke={cs.some((r) => r.w === w.id && !r.e) ? "#2d7dd2" : st.selW === w.id || multi.includes(w.id) ? "#d9822b" : "#3d382f"} strokeWidth={Math.max(2, w.t * s)} strokeLinecap="square" />; })}
      {tool === "trim" && trimSeg && hovW && <line x1={X(trimSeg.a.x)} y1={Y(trimSeg.a.y)} x2={X(trimSeg.b.x)} y2={Y(trimSeg.b.y)} stroke="#d23b2b" strokeWidth={Math.max(3, 0.2 * s)} strokeLinecap="butt" pointerEvents="none" />}
      {fl.openings.map((o) => {
        const w = fl.walls.find((q) => q.id === o.wall);
        if (!w) return null;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
        const op = opLive && opLive.id === o.id ? opLive.pos : o.pos;
        const a = { x: w.a.x + ux * (op - o.w / 2), y: w.a.y + uy * (op - o.w / 2) }, b = { x: w.a.x + ux * (op + o.w / 2), y: w.a.y + uy * (op + o.w / 2) };
        return (<g key={o.id}><line x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} stroke="#fffdf6" strokeWidth={Math.max(2, w.t * s + 1)} /><line x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} stroke={o.kind === "window" ? "#4a90c8" : "#a0623a"} strokeWidth={2} /></g>);
      })}
      {fl.items.map((it) => {
        const L = itemLive && itemLive.id === it.id ? itemLive : it;
        const on = selItem === it.id;
        return (
          <g key={it.id} transform={`translate(${X(L.x)} ${Y(L.y)}) rotate(${it.rot})`} pointerEvents="none">
            <rect x={(-it.w * s) / 2} y={(-it.d * s) / 2} width={it.w * s} height={it.d * s} rx={Math.min(4, (it.w * s) / 6)} fill={it.color} fillOpacity={0.88} stroke={on ? "#d9822b" : "#6b6455"} strokeWidth={on ? 2.5 : 1} />
            {it.w * s > 36 && it.d * s > 14 && <text className="wedlbl" transform={`rotate(${-it.rot})`} y={3} fontSize={8.5} textAnchor="middle" fill="#333">{it.name.length > 14 ? it.name.slice(0, 13) + "…" : it.name}</text>}
          </g>
        );
      })}
      {fi === 0 && (fl.porches ?? []).map((pc) => {
        const w = fl.walls.find((q) => q.id === pc.wall);
        if (!w) return null;
        const r = balconyRect(w, pc as unknown as Balcony);
        const xs = colLive && colLive.id === pc.id ? colLive.xs : porchColXs(fl, pc);
        return (
          <g key={"pc" + pc.id}>
            <polygon points={r.pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill="rgba(180,170,150,.25)" stroke="#8a8274" strokeWidth={1.2} strokeDasharray="5 3" pointerEvents="none" />
            {xs.map((x, i) => { const q = r.P(x, r.o0 + pc.d - 0.2); return <circle key={i} cx={X(q.x)} cy={Y(q.y)} r={Math.max(5, 0.14 * s)} fill="#fff" stroke="#d9822b" strokeWidth={2} style={{ cursor: "ew-resize" }} />; })}
          </g>
        );
      })}
      {fi === 0 && (fl.awnings ?? []).map((a) => {
        const w = fl.walls.find((q) => q.id === a.wall);
        if (!w) return null;
        const r = balconyRect(w, a as unknown as Balcony);
        const m = r.P(0, r.o0 + a.d / 2);
        return (
          <g key={"aw" + a.id} pointerEvents="none">
            <polygon points={r.pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill="rgba(93,97,102,.14)" stroke="#5d6166" strokeWidth={1.2} strokeDasharray="6 3" />
            <text x={X(m.x)} y={Y(m.y) + 4} fontSize={12} fontWeight={600} textAnchor="middle" fill="#3d4044">☕ Kahve alanı</text>
          </g>
        );
      })}
      {fl.stairs.map((q) => {
        const cs = sCorners(q), b = sBox(q), a = (q.rot * Math.PI) / 180;
        const n = Math.max(4, Math.round(b.D / 0.28));
        const on = st.selS === q.id;
        return (
          <g key={"st" + q.id}>
            <polygon points={cs.map((c) => `${X(c.x)},${Y(c.y)}`).join(" ")} fill={on ? "rgba(217,130,43,.25)" : "rgba(255,255,255,.75)"} stroke={on ? "#d9822b" : "#5d5a52"} strokeWidth={on ? 2.5 : 1.4} />
            {Array.from({ length: n - 1 }, (_, i) => { const y = -b.D / 2 + ((i + 1) * b.D) / n; const p1 = rotP({ x: -b.W / 2, y }, a), p2 = rotP({ x: b.W / 2, y }, a); return <line key={i} x1={X(q.x + p1.x)} y1={Y(q.y + p1.y)} x2={X(q.x + p2.x)} y2={Y(q.y + p2.y)} stroke="#8a8574" strokeWidth={0.8} />; })}
            <text className="wedlbl" x={X(q.x)} y={Y(q.y) + 4} fontSize={11} fontWeight={600} textAnchor="middle" fill="#5d5a52">🪜 {q.kind === "straight" ? "Düz" : q.kind === "spiral" ? "Döner" : q.kind}</text>
          </g>
        );
      })}
      {info.map(({ r, g, b }) => {
        const c = g && !g.open ? { x: g.cx, y: g.cy } : r.seed;
        const wpx = b?.rect ? (b.x1 - b.x0) * s : g && !g.open ? Math.sqrt(g.area) * s : 999;
        let dim = b?.rect ? `${fm(b.x1 - b.x0)} × ${fm(b.y1 - b.y0)} m` : "";
        const ar = g && !g.open ? fm(g.area) + " m²" : "";
        if (dim && (dim.length + ar.length + 3) * fs * 0.48 > wpx) dim = "";
        return (
          <g key={"t" + r.id} className="wedlbl">
            <text x={X(c.x)} y={Y(c.y) - fs * 0.45} fontSize={fs} fontWeight={600} textAnchor="middle" fill={sel === r.id ? "#8a4b0b" : "#2a2a26"}>{r.name}</text>
            {(dim || ar) && ar.length * fs * 0.45 < wpx && <text x={X(c.x)} y={Y(c.y) + fs * 0.95} fontSize={fs * 0.85} textAnchor="middle" fill="#5a554a">{dim}{dim && ar ? " · " : ""}{ar}</text>}
          </g>
        );
      })}
      {ghost && <g pointerEvents="none"><polygon points={ghost.pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill={ghost.ok ? "rgba(63,107,42,.18)" : "rgba(217,130,43,.18)"} stroke={ghost.ok ? "#3f6b2a" : "#d9822b"} strokeWidth={2} strokeDasharray="6 4" /><text className="wedlbl" x={ghost.pts.reduce((a, q) => a + X(q.x), 0) / ghost.pts.length} y={ghost.pts.reduce((a, q) => a + Y(q.y), 0) / ghost.pts.length} fontSize={13} fontWeight={600} textAnchor="middle">{ghost.label}</text></g>}
      {line && line.length > 0 && (
        <g pointerEvents="none">
          <polyline points={line.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill="none" stroke="#d9822b" strokeWidth={3} />
          {line.slice(1).map((q, i) => { const a = line[i]; const L = Math.hypot(q.x - a.x, q.y - a.y); return L > 0.05 ? <text key={"l" + i} className="wedlbl" x={(X(a.x) + X(q.x)) / 2} y={(Y(a.y) + Y(q.y)) / 2 - 8} fontSize={12} textAnchor="middle" fill="#8a4b0b">{fm(L)} m</text> : null; })}
          {(poly ?? []).map((q, i) => <circle key={"c" + i} cx={X(q.x)} cy={Y(q.y)} r={i === 0 ? 7 : 4.5} fill={i === 0 ? "#c2410c" : "#fff"} stroke="#d9822b" strokeWidth={2} />)}
        </g>
      )}
      {tool === "line" && lineA && hov && (() => {
        const L = Math.hypot(hov.x - lineA.x, hov.y - lineA.y);
        return (
          <g pointerEvents="none">
            <line x1={X(lineA.x)} y1={Y(lineA.y)} x2={X(hov.x)} y2={Y(hov.y)} stroke="#d9822b" strokeWidth={3} strokeDasharray="6 4" />
            <circle cx={X(lineA.x)} cy={Y(lineA.y)} r={5} fill="#fff" stroke="#d9822b" strokeWidth={2} />
            <text className="wedlbl" x={(X(lineA.x) + X(hov.x)) / 2} y={(Y(lineA.y) + Y(hov.y)) / 2 - 10} fontSize={13} fontWeight={600} textAnchor="middle" fill="#8a4b0b">{typed ? `${typed} m ↵` : `${fm(L)} m`}</text>
          </g>
        );
      })()}
      {(fl.cons ?? []).map((c, ci) => (
        <g key={"cn" + c.id} pointerEvents="none">
          {c.r.map((r, ri) => {
            const w = fl.walls.find((q) => q.id === r.w);
            if (!w) return null;
            const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
            const nx = -(w.b.y - w.a.y) / L, ny = (w.b.x - w.a.x) / L;
            const base = r.e ? w[r.e] : { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
            const k = (ci % 3) * 13 - 13;
            const x = X(base.x) - nx * (w.t * s / 2 + 12) + (r.e ? 0 : (w.b.x - w.a.x) / L * k), y = Y(base.y) - ny * (w.t * s / 2 + 12) + (r.e ? 0 : (w.b.y - w.a.y) / L * k);
            return <text key={ri} className="wedlbl" x={x} y={y + 4} fontSize={13} fontWeight={700} textAnchor="middle" fill="#2d5f9a">{CON_SYM[c.k]}</text>;
          })}
        </g>
      ))}
      {cs.filter((r) => r.e).map((r) => { const w = fl.walls.find((q) => q.id === r.w); return w ? <circle key={r.w + r.e} pointerEvents="none" cx={X(w[r.e!].x)} cy={Y(w[r.e!].y)} r={7} fill="rgba(45,125,210,.35)" stroke="#2d7dd2" strokeWidth={2.5} /> : null; })}
      {st.dims && (() => {
        // teknik resim gibi: dış cephe boyunca ölçü çizgileri (uzatma çizgisi + ok + yazı), içeride sadece seçili duvarın ölçüsü
        const wl = (w: { a: { x: number; y: number }; b: { x: number; y: number } }) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
        const tot = fl.walls.reduce((a, w) => a + wl(w), 0) || 1;
        const axis = fl.walls.filter((w) => Math.abs(w.b.x - w.a.x) < 0.02 || Math.abs(w.b.y - w.a.y) < 0.02).reduce((a, w) => a + wl(w), 0);
        const selW = fl.walls.find((q) => q.id === st.selW);
        const selDim = selW && (() => {
          const w = selW, L = wl(w);
          const nx = -(w.b.y - w.a.y) / L, ny = (w.b.x - w.a.x) / L, off = (w.t * s) / 2 + 12;
          const mx = (X(w.a.x) + X(w.b.x)) / 2, my = (Y(w.a.y) + Y(w.b.y)) / 2;
          const ang = (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI;
          const a2 = ang > 90 || ang < -90 ? ang + 180 : ang;
          const tx = mx + nx * off, ty = my + ny * off + 4;
          return <text key="seld" className="wedlbl wdim" x={tx} y={ty} fontSize={12} fontWeight={700} textAnchor="middle" fill="#c2410c" transform={`rotate(${a2} ${tx} ${ty})`}>{fm(L)}</text>;
        })();
        if (axis / tot < 0.6) {
          // döndürülmüş ev: eski usul, her duvarda
          return <g>{fl.walls.map((w) => {
            const L = wl(w);
            if (L * s < 38) return null;
            const nx = -(w.b.y - w.a.y) / L, ny = (w.b.x - w.a.x) / L, off = (w.t * s) / 2 + 9;
            const mx = (X(w.a.x) + X(w.b.x)) / 2, my = (Y(w.a.y) + Y(w.b.y)) / 2;
            const ang = (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI;
            const a2 = ang > 90 || ang < -90 ? ang + 180 : ang;
            const tx = mx + nx * off, ty = my + ny * off + 3, tr = `rotate(${a2} ${tx} ${ty})`;
            return <text key={"d" + w.id} className="wedlbl wdim" x={tx} y={ty} fontSize={9.5} textAnchor="middle" fill={st.selW === w.id ? "#c2410c" : "#6a6454"} transform={tr}>{fm(L)}</text>;
          })}</g>;
        }
        const pts = fl.walls.flatMap((w) => [w.a, w.b]);
        if (!pts.length) return null;
        const minX = Math.min(...pts.map((q) => q.x)), maxX = Math.max(...pts.map((q) => q.x));
        const minY = Math.min(...pts.map((q) => q.y)), maxY = Math.max(...pts.map((q) => q.y));
        const tol = 0.06;
        const cuts = (horiz: boolean, edge: number, lo: number, hi: number) => {
          // kenara değen dik duvarların kesim noktaları
          const v: number[] = [lo, hi];
          for (const w of fl.walls) {
            const vert = Math.abs(w.b.x - w.a.x) < 0.02, hor = Math.abs(w.b.y - w.a.y) < 0.02;
            if (horiz && vert && Math.min(w.a.y, w.b.y) - tol <= edge && Math.max(w.a.y, w.b.y) + tol >= edge && (Math.abs(w.a.y - edge) < tol || Math.abs(w.b.y - edge) < tol)) v.push(w.a.x);
            if (!horiz && hor && (Math.abs(w.a.x - edge) < tol || Math.abs(w.b.x - edge) < tol)) v.push(w.a.y);
          }
          v.sort((a, b) => a - b);
          return v.filter((x, k) => k === 0 || x - v[k - 1] > 0.05 && x >= lo - 0.01 && x <= hi + 0.01);
        };
        const colr = "#4a5a6a";
        type Side = "T" | "B" | "L" | "R";
        const chains: Record<Side, number[]> = {
          T: cuts(true, minY, minX, maxX), B: cuts(true, maxY, minX, maxX),
          L: cuts(false, minX, minY, maxY), R: cuts(false, maxX, minY, maxY),
        };
        const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, k) => Math.abs(x - b[k]) < 0.06);
        const sides: Side[] = ["T", "L"];
        if (!same(chains.B, chains.T) && chains.B.length > 2) sides.push("B");
        if (!same(chains.R, chains.L) && chains.R.length > 2) sides.push("R");
        const balD = Math.max(0, ...(fl.balconies ?? []).map((b) => b.d || 0));
        const els: React.ReactNode[] = [];
        const arrow = (x: number, y: number, dx: number, dy: number, k: string) => {
          // ok ucu (x,y), yönü (dx,dy) ölçü çizgisi boyunca dışa doğru
          const px = -dy, py = dx;
          return <polygon key={k} points={`${x},${y} ${x + dx * 8 + px * 2.6},${y + dy * 8 + py * 2.6} ${x + dx * 8 - px * 2.6},${y + dy * 8 - py * 2.6}`} fill={colr} />;
        };
        const dimLine = (side: Side, a: number, b: number, lvl: number, key: string, bold: boolean) => {
          const horiz = side === "T" || side === "B";
          const sgn = side === "T" || side === "L" ? -1 : 1; // dışa yön
          const edge = side === "T" ? minY : side === "B" ? maxY : side === "L" ? minX : maxX;
          // dışa taşan balkon / dış merdiven varsa ölçü çizgisi onların ötesine kayar
          const stOut = Math.max(0, ...fl.stairs.map((q) => (side === "B" ? q.y + 1.3 - maxY : side === "T" ? minY - (q.y - 1.3) : side === "R" ? q.x + 1.3 - maxX : minX - (q.x - 1.3))));
          const extra = Math.max(side === "B" ? balD : 0, stOut > 0.3 && stOut < 3 ? stOut : 0) * s;
          const od = 26 + lvl * 26 + extra; // px
          const L = b - a;
          const e0 = (horiz ? Y(edge) : X(edge)) + sgn * 5; // uzatma çizgisi başlangıcı
          const ln = (horiz ? Y(edge) : X(edge)) + sgn * od; // ölçü çizgisi
          const pa = horiz ? X(a) : Y(a), pb = horiz ? X(b) : Y(b);
          const P = (u: number, v: number) => (horiz ? { x: u, y: v } : { x: v, y: u });
          const A = P(pa, ln), B = P(pb, ln);
          const ext = (u: number, k: string) => { const q0 = P(u, e0), q1 = P(u, ln + sgn * 5); return <line key={k} x1={q0.x} y1={q0.y} x2={q1.x} y2={q1.y} stroke={colr} strokeWidth={0.8} />; };
          const dir = horiz ? { x: 1, y: 0 } : { x: 0, y: 1 };
          const mid = P((pa + pb) / 2, ln);
          const label = fm(L);
          const fits = Math.abs(pb - pa) >= 30;
          return (
            <g key={key} pointerEvents="none">
              {ext(pa, "e0")}{ext(pb, "e1")}
              <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={colr} strokeWidth={0.9} />
              {arrow(A.x, A.y, dir.x, dir.y, "a0")}{arrow(B.x, B.y, -dir.x, -dir.y, "a1")}
              {fits && (horiz
                ? <text className="wedlbl wdim" x={mid.x} y={mid.y - 4} fontSize={bold ? 12 : 11} fontWeight={bold ? 700 : 500} textAnchor="middle" fill={colr}>{label}</text>
                : <text className="wedlbl wdim" x={mid.x - 4} y={mid.y} fontSize={bold ? 12 : 11} fontWeight={bold ? 700 : 500} textAnchor="middle" fill={colr} transform={`rotate(-90 ${mid.x - 4} ${mid.y})`}>{label}</text>)}
            </g>
          );
        };
        for (const sd of sides) {
          const c = chains[sd];
          if (c.length > 2) for (let k = 0; k + 1 < c.length; k++) els.push(dimLine(sd, c[k], c[k + 1], 0, `${sd}c${k}`, false));
          els.push(dimLine(sd, c[0], c[c.length - 1], c.length > 2 ? 1 : 0, `${sd}t`, true));
        }
        return <g>{els}{selDim}</g>;
      })()}
      {hov && (tool === "poly" || tool === "line" || tool === "circle" || tool === "rect") && snapK.current && (() => {
        const h = { x: X(hov.x), y: Y(hov.y) }, k = snapK.current;
        return (
          <g pointerEvents="none">
            {k === "end" || k === "first" ? <rect x={h.x - 7} y={h.y - 7} width={14} height={14} fill="none" stroke="#2d5f9a" strokeWidth={2.5} /> : k === "mid" ? <polygon points={`${h.x},${h.y - 8} ${h.x + 8},${h.y + 6} ${h.x - 8},${h.y + 6}`} fill="none" stroke="#2d5f9a" strokeWidth={2.5} /> : null}
            <text className="wedlbl" x={h.x + 12} y={h.y + 22} fontSize={11} fill="#2d5f9a">{k === "end" ? "uç" : k === "first" ? "kapat" : k === "mid" ? "orta" : "yatay/dikey"}</text>
          </g>
        );
      })()}
      {box && <rect pointerEvents="none" x={X(Math.min(box.a.x, box.b.x))} y={Y(Math.min(box.a.y, box.b.y))} width={Math.abs(box.b.x - box.a.x) * s} height={Math.abs(box.b.y - box.a.y) * s} fill={box.b.x < box.a.x ? "rgba(63,160,60,.18)" : "rgba(30,120,230,.18)"} stroke={box.b.x < box.a.x ? "#3fa03c" : "#1e78e6"} strokeWidth={1.5} strokeDasharray={box.b.x < box.a.x ? "6 4" : undefined} />}
      {multi.length > 0 && (
        <g style={{ cursor: "pointer" }} onPointerDown={(e) => e.stopPropagation()} onClick={() => { st.delWalls(fi, multi, `${multi.length} duvar silindi. Beğenmezsen Geri al.`); setMulti([]); }}>
          <rect x={8} y={8} width={210} height={30} rx={8} fill="#c0392b" />
          <text x={113} y={28} fontSize={13} fontWeight={700} textAnchor="middle" fill="#fff">{`🗑 Seçilen ${multi.length} duvarı sil`}</text>
        </g>
      )}
      {(tool === "poly" || tool === "line" || tool === "circle" || tool === "rect") && hov && !poly && !lineA && <circle pointerEvents="none" cx={X(hov.x)} cy={Y(hov.y)} r={4.5} fill="#d9822b" />}
    </svg>
  </>);
}
