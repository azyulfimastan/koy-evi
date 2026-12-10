"use client";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Balcony, Porch, CatItem, Floor, FullData, Item, Opening, PlanData, Pt, Room, Stair, Wall } from "@/lib/types";
import { flatten, newFloor, normalizeFull, uid, unflatten, defaultFull, defaultBuild } from "@/lib/types";
import { roofInfo, ATTIC_MIN } from "@/lib/roof";
import { buildStages, floorCols } from "@/lib/stages";
import { BALCONY_RAILS, defaultBalcony, defaultPorch, inBalcony } from "@/lib/balcony";
import { placeExtStair, stairCheck, stairBox, stairLocal, stairRise, stairSteps } from "@/lib/stairs";
import { CATALOG, CATS, itemLocal } from "@/lib/furniture";
import { area, bounds, dist, fmt, perimeter, round3, setEdgeLength, snapTo, segProject } from "@/lib/geo";
import { filletCorner } from "@/lib/fillet";
import { endJoins, inRegion, rasterize, regionAt, wallGeom } from "@/lib/rooms";
import type { Region } from "@/lib/rooms";
import { VERSION } from "./App";
import dynamic from "next/dynamic";
import { floorBases, outsideFn, totalHeight, type V3 } from "@/lib/scene3d";
import { FACADES, applyFacade } from "@/lib/facade";
import { BASE_TEX, EXT_TEX, FLOOR_DEFAULT, FLOOR_TEX, INT_TEX, ROOF_TEX } from "@/lib/textures";
import type { Finish, EnvKind, EnvObj } from "@/lib/types";
import { GATE_KINDS, gateKeyOf, gateName, gateOpen, isGate, FENCES, TREE_ROWS, ZONES, fenceKeyOf, fenceTrees, isFenceTree, isGround, isLamp, isPerimeterFence, lampObj, outdoorLights, perimeterFence, treeKeyOf, zoneObj, type FenceKey, type GateKey, type TreeKey, type ZoneKey } from "@/lib/land";
import { entranceDoor } from "@/lib/solar";
import { alongWall, fitOpening, opAt } from "@/lib/opHit";
import { dressRooms, furnishFloor, furnishRoom, roomKind } from "@/lib/furnish";
import { cutWalls, autoRooms } from "@/lib/wallCut";
import { boxCorners, frameAngle, inBox, mainWalls, moveRoom, roomBox, standalone, swapRooms, vecToLocal } from "@/lib/roomOps";
import RoomEdit from "./editor/RoomEdit";
import { DOOR_STYLES, STEEL_DOORS, WIN_STYLES, type DoorStyle } from "@/lib/openingStyles";
import PlanCompare from "./PlanCompare";
import { GARAGE_LABEL, GARAGE_NAME, GARAGE_ROOFS, HOBI, carsInGarage, customGarageName, customGarageObj, customGarageOpen, customGarageRoof, garageKindOf, garageObjs, garageSize, hobiObj, isCustomGarage, isGarage, isHobi, roofOfName, withRoofWord, type GarageKind, type GarageRoof } from "@/lib/outb";
import { PLOT_R_FULL, PLOT_R_MAIN, plotRState } from "@/lib/ourPlot";
import { ENV_KINDS, MONTHS, compassName, newEnv, sunPos } from "@/lib/env";
import type { Pick3, View3DCmd, Walk } from "./View3D";

import Replay from "./Replay";
import Tour, { type DemoKind } from "./Tour";
import Guide from "./Guide";
import FamilyVotes from "./FamilyVotes";
import { getWho } from "@/lib/who";
import type { FamilyVote } from "@/lib/types";
const Backup = dynamic(() => import("./Backup"), { ssr: false });
const Report = dynamic(() => import("./Report"), { ssr: false });
const View3D = dynamic(() => import("./View3D"), { ssr: false, loading: () => <div className="v3 v3load">3D hazırlanıyor…</div> });

import { ROOM_COLORS, TOOL_HINT, WALL_COLOR, cloneF, defaults, near, type Saved, type Sel, type SnapInfo, type Tool, type View } from "./editor/shared";
import { drawPlan } from "./editor/drawPlan";
import { MatRow, NumField } from "./editor/fields";
import ShopPanel from "./ShopPanel";

export default function Editor({ id, onBack, onWizard }: { id: string; onBack: () => void; /** sihirbazla oluşturulan evlerde: sihirbaz ekranına dön */ onWizard?: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);

  const [name, setName] = useState("");
  const [full, setFull] = useState<FullData>(defaultFull());
  const [fi, setFi] = useState(0);
  const [view, setView] = useState<View>({ s: 40, ox: 0, oy: 0 });
  const [tool, setTool] = useState<Tool>("plot");
  const [sel, setSel] = useState<Sel>(null);
  // imleç önizlemesi: React yeniden çizimi tetiklemeden, karede bir kez tuvale çizilir
  const hoverRef = useRef<Pt | null>(null);
  /** 2D: hazır oda yerleştirme (tür + ölçü) ve sürüklenen oda önizlemesi */
  const [place2, setPlace2] = useState<null | { name: string | null; w: number; d: number }>(null);
  const place2Ref = useRef(place2);
  /** Sade 2D: düz renkli plan, odaya tıkla-ölçü yaz, sürükle-taşı, şekil çiz */
  const [simple, setSimpleS] = useState(true);
  useEffect(() => { try { if (localStorage.getItem("kte_simple2") === "0") setSimpleS(false); } catch { /* yok say */ } }, []);
  const setSimple = (v: boolean) => { setSimpleS(v); try { localStorage.setItem("kte_simple2", v ? "1" : "0"); } catch { /* yok say */ } };
  const simpleRef = useRef(simple);
  simpleRef.current = simple;
  /** çizilmekte olan çokgen (Şekil çiz) */
  const [poly, setPoly] = useState<Pt[] | null>(null);
  const polyRef = useRef(poly);
  polyRef.current = poly;
  const polyTap = useRef<{ t: number; x: number; y: number } | null>(null);
  place2Ref.current = place2;
  const [roomMenu2, setRoomMenu2] = useState(false);
  const [ghost2, setGhost2] = useState<null | { pts: Pt[]; label: string; ok: boolean }>(null);
  const snapRef = useRef<SnapInfo>(null);
  const lastTap = useRef<{ id: string; t: number } | null>(null);
  type Corner = { pt: Pt; src: "plot" | "wall" };
  const [marq, setMarq] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [corners, setCorners] = useState<Corner[]>([]);
  /** Sürükle-seç ile toplu seçim (2D) */
  type Multi = { walls: string[]; items: string[]; stairs: string[]; env: string[] };
  const [multi, setMulti] = useState<Multi | null>(null);
  const [boxSel, setBoxSel] = useState(false); // "Kutuyla seç" modu: oda üstünden de sürükle-seç
  const boxRef = useRef(false);
  boxRef.current = boxSel;
  const multiRef = useRef<Multi | null>(null);
  multiRef.current = multi;
  const [cornerSel, setCornerSel] = useState<number>(-1);
  const [cornerEdit, setCornerEdit] = useState<null | { c: Corner; first?: Pt; ang: string; l1: string; l2: string; rad: string; hasAng: boolean; hasL2: boolean; canRad: boolean }>(null);
  const [lenEdit, setLenEdit] = useState<{ kind: "wall" | "draw"; id?: string; x: number; y: number; v: string } | null>(null);
  const drawRef = useRef<() => void>(() => {});
  const rafDraw = useRef(0);
  const setHover = useCallback((p: Pt | null) => {
    const cur = hoverRef.current;
    if (cur === p || (cur && p && cur.x === p.x && cur.y === p.y)) return;
    hoverRef.current = p;
    if (!rafDraw.current)
      rafDraw.current = requestAnimationFrame(() => {
        rafDraw.current = 0;
        drawRef.current();
      });
  }, []);
  const [chain, setChain] = useState<Pt | null>(null);
  const [note, setNote] = useState("");
  const [pick, setPick] = useState<CatItem | null>(null);
  const [envPick, setEnvPick] = useState<EnvKind | null>(null);
  const envPickRef = useRef(envPick);
  envPickRef.current = envPick;
  const [walk, setWalk] = useState<Walk>(null);
  const [pan3, setPan3] = useState(false);
  const [pick3, setPick3] = useState<Pick3 | null>(null);
  const [playing, setPlaying] = useState(false);
  const [walkRoom, setWalkRoom] = useState("center");
  const [is3d, setIs3d] = useState(false);
  // bilgisayarda proje doğrudan 3D açılır (düzenleme 3D'de)
  // sihirbazdan "Sade 2D'de düzenle" ile gelindiyse 2D açılır
  const open2d = useRef(false);
  useEffect(() => {
    try { if (sessionStorage.getItem("kte_open2d") === id) { sessionStorage.removeItem("kte_open2d"); open2d.current = true; setTool("select"); return; } } catch { /* yok say */ }
    setIs3d(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** 3D → 2D'ye geçince evin o anki hâli saklanır; 3D'ye dönünce önce/şimdi kesitle karşılaştırılır */
  const [cmpBase, setCmpBase] = useState<FullData | null>(null);
  const [cmpAsk, setCmpAsk] = useState(false);
  const [cmpOpen, setCmpOpen] = useState(false);
  const was3d = useRef<boolean | null>(null);
  const planFitted = useRef(false);
  const fitRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (is3d) return;
    // 3D ile açılınca plan hiç sığdırılmadı: 2D'ye ilk dönüşte sığdır
    const t = window.setTimeout(() => { if (!planFitted.current || !(viewRef.current.s > 0)) { planFitted.current = true; fitRef.current(); } }, 80);
    return () => window.clearTimeout(t);
  }, [is3d]);
  const [live3, setLive3] = useState(false);
  // Çift/üç tıkla tam ekran: hangi panel tam ekran (null = normal)
  const [fs, setFs] = useState<null | "plan" | "live" | "main3d">(null);
  const fsRef = useRef(fs);
  fsRef.current = fs;
  const mt = useRef<{ zone: string; up: number; x: number; y: number; n: number; ok: boolean; snap: { full: FullData; pl: number; chain: Pt | null } | null }>({ zone: "", up: 0, x: 0, y: 0, n: 0, ok: false, snap: null });
  const live3First = useRef(true);
  const [showRep, setShowRep] = useState(false);
  const [showBak, setShowBak] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideTool, setGuideTool] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [replayOpen, setReplayOpen] = useState(false);
  const [helpMenu, setHelpMenu] = useState(false);
  const [helpPos, setHelpPos] = useState({ top: 100, right: 8 });
  const [more, setMore] = useState(() => {
    try {
      return localStorage.getItem("kte_fold") === "open" || window.innerWidth >= 900; // geniş ekranda hepsi açık
    } catch {
      return true;
    }
  });
  const is3dRef = useRef(is3d);
  is3dRef.current = is3d;
  const [v3, setV3] = useState<V3>({ floors: "all", roof: true, items: true, sec: "none" });
  const [secPos, setSecPos] = useState(1.3);
  const [secFlip, setSecFlip] = useState(false);
  const [cmd3, setCmd3] = useState<View3DCmd | undefined>(undefined);
  const inWalk = !!walk;
  const dfull = useDeferredValue(full);
  useEffect(() => { if (live3First.current) { live3First.current = false; return; } const t = window.setTimeout(() => fit(), 120); return () => window.clearTimeout(t); }, [live3]);
  const liveV3 = useMemo<V3>(() => ({ floors: "all", roof: full.roof.kind !== "none", items: true, sec: "none" }), [full.roof.kind]);
  const noop = useCallback(() => {}, []);
  const [draw3, setDraw3] = useState<null | "wall" | "room">(null);
  const [katMenu, setKatMenu] = useState(false);
  const [guide3, setGuide3] = useState(false);
  const [shop3, setShop3] = useState(false);
  const v3eff = useMemo<V3>(() => (inWalk ? { ...v3, sec: "none", floors: "all" } : draw3 ? { ...v3, sec: "none", floors: "upto", roof: false } : v3), [v3, inWalk, draw3]);
  const [cat, setCat] = useState(CATS[0]);
  const [cust, setCust] = useState({ name: "", w: "100", d: "60", h: "75", color: "#d9d3b8" });
  const [saved, setSaved] = useState<Saved>("saved");
  const [loaded, setLoaded] = useState(false);
  const [panel, setPanel] = useState(true);
  const [, bump] = useState(0);

  const fullRef = useRef(full);
  useEffect(() => {
    const prev = was3d.current;
    was3d.current = is3d;
    if (prev === true && !is3d) { setCmpBase(cloneF(fullRef.current)); setCmpAsk(false); setCmpOpen(false); planFitted.current = true; window.setTimeout(() => fitHouse(), 150); }
    if (prev === false && is3d && cmpBase) setCmpAsk(JSON.stringify(cmpBase.floors) !== JSON.stringify(fullRef.current.floors));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [is3d]);
  useEffect(() => { if (loaded && open2d.current) { open2d.current = false; planFitted.current = true; window.setTimeout(() => fitHouse(), 200); } }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  fullRef.current = full;
  const fiRef = useRef(fi);
  fiRef.current = fi;
  const data = useMemo<PlanData>(() => flatten(full, fi), [full, fi]);
  const setData = useCallback((next: PlanData) => setFull((prev) => unflatten(prev, fiRef.current, next)), []);
  const cloneFull = () => cloneF(fullRef.current);

  const past = useRef<FullData[]>([]);
  const future = useRef<FullData[]>([]);
  const dataRef = useRef(data);
  dataRef.current = data;
  const viewRef = useRef(view);
  viewRef.current = view;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const chainRef = useRef(chain);
  chainRef.current = chain;
  const chainFirst = useRef<Pt | null>(null);
  const chainCount = useRef(0);
  const selRef = useRef(sel);
  selRef.current = sel;

  const { plot, walls, openings, rooms, stairs, items, custom, env } = data;
  const pickRef = useRef(pick);
  pickRef.current = pick;

  // ---------- türetilmiş veri ----------
  const joins = useMemo(() => endJoins(walls), [walls]);
  const raster = useMemo(() => rasterize(walls), [walls]);
  const regions = useMemo(() => {
    const m = new Map<string, Region | null>();
    for (const r of rooms) m.set(r.id, regionAt(raster, r.seed));
    return m;
  }, [raster, rooms]);
  const roomCanvases = useMemo(() => {
    const m = new Map<string, HTMLCanvasElement>();
    if (typeof document === "undefined") return m;
    for (const r of rooms) {
      const reg = regions.get(r.id);
      if (!reg || reg.open) continue;
      const c = document.createElement("canvas");
      c.width = reg.w;
      c.height = reg.h;
      const g = c.getContext("2d")!;
      const img = g.createImageData(reg.w, reg.h);
      const hex = r.color.replace("#", "");
      const R = parseInt(hex.slice(0, 2), 16);
      const G = parseInt(hex.slice(2, 4), 16);
      const B = parseInt(hex.slice(4, 6), 16);
      for (let i = 0; i < reg.mask.length; i++) {
        if (reg.mask[i]) {
          img.data[i * 4] = R;
          img.data[i * 4 + 1] = G;
          img.data[i * 4 + 2] = B;
          img.data[i * 4 + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      m.set(r.id, c);
    }
    return m;
  }, [regions, rooms]);

  // ---------- yükle ----------
  useEffect(() => {
    let dead = false;
    fetch("/api/projects/" + id)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((p) => {
        if (dead) return;
        const d = normalizeFull(p.data);
        hasThumb.current = !!p.thumb;
        base.current = p.updatedAt ?? 0;
        setVotes(d.family?.votes ?? []);
        setName(p.name);
        setFull(d);
        setFi(0);
        setTool(d.plot.closed ? "select" : "plot");
        setLoaded(true);
        requestAnimationFrame(() => fit(flatten(d, 0)));
      })
      .catch(() => {
        if (!dead) onBack();
      });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ---------- otomatik kaydet ----------
  const latest = useRef({ name, full });
  latest.current = { name, full };
  const dirty = useRef(false);
  const ver = useRef(0);
  const first = useRef(true);

  // aile çakışma koruması: sunucudaki son sürüm (base) bizden yeniyse kayıt 409 döner
  const base = useRef(0);
  const saveQ = useRef<Promise<void>>(Promise.resolve());
  const conflictRef = useRef<{ by: string } | null>(null);
  const [conflict, setConflict] = useState<{ by: string } | null>(null);
  const [votes, setVotes] = useState<FamilyVote[]>([]);
  const [showFam, setShowFam] = useState(false);

  const putNow = useCallback(
    (keepalive = false, force = false) => {
      const run = async () => {
        if (conflictRef.current && !force) return;
        const v = ver.current;
        const body = JSON.stringify({ name: latest.current.name, data: latest.current.full, by: getWho(), base: base.current, force: force || undefined });
        try {
          const r = await fetch("/api/projects/" + id, { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive });
          if (r.status === 409) {
            const j = (await r.json().catch(() => ({}))) as { by?: string };
            conflictRef.current = { by: j.by ?? "" };
            setConflict(conflictRef.current);
            setSaved("error");
            return;
          }
          if (r.ok) {
            const j = (await r.json().catch(() => null)) as { updatedAt?: number } | null;
            if (j?.updatedAt) base.current = j.updatedAt;
            if (v === ver.current) dirty.current = false;
          }
          setSaved(r.ok ? (v === ver.current ? "saved" : "saving") : "error");
        } catch {
          setSaved("error");
        }
      };
      // kayıtlar sırayla gider (ikisi aynı anda gidip birbirini çakışma sanmasın)
      const p = saveQ.current.then(run, run);
      saveQ.current = p;
      return p;
    },
    [id]
  );

  /** sunucudaki güncel hâli aç (başkasının değişikliği) */
  const reloadServer = useCallback(
    async (msg?: string) => {
      const r = await fetch("/api/projects/" + id).catch(() => null);
      if (!r?.ok) return setNote("Yüklenemedi, bağlantıyı kontrol et.");
      const p = await r.json();
      const d = normalizeFull(p.data);
      base.current = p.updatedAt ?? 0;
      first.current = true; // bu yükleme yeni kayıt sayılmasın
      dirty.current = false;
      conflictRef.current = null;
      setConflict(null);
      past.current = [];
      future.current = [];
      setVotes(d.family?.votes ?? []);
      setName(p.name);
      setFull(d);
      setFi((f) => Math.min(f, d.floors.length - 1));
      setSaved("saved");
      if (msg) setNote(msg);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id]
  );

  // pencereye dönünce: başkası bu arada değiştirdiyse göster (değişikliğim yoksa kendiliğinden yükle)
  useEffect(() => {
    if (!loaded) return;
    let lastCheck = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || conflictRef.current || Date.now() - lastCheck < 8000) return;
      lastCheck = Date.now();
      try {
        const r = await fetch("/api/projects/" + id + "?meta=1");
        if (!r.ok) return;
        const m = (await r.json()) as { updatedAt: number; by: string };
        if (m.updatedAt <= base.current) return;
        if (!dirty.current) reloadServer(`${m.by || "Başka biri"} bu evde değişiklik yaptı; güncel hâli yüklendi.`);
        else {
          conflictRef.current = { by: m.by };
          setConflict(conflictRef.current);
        }
      } catch {
        /* çevrimdışı: sonra tekrar bakılır */
      }
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [loaded, id, reloadServer]);

  async function saveMineAsCopy() {
    const nm = (latest.current.name || "Ev") + " (benim hâlim)";
    const r = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nm, data: latest.current.full, by: getWho() }) }).catch(() => null);
    if (!r?.ok) return setNote("Kopya kaydedilemedi.");
    await reloadServer(`Senin hâlin “${nm}” adıyla Evlerim'e kaydedildi; burada onun hâli açık.`);
  }
  function overwriteMine() {
    conflictRef.current = null;
    setConflict(null);
    setSaved("saving");
    putNow(false, true).then(() => setNote("Senin hâlin kaydedildi; öbür hâl Yedek → sürüm geçmişinde duruyor."));
  }

  useEffect(() => {
    if (!loaded) return;
    if (first.current) {
      first.current = false;
      return;
    }
    dirty.current = true;
    ver.current += 1;
    setSaved("saving");
    const t = setTimeout(() => putNow(), 600);
    return () => clearTimeout(t);
  }, [full, name, loaded, putNow]);

  // sayfadan/Editor'den çıkarken bekleyen değişikliği hemen gönder
  useEffect(() => {
    const flush = () => {
      if (dirty.current) putNow(true);
    };
    const onVis = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
      flush();
    };
  }, [putNow]);

  const hasThumb = useRef(false);
  const [leaving, setLeaving] = useState(false);
  async function goBack() {
    const changed = ver.current > 0 || !hasThumb.current;
    setLeaving(true);
    if (dirty.current) await putNow();
    const snap = full;
    onBack();
    // evler listesinde görünecek küçük 3B resim (arka planda)
    let skip = false;
    try {
      skip = localStorage.getItem("kte_nothumb") === "1"; // otomatik testlerde
    } catch {
      /* yok say */
    }
    if (!skip && changed && snap.floors.some((f) => f.walls.length)) {
      setTimeout(async () => {
        try {
          const { render3d } = await import("@/lib/report");
          const cv = render3d(snap, [0.9, 0.5, 1], 640, 400, false, 0.72, 1024);
          const thumb = cv.toDataURL("image/jpeg", 0.78);
          await fetch("/api/projects/" + id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ thumb }) });
          window.dispatchEvent(new CustomEvent("kte-thumb"));
        } catch {
          /* resim olmasa da sorun değil */
        }
      }, 50);
    }
  }

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 3500);
    return () => clearTimeout(t);
  }, [note]);

  // ---------- geçmiş ----------
  const commit = useCallback((before: FullData) => {
    past.current.push(cloneF(before));
    if (past.current.length > 200) past.current.shift();
    future.current = [];
    bump((n) => n + 1);
  }, []);
  const apply = useCallback(
    (next: PlanData) => {
      commit(fullRef.current);
      setData(next);
    },
    [commit, setData]
  );
  const undo = useCallback(() => {
    const p = past.current.pop();
    if (!p) return;
    future.current.push(cloneF(fullRef.current));
    setFull(p);
    setFi((f) => Math.min(f, p.floors.length - 1));
    setSel(null);
    setChain(null);
    bump((n) => n + 1);
  }, []);
  const redo = useCallback(() => {
    const p = future.current.pop();
    if (!p) return;
    past.current.push(cloneF(fullRef.current));
    setFull(p);
    setFi((f) => Math.min(f, p.floors.length - 1));
    setSel(null);
    bump((n) => n + 1);
  }, []);

  // ---------- görünüm ----------
  fitRef.current = () => fit();
  function fit(d: PlanData = dataRef.current) {
    const el = wrap.current;
    if (!el) return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    const pts: Pt[] = [...d.plot.points];
    d.walls.forEach((w) => pts.push(w.a, w.b));
    d.stairs.forEach((st) => pts.push({ x: st.x, y: st.y }));
    if (pts.length < 2) {
      setView({ s: 40, ox: W / 2 - 15 * 40, oy: H / 2 - 10 * 40 });
      return;
    }
    const b = bounds(pts);
    const w = Math.max(b.maxX - b.minX, 1);
    const h = Math.max(b.maxY - b.minY, 1);
    const pad = W < 600 ? 50 : 140;
    const extra = tourOpen ? Math.min(230, H * 0.3) : 0; // demo kartı altta yer kaplar
    const s = Math.min((W - pad) / w, (H - pad - extra) / h);
    setView({ s, ox: W / 2 - ((b.minX + b.maxX) / 2) * s, oy: (H - extra) / 2 - ((b.minY + b.maxY) / 2) * s });
  }
  /** ekran noktası → dönmemiş tuval noktası (görünüm dönüşünü geri al) */
  const unrot = (sx: number, sy: number) => {
    const r = viewRef.current.r ?? 0;
    const el = wrap.current;
    if (!r || !el) return { x: sx, y: sy };
    const cx = el.clientWidth / 2, cy = el.clientHeight / 2;
    const dx = sx - cx, dy = sy - cy, c = Math.cos(r), sn = Math.sin(r);
    return { x: cx + dx * c + dy * sn, y: cy - dx * sn + dy * c };
  };
  const toWorld = (sx: number, sy: number): Pt => {
    const q = unrot(sx, sy);
    return { x: (q.x - viewRef.current.ox) / viewRef.current.s, y: (q.y - viewRef.current.oy) / viewRef.current.s };
  };
  const toScreen = (p: Pt) => {
    const v = viewRef.current;
    const x = p.x * v.s + v.ox, y = p.y * v.s + v.oy;
    const r = v.r ?? 0;
    const el = wrap.current;
    if (!r || !el) return { x, y };
    const cx = el.clientWidth / 2, cy = el.clientHeight / 2;
    const dx = x - cx, dy = y - cy, c = Math.cos(r), sn = Math.sin(r);
    return { x: cx + dx * c - dy * sn, y: cy + dx * sn + dy * c };
  };
  /** dünya noktası wp, ekranda m'de kalsın diye ox/oy hesapla (zoom için) */
  const anchorView = (wp: Pt, m: { x: number; y: number }, ns: number): View => {
    const v = viewRef.current;
    const q = unrot(m.x, m.y);
    return { ...v, s: ns, ox: q.x - wp.x * ns, oy: q.y - wp.y * ns };
  };

  // ---------- yardımcılar ----------
  const sn = (p: Pt): Pt => ({ x: round3(snapTo(p.x, dataRef.current.snap)), y: round3(snapTo(p.y, dataRef.current.snap)) });

  /** zincirdeki son noktadan w2'ye duvar ekler (ilk tıklamada zinciri başlatır) */
  function addWallTo(w2: Pt) {
    const cur = dataRef.current;
    const ch = chainRef.current;
    if (!ch) {
      setChain(w2);
      chainFirst.current = w2;
      chainCount.current = 0;
      return;
    }
    if (dist(ch, w2) < 1e-6) {
      setChain(null);
      return;
    }
    const wall: Wall = { id: uid(), a: ch, b: w2, t: cur.defT, color: WALL_COLOR };
    apply({ ...cur, walls: [...cur.walls, wall] });
    chainCount.current += 1;
    if (chainFirst.current && near(w2, chainFirst.current) && chainCount.current >= 2) setChain(null);
    else setChain(w2);
  }

  /** seçili duvarı en yakın dik/düz açıya getirir (başlangıç ucu sabit, uzunluk korunur) */
  function straightenWall(id: string) {
    const d = dataRef.current;
    const w = d.walls.find((x) => x.id === id);
    if (!w) return;
    const L = dist(w.a, w.b);
    if (L < 0.01) return;
    const th = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
    const angs: number[] = [];
    for (let k = 0; k < 4; k++) angs.push((k * Math.PI) / 2);
    for (const o of d.walls) {
      if (o.id === id) continue;
      let phi: number | null = null;
      if (near(o.a, w.a) || near(o.b, w.a)) phi = Math.atan2(o.b.y - o.a.y, o.b.x - o.a.x);
      if (phi !== null) for (let k = 0; k < 4; k++) angs.push(phi + (k * Math.PI) / 2);
    }
    let bestA = angs[0];
    let bestD = Infinity;
    for (const a of angs) {
      const df = Math.abs(((th - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (df < bestD) {
        bestD = df;
        bestA = a;
      }
    }
    const nb = { x: round3(w.a.x + Math.cos(bestA) * L), y: round3(w.a.y + Math.sin(bestA) * L) };
    if (near(nb, w.b, 1e-4)) {
      setNote("Bu duvar zaten düz/dik.");
      return;
    }
    apply({ ...d, walls: moveEndpoints(d, w.b, nb) });
  }

  /** çift tıklama / çizerken rakam yazma: ölçü kutusunu açar */
  function openLenWall(id: string) {
    const w = dataRef.current.walls.find((x) => x.id === id);
    if (!w) return;
    const m = toScreen({ x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 });
    setLenEdit({ kind: "wall", id, x: m.x, y: m.y, v: dist(w.a, w.b).toFixed(2).replace(".", ",") });
  }
  /** köşeye bağlı komşu uçlar (en çok iki) */
  function cornerNeighbors(c: Corner, first?: Pt): Pt[] {
    const out0 = cornerNeighborsRaw(c);
    if (first && out0.length === 2 && near(out0[1], first, 1e-6)) return [out0[1], out0[0]];
    return out0;
  }
  function cornerNeighborsRaw(c: Corner): Pt[] {
    const d = dataRef.current;
    if (c.src === "plot") {
      const pts = d.plot.points;
      const i = pts.findIndex((q) => near(q, c.pt, 1e-6));
      if (i < 0) return [];
      const n = pts.length;
      const out: Pt[] = [];
      if (d.plot.closed || i > 0) out.push(pts[(i - 1 + n) % n]);
      if (d.plot.closed || i < n - 1) out.push(pts[(i + 1) % n]);
      return out;
    }
    const out: Pt[] = [];
    for (const w of d.walls) {
      if (near(w.a, c.pt, 1e-6) && !out.some((q) => near(q, w.b, 1e-6))) out.push({ ...w.b });
      else if (near(w.b, c.pt, 1e-6) && !out.some((q) => near(q, w.a, 1e-6))) out.push({ ...w.a });
    }
    return out.slice(0, 2);
  }
  function openCorner(i: number) {
    const c = corners[i];
    if (!c) return;
    setCornerSel(i);
    openCornerAt(c);
  }
  /** bir kenara çift tıklanınca: tıklanan uca yakın köşe, 1. kenar = tıklanan kenar */
  function openEdgeAt(src: "plot" | "wall", a: Pt, b: Pt, click: Pt) {
    const useA = dist(a, click) <= dist(b, click);
    const c: Corner = { pt: { ...(useA ? a : b) }, src };
    const far = useA ? b : a;
    setCorners([c]);
    setCornerSel(0);
    openCornerAt(c, { ...far });
  }
  function openCornerAt(c: Corner, first?: Pt) {
    const nb = cornerNeighbors(c, first);
    if (!nb.length) return;
    const fmtN = (v: number) => v.toFixed(2).replace(".", ",");
    let ang = "";
    if (nb.length >= 2) {
      const a1 = Math.atan2(nb[0].y - c.pt.y, nb[0].x - c.pt.x);
      const a2 = Math.atan2(nb[1].y - c.pt.y, nb[1].x - c.pt.x);
      let da = Math.abs(a1 - a2) * (180 / Math.PI);
      if (da > 180) da = 360 - da;
      ang = da.toFixed(1).replace(".", ",");
    }
    setCornerEdit({ c, first, ang, l1: fmtN(dist(c.pt, nb[0])), l2: nb[1] ? fmtN(dist(c.pt, nb[1])) : "", rad: "0,5", hasAng: nb.length >= 2, hasL2: nb.length >= 2, canRad: c.src !== "plot" && nb.length >= 2 });
  }
  function applyCorner(ang90 = false) {
    const ce = cornerEdit;
    if (!ce) return;
    const nb = cornerNeighbors(ce.c, ce.first);
    if (!nb.length) { setCornerEdit(null); return; }
    const P = ce.c.pt;
    const num = (t: string) => parseFloat(t.replace(",", "."));
    const L1 = num(ce.l1);
    const L2 = ce.hasL2 ? num(ce.l2) : NaN;
    const T = ang90 ? 90 : ce.hasAng ? num(ce.ang) : NaN;
    if (!(L1 >= 0.1 && L1 <= 500) || (ce.hasL2 && !(L2 >= 0.1 && L2 <= 500))) { setNote("Ölçü 0,1 ile 500 m arasında olmalı."); return; }
    if (ce.hasAng && !(T > 0 && T < 180)) { setNote("Açı 0 ile 180 derece arasında olmalı."); return; }
    const A = nb[0];
    const B = nb[1];
    const ua = { x: (A.x - P.x) / (dist(A, P) || 1), y: (A.y - P.y) / (dist(A, P) || 1) };
    const A2: Pt = { x: round3(P.x + ua.x * L1), y: round3(P.y + ua.y * L1) };
    let B2: Pt | null = null;
    if (B) {
      const ub = { x: (B.x - P.x) / (dist(B, P) || 1), y: (B.y - P.y) / (dist(B, P) || 1) };
      const cr = ua.x * ub.y - ua.y * ub.x;
      const sgn = cr < 0 ? -1 : 1;
      const th = (T * Math.PI) / 180 * sgn;
      const nx = ua.x * Math.cos(th) - ua.y * Math.sin(th);
      const ny = ua.x * Math.sin(th) + ua.y * Math.cos(th);
      B2 = { x: round3(P.x + nx * L2), y: round3(P.y + ny * L2) };
    }
    const d = dataRef.current;
    if (ce.c.src === "plot") {
      const pts = d.plot.points.map((q) => ({ ...q }));
      pts.forEach((q, k) => {
        if (near(q, A, 1e-6)) pts[k] = { ...A2 };
        else if (B && B2 && near(q, B, 1e-6)) pts[k] = { ...B2 };
      });
      apply({ ...d, plot: { ...d.plot, points: pts } });
    } else {
      let walls = moveEndpoints(d, A, A2);
      if (B && B2) walls = moveEndpoints({ ...d, walls }, B, B2);
      apply({ ...d, walls });
    }
    setCornerEdit(null);
    setCorners([]);
    setCornerSel(-1);
  }
  /** köşeyi yuvarla (radius): iki duvarın ucu kısalır, aralarına yumuşak yay eklenir */
  function applyRadius() {
    const ce = cornerEdit;
    if (!ce) return;
    const r = parseFloat(ce.rad.replace(",", "."));
    const d = dataRef.current;
    const res = filletCorner(d.walls, d.openings, ce.c.pt, r);
    if ("error" in res) { setNote(res.error); return; }
    apply({ ...d, walls: res.walls, openings: res.openings });
    setCornerEdit(null);
    setCorners([]);
    setCornerSel(-1);
  }
  function openLenDraw(first = "") {
    const ch = chainRef.current;
    const hv = hoverRef.current;
    if (!ch) return;
    const m = toScreen(hv ? { x: (ch.x + hv.x) / 2, y: (ch.y + hv.y) / 2 } : ch);
    setLenEdit({ kind: "draw", x: m.x, y: m.y, v: first });
  }
  function commitLen() {
    const le = lenEdit;
    setLenEdit(null);
    if (!le) return;
    const v = parseFloat(le.v.replace(",", "."));
    if (!isFinite(v) || v < 0.1 || v > 200) {
      if (le.v.trim()) setNote("Ölçü 0,1 ile 200 m arasında olmalı.");
      return;
    }
    const d = dataRef.current;
    if (le.kind === "wall" && le.id) {
      const w = d.walls.find((x) => x.id === le.id);
      if (!w) return;
      const nb = setEdgeLength([w.a, w.b], 0, round3(v))[1];
      apply({ ...d, walls: moveEndpoints(d, w.b, nb) });
    } else if (le.kind === "draw") {
      const ch = chainRef.current;
      if (!ch) return;
      const hv = hoverRef.current;
      let ux = 1;
      let uy = 0;
      if (hv && dist(hv, ch) > 1e-6) {
        const L = dist(hv, ch);
        ux = (hv.x - ch.x) / L;
        uy = (hv.y - ch.y) / L;
      }
      addWallTo({ x: round3(ch.x + ux * v), y: round3(ch.y + uy * v) });
    }
  }

  function snapWall(raw: Pt, from: Pt | null): Pt {
    const d = dataRef.current;
    const R = 12 / viewRef.current.s;
    const set = (kind: NonNullable<SnapInfo>["kind"], label: string, guides: { a: Pt; b: Pt }[] = []) => {
      snapRef.current = { kind, label, guides };
    };
    // 1) uç noktalar
    let best: Pt | null = null;
    let bd = R;
    const cands: Pt[] = [...d.plot.points];
    d.walls.forEach((w) => cands.push(w.a, w.b));
    for (const c of cands) {
      const dd = dist(c, raw);
      if (dd < bd) {
        bd = dd;
        best = c;
      }
    }
    if (best) {
      set("end", "Uç nokta");
      return { x: best.x, y: best.y };
    }
    // 2) duvar orta noktaları
    for (const w of d.walls) {
      const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
      if (dist(m, raw) < R) {
        set("mid", "Orta nokta");
        return { x: round3(m.x), y: round3(m.y) };
      }
    }
    // 3) açı kilidi (çizilen duvarın başlangıcına göre)
    if (from) {
      const dx = raw.x - from.x;
      const dy = raw.y - from.y;
      const L = Math.hypot(dx, dy);
      if (L > 0.05) {
        const th = Math.atan2(dy, dx);
        // önceki duvar (zincirin son duvarı) yönü
        let phi: number | null = null;
        for (const w of d.walls) {
          if (near(w.b, from) && dist(w.a, w.b) > 0.01) phi = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
          else if (near(w.a, from) && dist(w.a, w.b) > 0.01) phi = Math.atan2(w.a.y - w.b.y, w.a.x - w.b.x);
        }
        const D = Math.PI / 180;
        const cs: { a: number; tol: number; label: string }[] = [];
        for (let k = 0; k < 4; k++) cs.push({ a: (k * Math.PI) / 2, tol: 5 * D, label: k % 2 ? "Dikey" : "Yatay" });
        if (phi !== null) {
          for (let k = 0; k < 4; k++) {
            const a = phi + (k * Math.PI) / 2;
            cs.push({ a, tol: 5 * D, label: k % 2 ? "90° (önceki duvara dik)" : "Önceki duvarla düz" });
          }
        }
        for (let k = 0; k < 8; k++) if (k % 2) cs.push({ a: (k * Math.PI) / 4, tol: 3 * D, label: "45°" });
        let pick: { a: number; diff: number; label: string } | null = null;
        for (const c of cs) {
          const df = Math.abs(((th - c.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI); // açı farkı, 0 = aynı yön
          if (df < c.tol && (!pick || df < pick.diff - 1e-9)) pick = { a: c.a, diff: df, label: c.label };
        }
        if (pick) {
          let lab = pick.label;
          // eksen + önceki duvara dik aynı anda: "90°" göster
          if (phi !== null && (lab === "Yatay" || lab === "Dikey")) {
            const rel = Math.abs((((pick.a - phi) % Math.PI) + Math.PI) % Math.PI);
            if (Math.abs(rel - Math.PI / 2) < 0.02) lab = "90° " + lab.toLowerCase();
          }
          const ux = Math.cos(pick.a);
          const uy = Math.sin(pick.a);
          const Lq = Math.max(d.snap, snapTo(L, d.snap));
          const p = { x: round3(from.x + ux * Lq), y: round3(from.y + uy * Lq) };
          const ext = 0.6;
          set("ang", lab, [{ a: from, b: { x: p.x + ux * ext, y: p.y + uy * ext } }]);
          return p;
        }
      }
    }
    // 4) duvara dik ayak noktası
    if (from) {
      for (const w of d.walls) {
        if (near(w.a, from) || near(w.b, from)) continue;
        const pr = segProject(from, w.a, w.b);
        if (pr.t <= 0.02 || pr.t >= 0.98 || pr.d < 0.05) continue;
        if (dist(pr.q, raw) < R) {
          set("perp", "Duvara dik", [{ a: from, b: pr.q }]);
          return { x: round3(pr.q.x), y: round3(pr.q.y) };
        }
      }
    }
    // 5) mevcut noktalarla hizalama + ızgara
    const p = sn(raw);
    const guides: { a: Pt; b: Pt }[] = [];
    for (const c of cands) {
      if (Math.abs(c.x - raw.x) < R * 0.6 && !guides.some((g) => g.a.x === c.x && g.a.y === c.y)) {
        p.x = c.x;
        guides.push({ a: c, b: { x: c.x, y: p.y } });
        break;
      }
    }
    for (const c of cands) {
      if (Math.abs(c.y - raw.y) < R * 0.6) {
        p.y = c.y;
        guides.push({ a: c, b: { x: p.x, y: c.y } });
        break;
      }
    }
    if (guides.length) set("align", "Hizalı", guides);
    else set("grid", "");
    return p;
  }

  /** Kırp: dokunulan duvar parçasını en yakın duvar kesişimine kadar sil */
  function trimAt(wp: Pt) {
    const d = dataRef.current;
    const wl = hitWall(wp, 12);
    if (!wl) { setNote("Kırpmak istediğin duvar parçasına dokun."); return; }
    const L = dist(wl.a, wl.b);
    if (L < 0.05) return;
    const ux = (wl.b.x - wl.a.x) / L, uy = (wl.b.y - wl.a.y) / L;
    const tc = segProject(wp, wl.a, wl.b).t * L;
    const ts: number[] = [];
    for (const o of d.walls) {
      if (o.id === wl.id) continue;
      const rx = o.b.x - o.a.x, ry = o.b.y - o.a.y;
      const den = ux * ry - uy * rx;
      if (Math.abs(den) < 1e-9) continue;
      const qx = o.a.x - wl.a.x, qy = o.a.y - wl.a.y;
      const t1 = (qx * ry - qy * rx) / den; // wl üzerinde (m)
      const t2 = (qx * uy - qy * ux) / den; // o üzerinde (0..1)
      const eps = 0.03 / (dist(o.a, o.b) || 1);
      if (t2 < -eps || t2 > 1 + eps) continue;
      if (t1 < 0.03 || t1 > L - 0.03) continue;
      ts.push(t1);
    }
    const lower = ts.filter((t) => t < tc - 0.02).sort((a, b) => b - a)[0];
    const upper = ts.filter((t) => t > tc + 0.02).sort((a, b) => a - b)[0];
    if (lower === undefined && upper === undefined) { setNote("Bu duvar başka bir duvarla kesişmiyor, kırpılacak yer yok."); return; }
    const P = (t: number): Pt => ({ x: round3(wl.a.x + ux * t), y: round3(wl.a.y + uy * t) });
    let walls = d.walls.filter((x) => x.id !== wl.id);
    let ops = d.openings.filter((o) => o.wall !== wl.id);
    const mine = d.openings.filter((o) => o.wall === wl.id);
    const keepA = lower !== undefined; // a tarafı kalır
    const keepB = upper !== undefined; // b tarafı kalır
    if (keepA) {
      walls.push({ ...wl, a: wl.a, b: P(lower!) });
      ops.push(...mine.filter((o) => o.pos + o.w / 2 <= lower! + 0.01));
    }
    if (keepB) {
      const nid = keepA ? uid() : wl.id;
      walls.push({ ...wl, id: nid, a: P(upper!), b: wl.b });
      ops.push(...mine.filter((o) => o.pos - o.w / 2 >= upper! - 0.01).map((o) => ({ ...o, wall: nid, pos: round3(o.pos - upper!) })));
    }
    apply({ ...d, walls, openings: ops });
    setSel(null);
  }
  function hitWall(p: Pt, tolPx = 8): Wall | null {
    const d = dataRef.current;
    let best: Wall | null = null;
    let bd = Infinity;
    for (const w of d.walls) {
      const pr = segProject(p, w.a, w.b);
      const lim = w.t / 2 + tolPx / viewRef.current.s;
      if (pr.d <= lim && pr.d < bd) {
        bd = pr.d;
        best = w;
      }
    }
    return best;
  }
  function openingCenter(o: Opening): Pt | null {
    const w = dataRef.current.walls.find((x) => x.id === o.wall);
    if (!w) return null;
    const g = wallGeom(w, undefined);
    return { x: w.a.x + g.u.x * o.pos, y: w.a.y + g.u.y * o.pos };
  }
  function hitOpening(p: Pt): Opening | null {
    for (const o of dataRef.current.openings) {
      const c = openingCenter(o);
      if (!c) continue;
      const w = dataRef.current.walls.find((x) => x.id === o.wall)!;
      if (dist(c, p) <= Math.max(o.w / 2, 10 / viewRef.current.s) && segProject(p, w.a, w.b).d <= w.t / 2 + 10 / viewRef.current.s)
        return o;
    }
    return null;
  }
  function placeOn(p: Pt, w: number): { wall: Wall; pos: number } | null {
    const wall = hitWall(p, 14);
    if (!wall) return null;
    const pr = segProject(p, wall.a, wall.b);
    const L = pr.L;
    if (L < 0.5) return null;
    const ww = Math.min(w, L - 0.1);
    let pos = pr.t * L;
    pos = Math.round(pos / 0.05) * 0.05;
    pos = Math.max(ww / 2 + 0.05, Math.min(L - ww / 2 - 0.05, pos));
    return { wall, pos: round3(pos) };
  }

  /** evin doğrultusunda (döndürülmüşse o açıyla) merkezi c olan w × d dikdörtgen; pad: duvar ekseni payı */
  function placeRect(c: Pt, w: number, d: number, pad: number): Pt[] {
    const th = frameAngle({ walls: mainWalls(dataRef.current) }), co = Math.cos(th), si = Math.sin(th);
    const W = (w + pad) / 2, D = (d + pad) / 2;
    return [[-W, -D], [W, -D], [W, D], [-W, D]].map(([x, y]) => ({ x: round3(c.x + x * co - y * si), y: round3(c.y + x * si + y * co) }));
  }
  /** Paint gibi dikdörtgen: a köşesinden b köşesine, evin açısıyla hizalı */
  function rectPts(a: Pt, b: Pt, th: number) {
    const co = Math.cos(th), si = Math.sin(th);
    const dx = b.x - a.x, dy = b.y - a.y;
    const lx = dx * co + dy * si, ly = -dx * si + dy * co; // yerel eksende köşegen
    const P = (x: number, y: number) => ({ x: round3(a.x + x * co - y * si), y: round3(a.y + x * si + y * co) });
    return { pts: [P(0, 0), P(lx, 0), P(lx, ly), P(0, ly)], w: Math.abs(lx), d: Math.abs(ly) };
  }
  /** Dikdörtgen/şekil çizerken: duvar uçlarına ve duvar çizgilerine yapış (hizala) */
  function rectSnap(raw: Pt, th: number): Pt {
    const d0 = dataRef.current;
    let q = sn(raw);
    const R = 11 / viewRef.current.s;
    let bp: Pt | null = null, bd = R;
    for (const w of d0.walls) for (const e of [w.a, w.b]) { const dd = dist(e, raw); if (dd < bd) { bd = dd; bp = e; } }
    if (bp) return { x: bp.x, y: bp.y };
    const ax = Math.abs(Math.sin(th * 2)) < 0.02; // ev ekseni dik mi
    if (ax) {
      let x = q.x, y = q.y, bx = R, by = R;
      for (const w of d0.walls) {
        for (const e of [w.a, w.b]) { if (Math.abs(raw.x - e.x) < bx) { bx = Math.abs(raw.x - e.x); x = e.x; } if (Math.abs(raw.y - e.y) < by) { by = Math.abs(raw.y - e.y); y = e.y; } }
        const hor = Math.abs(w.a.y - w.b.y) < 0.01, ver = Math.abs(w.a.x - w.b.x) < 0.01;
        if (hor && Math.abs(raw.y - w.a.y) < by && raw.x > Math.min(w.a.x, w.b.x) - R && raw.x < Math.max(w.a.x, w.b.x) + R) { by = Math.abs(raw.y - w.a.y); y = w.a.y; }
        if (ver && Math.abs(raw.x - w.a.x) < bx && raw.y > Math.min(w.a.y, w.b.y) - R && raw.y < Math.max(w.a.y, w.b.y) + R) { bx = Math.abs(raw.x - w.a.x); x = w.a.x; }
      }
      q = { x: round3(x), y: round3(y) };
    }
    return q;
  }
  /** Yeni çokgenin kenarlarından, zaten duvar olan kısımları çıkar (üst üste ikinci duvar çizilmesin) */
  function uncoveredSides(pts: Pt[]): { a: Pt; b: Pt }[] {
    const out: { a: Pt; b: Pt }[] = [];
    const walls = dataRef.current.walls;
    pts.forEach((p0, k) => {
      const q0 = pts[(k + 1) % pts.length];
      const L = dist(p0, q0);
      if (L < 0.05) return;
      const ux = (q0.x - p0.x) / L, uy = (q0.y - p0.y) / L;
      const cov: [number, number][] = [];
      for (const w of walls) {
        const dA = Math.abs((w.a.x - p0.x) * uy - (w.a.y - p0.y) * ux), dB = Math.abs((w.b.x - p0.x) * uy - (w.b.y - p0.y) * ux);
        if (dA > 0.04 || dB > 0.04) continue; // aynı doğrultuda değil
        const t1 = (w.a.x - p0.x) * ux + (w.a.y - p0.y) * uy, t2 = (w.b.x - p0.x) * ux + (w.b.y - p0.y) * uy;
        const lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(L, Math.max(t1, t2));
        if (hi - lo > 0.01) cov.push([lo, hi]);
      }
      cov.sort((a, b) => a[0] - b[0]);
      let cur = 0;
      const seg = (t0: number, t1: number) => { if (t1 - t0 > 0.05) out.push({ a: { x: round3(p0.x + ux * t0), y: round3(p0.y + uy * t0) }, b: { x: round3(p0.x + ux * t1), y: round3(p0.y + uy * t1) } }); };
      for (const [lo, hi] of cov) { if (lo > cur) seg(cur, lo); cur = Math.max(cur, hi); }
      if (cur < L) seg(cur, L);
    });
    return out;
  }
  /** Dikdörtgen aracıyla çizilen duvarlar (kesince ev dışında kalan parçaları silinir) */
  const rectNew = useRef(new Set<string>());
  function cutAll() {
    const cur = dataRef.current;
    const nw = rectNew.current;
    const old = new Set(cur.walls.filter((w) => !nw.has(w.id)).map((w) => w.id));
    const r = cutWalls(cur.walls, cur.openings, uid, nw.size && old.size ? old : undefined);
    const rooms = autoRooms(r.walls, cur.rooms, uid, ROOM_COLORS);
    if (!r.cuts && !r.removed) { setNote("Kesişen duvar bulunamadı."); return; }
    apply({ ...cur, walls: r.walls, openings: r.openings, rooms });
    rectNew.current = new Set();
    setNote(`✂️ ${r.cuts} yerden kesildi${r.removed ? `, ev dışında kalan ${r.removed} parça silindi` : ""}${rooms.length > cur.rooms.length ? `, ${rooms.length - cur.rooms.length} yeni oda bulundu` : ""}. Fazla parçaya tıklayıp “Sil” ile silebilirsin. Beğenmezsen Geri al.`);
  }
  /** Şekil çizerken: yataya/dikeye düzle, yakındaki duvar ucuna ya da duvar çizgisine yapış */
  function polySnap(raw: Pt): Pt {
    let q = sn(raw);
    const pts = polyRef.current, L = pts?.[pts.length - 1];
    if (L) {
      const ax = Math.abs(q.x - L.x), ay = Math.abs(q.y - L.y), k = 0.09;
      if (ay < ax * k) q = { x: q.x, y: L.y }; else if (ax < ay * k) q = { x: L.x, y: q.y };
    }
    const tol = 14 / viewRef.current.s;
    if (pts && pts.length >= 3 && dist(pts[0], q) < tol) return pts[0];
    let best: Pt | null = null, bd = tol;
    for (const w of dataRef.current.walls) for (const e of [w.a, w.b]) { const d0 = dist(e, raw); if (d0 < bd) { bd = d0; best = e; } }
    if (best) return { ...best };
    bd = 10 / viewRef.current.s;
    for (const w of dataRef.current.walls) {
      const pr = segProject(raw, w.a, w.b);
      if (pr.d < bd + w.t / 2 && pr.t > 0 && pr.t < 1) { bd = pr.d - w.t / 2; best = { x: round3(w.a.x + (w.b.x - w.a.x) * pr.t), y: round3(w.a.y + (w.b.y - w.a.y) * pr.t) }; }
    }
    if (best && L) { // düzlemeyi koru: aynı yatay/dikey hatta kal
      if (Math.abs(q.y - L.y) < 1e-6 && Math.abs(best.y - L.y) > 0.02) best = q;
      else if (Math.abs(q.x - L.x) < 1e-6 && Math.abs(best.x - L.x) > 0.02) best = q;
    }
    return best ?? q;
  }
  function finishPoly() {
    const pts = polyRef.current;
    setPoly(null);
    setHover(null);
    if (!pts || pts.length < 3) { if (pts?.length) setNote("En az 3 köşe gerekli."); return; }
    const cur = dataRef.current;
    const sides = uncoveredSides(pts);
    if (!sides.length) { setNote("Bu şeklin kenarları zaten duvar."); return; }
    const ids = sides.map(() => uid());
    ids.forEach((id) => rectNew.current.add(id));
    apply({ ...cur, walls: [...cur.walls, ...sides.map((sd, k) => ({ id: ids[k], a: sd.a, b: sd.b, t: fullRef.current.defT, color: WALL_COLOR }))] });
    setNote(`${pts.length} köşeli şekil eklendi. Bitince “✂️ Duvarları kes”: kesişen duvarlar bölünür, yeni odalar bulunur.`);
  }
  /** 2D görünümü eve yaklaştır ve evi düz (eksenine hizalı) göster */
  function fitHouse() {
    const el = wrap.current, mw = mainWalls(dataRef.current);
    if (!el || mw.length < 2) return;
    const th = frameAngle({ walls: mw }), co = Math.cos(-th), si = Math.sin(-th);
    const loc = mw.flatMap((w) => [w.a, w.b]).map((p) => ({ x: p.x * co - p.y * si, y: p.x * si + p.y * co }));
    const b = bounds(loc);
    const W = el.clientWidth, H = el.clientHeight;
    const s = Math.min((W - 160) / Math.max(1, b.maxX - b.minX), (H - 160) / Math.max(1, b.maxY - b.minY));
    const cl = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    const cw = { x: cl.x * Math.cos(th) - cl.y * Math.sin(th), y: cl.x * Math.sin(th) + cl.y * Math.cos(th) };
    setView({ s, ox: W / 2 - cw.x * s, oy: H / 2 - cw.y * s, r: -th });
  }

  const roomDims = useMemo(() => {
    const m = new Map<string, string | null>();
    if (!simple) return m;
    const f2 = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
    for (const r of data.rooms) {
      try { const b = roomBox(data, r.id); m.set(r.id, b && b.rect ? `${f2(b.x1 - b.x0)} × ${f2(b.y1 - b.y0)}` : null); } catch { m.set(r.id, null); }
    }
    return m;
  }, [data, simple]);
  // ---------- çizim (components/editor/drawPlan.ts) ----------
  const draw = useCallback(() => {
    if (!cv.current || !wrap.current) return;
    const pl = place2Ref.current, hv = hoverRef.current;
    const gh = ghost2 ?? (pl && hv ? { pts: placeRect(hv, pl.w, pl.d, 0), label: `${pl.name ?? "Oda"} ${String(pl.w).replace(".", ",")}×${String(pl.d).replace(".", ",")}`, ok: true } : null);
    drawPlan(cv.current, wrap.current, { data, full, fi, view, sel, hover: hv, chain, snapInfo: snapRef.current, tool, pick, envPick, regions, roomCanvases, joins, placeOn, ghost: gh, line: poly ? (hv ? [...poly, hv] : poly) : null, plain: simple, roomDim: (id) => roomDims.get(id) ?? null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, full, fi, view, sel, chain, tool, pick, envPick, regions, roomCanvases, joins, ghost2, place2, poly, simple, roomDims]);
  drawRef.current = draw;

  useEffect(() => {
    draw();
  }, [draw]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(el);
    return () => ro.disconnect();
  }, [draw]);

  // ---------- fare / dokunma ----------
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  type Drag =
    | null
    | { kind: "pan"; sx: number; sy: number; ox: number; oy: number; moved: boolean; click?: () => void }
    | { kind: "pv"; i: number; before: FullData }
    | { kind: "wend"; id: string; which: "a" | "b"; from: Pt; before: FullData }
    | { kind: "wmove"; id: string; start: Pt; a0: Pt; b0: Pt; before: FullData; moved: boolean }
    | { kind: "op"; id: string; before: FullData; moved: boolean }
    | { kind: "emove"; id: string; start: Pt; x0: number; y0: number; before: FullData; moved: boolean }
    | { kind: "imove"; id: string; start: Pt; x0: number; y0: number; before: FullData; moved: boolean }
    | { kind: "bmove"; id: string; start: Pt; pos0: number; before: FullData; moved: boolean }
    | { kind: "smove"; id: string; start: Pt; x0: number; y0: number; before: FullData; moved: boolean }
    | { kind: "marq"; sx: number; sy: number; moved: boolean; click?: () => void }
    | { kind: "cmove"; i: number; src: "plot" | "wall"; from: Pt; before: FullData; moved: boolean; sx: number; sy: number }
    | { kind: "pinch"; d: number; s: number; cx: number; cy: number }
    | { kind: "rot"; sx: number; r0: number }
    | { kind: "rdraw"; s: Pt; th: number; moved: boolean }
    | { kind: "rmove"; id: string; start: Pt; base: PlanData; free: boolean; th: number; before: FullData; moved: boolean; to?: string | null };
  const drag = useRef<Drag>(null);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const coarse = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

  function hitPlotVertex(sx: number, sy: number) {
    const pts = dataRef.current.plot.points;
    const R = coarse() ? 22 : 13;
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = toScreen(pts[i]);
      if (Math.hypot(p.x - sx, p.y - sy) <= R) return i;
    }
    return -1;
  }
  function hitPlotMid(sx: number, sy: number) {
    const pts = dataRef.current.plot.points;
    for (let i = 0; i < pts.length; i++) {
      const a = toScreen(pts[i]);
      const b = toScreen(pts[(i + 1) % pts.length]);
      if (Math.hypot(b.x - a.x, b.y - a.y) < 40) continue;
      if (Math.hypot((a.x + b.x) / 2 - sx, (a.y + b.y) / 2 + 16 - sy) <= 14) return i;
    }
    return -1;
  }

  function moveEndpoints(d: PlanData, from: Pt, to: Pt, skip?: { id: string; which: "a" | "b" }): Wall[] {
    return d.walls.map((w) => {
      const nw = { ...w };
      if (near(w.a, from) && !(skip && skip.id === w.id && skip.which !== "a" && false)) nw.a = { ...to };
      if (near(w.b, from)) nw.b = { ...to };
      return nw;
    });
  }

  function onDown(e: React.PointerEvent) {
    if (multiRef.current) setMulti(null);
    (e.target as Element).setPointerCapture(e.pointerId);
    const p = local(e);
    ptrs.current.set(e.pointerId, p);
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      drag.current = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), s: viewRef.current.s, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    const d = dataRef.current;
    const w = toWorld(p.x, p.y);
    const t = toolRef.current;
    // pusulaya dokun: görünümü kuzeye (yukarı) çevir
    if ((viewRef.current.r ?? 0) !== 0 && wrap.current && Math.hypot(p.x - (wrap.current.clientWidth - 36), p.y - (wrap.current.clientHeight - 40)) < 28) {
      setView({ ...viewRef.current, r: 0 });
      return;
    }
    const pan = (click?: () => void): Drag => ({ kind: "pan", sx: p.x, sy: p.y, ox: viewRef.current.ox, oy: viewRef.current.oy, moved: false, click });
    if (e.button === 1) { e.preventDefault(); drag.current = e.ctrlKey ? pan() : { kind: "rot", sx: p.x, r0: viewRef.current.r ?? 0 }; return; } // orta tuş: 2D görünümü döndür, Ctrl + orta tuş: haritada gez (kaydır)
    if (cornerEdit) setCornerEdit(null); // orta tuş: sadece gezin, kenar/köşe tutma
    const pl = place2Ref.current;
    if (pl && e.button === 0) {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const t2 = fullRef.current.defT, g = cur.snap > 0 ? cur.snap : 0.05;
        const c = { x: Math.round(w.x / g) * g, y: Math.round(w.y / g) * g };
        const r = placeRect(c, pl.w, pl.d, t2);
        const rid = uid();
        const nm = pl.name ?? "Oda " + (cur.rooms.length + 1);
        apply({ ...cur, walls: [...cur.walls, ...r.map((a, k) => ({ id: uid(), a, b: r[(k + 1) % 4], t: t2, color: WALL_COLOR }))], rooms: [...cur.rooms, { id: rid, name: nm, seed: { x: round3(c.x), y: round3(c.y) }, color: ROOM_COLORS[cur.rooms.length % ROOM_COLORS.length] }] });
        setPlace2(null);
        setHover(null);
        setTool("select");
        setSel({ k: "room", id: rid });
        setNote(`${nm} eklendi. Sağ panelden ölçü ve yer; odayı tutup sürükleyerek de taşıyabilirsin.`);
      });
      return;
    }

    if (t === "plot") {
      if (d.plot.closed) {
        const vi = hitPlotVertex(p.x, p.y);
        if (vi >= 0) {
          setSel({ k: "pv", i: vi });
          drag.current = { kind: "pv", i: vi, before: cloneFull() };
          return;
        }
        const mi = hitPlotMid(p.x, p.y);
        if (mi >= 0) {
          const a = d.plot.points[mi];
          const b = d.plot.points[(mi + 1) % d.plot.points.length];
          const before = cloneFull();
          const pts = d.plot.points.map((q) => ({ ...q }));
          pts.splice(mi + 1, 0, sn({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
          setData({ ...d, plot: { ...d.plot, points: pts } });
          setSel({ k: "pv", i: mi + 1 });
          drag.current = { kind: "pv", i: mi + 1, before };
          return;
        }
        drag.current = pan(() => setSel(null));
        return;
      }
      drag.current = pan(() => {
        const cur = dataRef.current;
        const ww = sn(toWorld(p.x, p.y));
        if (cur.plot.points.length >= 3) {
          const f = toScreen(cur.plot.points[0]);
          if (Math.hypot(f.x - p.x, f.y - p.y) <= 14) {
            apply({ ...cur, plot: { ...cur.plot, closed: true } });
            setHover(null);
            setTool("select");
            return;
          }
        }
        const last = cur.plot.points[cur.plot.points.length - 1];
        if (last && dist(last, ww) < 1e-6) return;
        apply({ ...cur, plot: { ...cur.plot, points: [...cur.plot.points.map((q) => ({ ...q })), ww] } });
      });
      return;
    }

    if (t === "trim") {
      drag.current = pan(() => trimAt(toWorld(p.x, p.y)));
      return;
    }

    if (t === "poly" && e.button === 0) {
      drag.current = pan(() => {
        const q = polySnap(toWorld(p.x, p.y));
        const cur = polyRef.current ?? [];
        const now = performance.now(), lt = polyTap.current;
        polyTap.current = { t: now, x: p.x, y: p.y };
        if (cur.length >= 3) {
          const f = toScreen(cur[0]);
          if (Math.hypot(f.x - p.x, f.y - p.y) <= 16) { finishPoly(); return; }
          if (lt && now - lt.t < 400 && Math.hypot(lt.x - p.x, lt.y - p.y) < 8) { finishPoly(); return; }
        }
        const last = cur[cur.length - 1];
        if (last && dist(last, q) < 0.05) return;
        setPoly([...cur, q]);
        if (!cur.length) setNote("Köşelere sırayla tıkla. Kapatmak için ilk noktaya (kırmızı) tıkla ya da çift tıkla.");
      });
      return;
    }

    if (t === "rect" && e.button === 0) {
      drag.current = { kind: "rdraw", s: rectSnap(w, frameAngle({ walls: mainWalls(d) })), th: frameAngle({ walls: mainWalls(d) }), moved: false };
      return;
    }

    if (t === "wall") {
      drag.current = pan(() => addWallTo(snapWall(toWorld(p.x, p.y), chainRef.current)));
      return;
    }

    if (t === "door" || t === "window") {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const df = defaults(t);
        const pl = placeOn(toWorld(p.x, p.y), df.w);
        if (!pl) {
          setNote("Bir duvarın üstüne dokun.");
          return;
        }
        const L = dist(pl.wall.a, pl.wall.b);
        const o: Opening = {
          id: uid(),
          wall: pl.wall.id,
          pos: pl.pos,
          w: Math.min(df.w, round3(L - 0.1)),
          h: df.h,
          sill: df.sill,
          kind: t,
          shape: df.shape,
          flip: false,
          hinge: false,
        };
        apply({ ...cur, openings: [...cur.openings, o] });
        setSel({ k: "op", id: o.id });
        setTool("select");
        setHover(null);
      });
      return;
    }

    if (t === "env") {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const pk = envPickRef.current;
        const wp = toWorld(p.x, p.y);
        if (!pk) {
          const hit = [...cur.env.objs].reverse().find((o) => {
            const lp = itemLocal(o, wp);
            return Math.abs(lp.x) <= Math.max(o.w, 0.3) / 2 && Math.abs(lp.y) <= Math.max(o.d, 0.3) / 2;
          });
          if (hit) {
            setSel({ k: "env", id: hit.id });
            setTool("select");
          } else setNote("Önce listeden bir nesne seç.");
          return;
        }
        const pos = sn(wp);
        const o = newEnv(pk, pos.x, pos.y, uid());
        apply({ ...cur, env: { ...cur.env, objs: [...cur.env.objs, o] } });
        setSel({ k: "env", id: o.id });
      });
      return;
    }

    if (t === "furn") {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const pk = pickRef.current;
        const wp = toWorld(p.x, p.y);
        if (!pk) {
          const hit = [...cur.items].reverse().find((it) => {
            const lp = itemLocal(it, wp);
            return Math.abs(lp.x) <= it.w / 2 && Math.abs(lp.y) <= it.d / 2;
          });
          if (hit) {
            setSel({ k: "item", id: hit.id });
            setTool("select");
          } else setNote("Önce listeden bir eşya seç.");
          return;
        }
        const pos = sn(wp);
        const it: Item = { id: uid(), key: pk.key, name: pk.name, shape: pk.shape, x: pos.x, y: pos.y, rot: 0, w: pk.w, d: pk.d, h: pk.h, elev: pk.elev ?? 0, color: pk.color };
        apply({ ...cur, items: [...cur.items, it] });
        setSel({ k: "item", id: it.id });
      });
      return;
    }

    if (t === "balcony") {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const pos = toWorld(p.x, p.y);
        const wl = hitWall(pos, 24);
        if (!wl) return;
        const pr = segProject(pos, wl.a, wl.b);
        const L = pr.L;
        const df = defaultBalcony();
        const bw = Math.min(df.w, Math.max(0.6, L - 0.2));
        const cross = (wl.b.x - wl.a.x) * (pos.y - wl.a.y) - (wl.b.y - wl.a.y) * (pos.x - wl.a.x);
        const b: Balcony = { id: uid(), wall: wl.id, pos: round3(Math.max(bw / 2, Math.min(L - bw / 2, pr.t * L))), side: cross >= 0 ? 1 : -1, ...df, w: bw };
        apply({ ...cur, balconies: [...(cur.balconies ?? []), b] });
        setSel({ k: "balcony", id: b.id });
        setTool("select");
        setHover(null);
      });
      return;
    }

    if (t === "build") {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const pos = sn(toWorld(p.x, p.y));
        const list = cur.cols ?? [];
        const ex = list.find((c) => Math.hypot(c.x - pos.x, c.y - pos.y) < 0.3);
        if (ex) apply({ ...cur, cols: list.filter((c) => c.id !== ex.id) });
        else apply({ ...cur, cols: [...list, { id: uid(), x: pos.x, y: pos.y }] });
      });
      return;
    }

    if (t === "xstair") {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const pos = toWorld(p.x, p.y);
        const wl = hitWall(pos, 28);
        if (!wl) { setNote("Dış merdiven için evin bir duvarına dokun."); return; }
        const fullNow = fullRef.current;
        const rise = stairRise(fullNow, fiRef.current, { ext: true } as Stair);
        const { stair, pos: pw } = placeExtStair(cur.walls, wl, pos, 1.0, rise);
        const st: Stair = { id: uid(), ...stair };
        // o duvarda bu noktada kapı yoksa kapı ekle
        const has = cur.openings.some((o) => o.wall === wl.id && o.kind === "door" && Math.abs(o.pos - pw) < 0.8);
        const ops = has ? cur.openings : [...cur.openings, { id: uid(), wall: wl.id, pos: round3(pw), w: 1, h: 2.1, sill: 0, kind: "door" as const, shape: "rect" as const, flip: false, hinge: false }];
        apply({ ...cur, stairs: [...cur.stairs, st], openings: ops });
        setSel({ k: "stair", id: st.id });
        setTool("select");
        setHover(null);
      });
      return;
    }

    if (t === "stair") {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const pos = sn(toWorld(p.x, p.y));
        const st: Stair = { id: uid(), kind: "straight", x: pos.x, y: pos.y, rot: 0, w: 1, mirror: false };
        apply({ ...cur, stairs: [...cur.stairs, st] });
        setSel({ k: "stair", id: st.id });
        setTool("select");
        setHover(null);
      });
      return;
    }

    if (t === "room") {
      drag.current = pan(() => {
        const cur = dataRef.current;
        const seed = toWorld(p.x, p.y);
        for (const r of cur.rooms) {
          const reg = regionAt(rasterize(cur.walls), r.seed);
          if (reg && !reg.open && inRegion(reg, seed)) {
            setSel({ k: "room", id: r.id });
            setTool("select");
            return;
          }
        }
        const reg = regionAt(rasterize(cur.walls), seed);
        if (!reg) {
          setNote(cur.walls.length ? "Duvarın üstüne değil, odanın içine dokun." : "Önce duvarları çiz.");
          return;
        }
        if (reg.open) {
          setNote("Burası kapalı bir alan değil. Duvarların köşeleri birleşmeli.");
          return;
        }
        const room: Room = { id: uid(), name: "Oda " + (cur.rooms.length + 1), seed: { x: round3(seed.x), y: round3(seed.y) }, color: ROOM_COLORS[cur.rooms.length % ROOM_COLORS.length] };
        apply({ ...cur, rooms: [...cur.rooms, room] });
        setSel({ k: "room", id: room.id });
        setTool("select");
      });
      return;
    }

    // ---- select ----
    if (boxRef.current && e.button === 0) {
      setSel(null);
      drag.current = { kind: "marq", sx: p.x, sy: p.y, moved: false, click: () => { setCorners([]); setCornerSel(-1); } };
      return;
    }
    const s = selRef.current;
    if (s?.k === "wall") {
      const wl = d.walls.find((x) => x.id === s.id);
      if (wl) {
        const R = coarse() ? 24 : 14;
        for (const which of ["a", "b"] as const) {
          const q = toScreen(wl[which]);
          if (Math.hypot(q.x - p.x, q.y - p.y) <= R) {
            drag.current = { kind: "wend", id: wl.id, which, from: { ...wl[which] }, before: cloneFull() };
            return;
          }
        }
      }
    }
    if (simpleRef.current) {
      const rs0 = rasterize(d.walls);
      const hr = d.rooms.find((r) => { const reg = regionAt(rs0, r.seed); return !!reg && !reg.open && inRegion(reg, w); });
      if (hr) {
        setSel({ k: "room", id: hr.id });
        setCorners([]); setCornerSel(-1);
        const hb0 = roomBox(d, hr.id);
        drag.current = hb0?.rect ? { kind: "rmove", id: hr.id, start: w, base: d, free: standalone(d, hr.id), th: hb0.th ?? 0, before: cloneFull(), moved: false } : pan();
        return;
      }
    }
    for (let i = d.items.length - 1; i >= 0; i--) {
      const it = d.items[i];
      const lp = itemLocal(it, w);
      if (Math.abs(lp.x) <= it.w / 2 && Math.abs(lp.y) <= it.d / 2) {
        setSel({ k: "item", id: it.id });
        drag.current = { kind: "imove", id: it.id, start: w, x0: it.x, y0: it.y, before: cloneFull(), moved: false };
        return;
      }
    }
    for (const b of d.balconies ?? []) {
      const bw = d.walls.find((q) => q.id === b.wall);
      if (bw && inBalcony(bw, b, w)) {
        setSel({ k: "balcony", id: b.id });
        drag.current = { kind: "bmove", id: b.id, start: w, pos0: b.pos, before: cloneFull(), moved: false };
        return;
      }
    }
    for (const st of d.stairs) {
      const lp = stairLocal(st, w);
      const bx = stairBox(st, stairRise(fullRef.current, fiRef.current, st));
      if (Math.abs(lp.x) <= bx.W / 2 && Math.abs(lp.y) <= bx.D / 2) {
        setSel({ k: "stair", id: st.id });
        drag.current = { kind: "smove", id: st.id, start: w, x0: st.x, y0: st.y, before: cloneFull(), moved: false };
        return;
      }
    }
    const op = hitOpening(w);
    if (op) {
      setSel({ k: "op", id: op.id });
      drag.current = { kind: "op", id: op.id, before: cloneFull(), moved: false };
      return;
    }
    const wl = hitWall(w);
    if (wl) {
      setSel({ k: "wall", id: wl.id });
      drag.current = { kind: "wmove", id: wl.id, start: w, a0: { ...wl.a }, b0: { ...wl.b }, before: cloneFull(), moved: false };
      return;
    }
    const rs = rasterize(d.walls);
    let hitRoom: Room | null = null;
    for (const r of d.rooms) {
      const reg = regionAt(rs, r.seed);
      if (reg && !reg.open && inRegion(reg, w)) {
        hitRoom = r;
        break;
      }
    }
    if (!hitRoom) {
      for (let i = d.env.objs.length - 1; i >= 0; i--) {
        const o = d.env.objs[i];
        const lp = itemLocal(o, w);
        if (Math.abs(lp.x) <= Math.max(o.w, 0.3) / 2 && Math.abs(lp.y) <= Math.max(o.d, 0.3) / 2) {
          setSel({ k: "env", id: o.id });
          drag.current = { kind: "emove", id: o.id, start: w, x0: o.x, y0: o.y, before: cloneFull(), moved: false };
          return;
        }
      }
    }
    // arsa kenarına çift tıkla: açı / ölçü kutusu
    const hb = hitRoom && selRef.current?.k === "room" && selRef.current.id === hitRoom.id ? roomBox(d, hitRoom.id) : null;
    if (hitRoom && hb?.rect) {
      drag.current = { kind: "rmove", id: hitRoom.id, start: w, base: d, free: standalone(d, hitRoom.id), th: hb.th ?? 0, before: cloneFull(), moved: false };
      return;
    }
    const pe = hitPlotEdge(w);
    const emptyClick = () => { setCorners([]); setCornerSel(-1); setSel(hitRoom ? { k: "room", id: hitRoom.id } : null); };
    const edgeClick = () => {
      const now = performance.now();
      const lt = lastTap.current;
      if (lt && lt.id === "pe" + pe && now - lt.t < 450) {
        lastTap.current = null;
        const a = d.plot.points[pe], b = d.plot.points[(pe + 1) % d.plot.points.length];
        openEdgeAt("plot", a, b, w);
      } else { lastTap.current = { id: "pe" + pe, t: now }; emptyClick(); }
    };
    const clk = pe >= 0 ? edgeClick : emptyClick;
    if (e.pointerType === "mouse" && e.button === 0 && !e.shiftKey) drag.current = { kind: "marq", sx: p.x, sy: p.y, moved: false, click: clk };
    else drag.current = pan(clk);
  }

  function onMove(e: React.PointerEvent) {
    const p = local(e);
    if (ptrs.current.has(e.pointerId)) ptrs.current.set(e.pointerId, p);
    const d = drag.current;
    const t = toolRef.current;
    const wpt = toWorld(p.x, p.y);
    const updateHover = () => {
      if (place2Ref.current) { setHover(sn(wpt)); return; }
      if (t !== "wall") snapRef.current = null;
      if (t === "wall") setHover(snapWall(wpt, chainRef.current));
      else if (t === "plot" && !dataRef.current.plot.closed) setHover(sn(wpt));
      else if (t === "poly") setHover(polySnap(wpt));
      else if (t === "door" || t === "window" || t === "xstair") setHover(wpt);
      else if (t === "stair" || t === "furn" || t === "env" || t === "build") setHover(sn(wpt));
    };
    if (!d) {
      updateHover();
      return;
    }
    if (d.kind === "pinch" && ptrs.current.size >= 2) {
      const [a, b] = [...ptrs.current.values()];
      const nd = Math.hypot(a.x - b.x, a.y - b.y);
      const ns = Math.min(2000, Math.max(2, d.s * (nd / d.d)));
      const wp = toWorld(d.cx, d.cy);
      const ncx = (a.x + b.x) / 2;
      const ncy = (a.y + b.y) / 2;
      setView(anchorView(wp, { x: ncx, y: ncy }, ns));
      d.cx = ncx;
      d.cy = ncy;
      d.d = nd;
      d.s = ns;
    } else if (d.kind === "rot") {
      setView({ ...viewRef.current, r: d.r0 + (p.x - d.sx) * 0.008 });
    } else if (d.kind === "pan") {
      const dx = p.x - d.sx;
      const dy = p.y - d.sy;
      if (Math.hypot(dx, dy) > 6) d.moved = true;
      if (d.moved) {
        const r = viewRef.current.r ?? 0, c = Math.cos(r), sn = Math.sin(r);
        setView({ ...viewRef.current, ox: d.ox + dx * c + dy * sn, oy: d.oy - dx * sn + dy * c });
      }
      else updateHover();
    } else if (d.kind === "marq") {
      if (Math.hypot(p.x - d.sx, p.y - d.sy) > 6) d.moved = true;
      if (d.moved) setMarq({ x0: d.sx, y0: d.sy, x1: p.x, y1: p.y });
    } else if (d.kind === "cmove") {
      if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) < 5) return;
      d.moved = true;
      const cur = dataRef.current;
      // yakındaki başka köşelere yapış, yoksa ızgaraya
      const R = 12 / viewRef.current.s;
      let to = sn(wpt);
      let bd = R;
      [...cur.plot.points, ...cur.walls.flatMap((w) => [w.a, w.b])].forEach((c) => { if (near(c, d.from, 1e-6)) return; const dd = dist(c, wpt); if (dd < bd) { bd = dd; to = { x: c.x, y: c.y }; } });
      if (near(to, d.from, 1e-6)) return;
      const from = d.from;
      setData({ ...cur, walls: moveEndpoints(cur, from, to), plot: { ...cur.plot, points: cur.plot.points.map((q) => (near(q, from, 1e-6) ? { ...to } : q)) } });
      d.from = to;
      setCorners((cs) => cs.map((c, k) => (k === d.i ? { ...c, pt: { ...to } } : c)));
    } else if (d.kind === "pv") {
      const cur = dataRef.current;
      const pts = cur.plot.points.map((q) => ({ ...q }));
      pts[d.i] = sn(wpt);
      setData({ ...cur, plot: { ...cur.plot, points: pts } });
    } else if (d.kind === "wend") {
      const cur = dataRef.current;
      const target = snapWall(wpt, null);
      const w0 = cur.walls.find((x) => x.id === d.id);
      if (!w0) return;
      const other = d.which === "a" ? w0.b : w0.a;
      let tt = target;
      if (!near(tt, target)) tt = target;
      const dx = Math.abs(tt.x - other.x);
      const dy = Math.abs(tt.y - other.y);
      if (dy < dx * 0.07 && !cur.walls.some((q) => near(q.a, tt) || near(q.b, tt))) tt = { x: tt.x, y: other.y };
      else if (dx < dy * 0.07 && !cur.walls.some((q) => near(q.a, tt) || near(q.b, tt))) tt = { x: other.x, y: tt.y };
      const from = { ...w0[d.which] };
      if (near(from, tt, 1e-6)) return;
      setData({ ...cur, walls: moveEndpoints(cur, from, tt) });
    } else if (d.kind === "wmove") {
      const cur = dataRef.current;
      const dx = wpt.x - d.start.x;
      const dy = wpt.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * viewRef.current.s < 6) return;
      d.moved = true;
      const na = sn({ x: d.a0.x + dx, y: d.a0.y + dy });
      const ddx = na.x - d.a0.x;
      const ddy = na.y - d.a0.y;
      // bağlı uçlarla birlikte taşı
      const base = flatten(d.before, fiRef.current).walls;
      const nb = { x: round3(d.b0.x + ddx), y: round3(d.b0.y + ddy) };
      const walls2 = base.map((w) => {
        const nw = { ...w };
        if (w.id === d.id) {
          nw.a = na;
          nw.b = nb;
          return nw;
        }
        if (near(w.a, d.a0) || near(w.a, d.b0)) nw.a = near(w.a, d.a0) ? na : nb;
        if (near(w.b, d.a0) || near(w.b, d.b0)) nw.b = near(w.b, d.a0) ? na : nb;
        return nw;
      });
      setData({ ...cur, walls: walls2 });
    } else if (d.kind === "rdraw") {
      const q = rectPts(d.s, rectSnap(wpt, d.th), d.th);
      if (!d.moved && Math.hypot(wpt.x - d.s.x, wpt.y - d.s.y) * viewRef.current.s < 6) return;
      d.moved = true;
      setGhost2({ pts: q.pts, label: `${fmt(q.w)} × ${fmt(q.d)} m`, ok: q.w >= 0.5 && q.d >= 0.5 });
    } else if (d.kind === "rmove") {
      const dx = wpt.x - d.start.x, dy = wpt.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * viewRef.current.s < 6) return;
      d.moved = true;
      const g = dataRef.current.snap > 0 ? dataRef.current.snap : 0.05;
      const lv = vecToLocal(d.th, dx, dy);
      const sx = Math.round(lv.x / g) * g, sy = Math.round(lv.y / g) * g;
      if (d.free) setData(moveRoom(d.base, d.id, sx, sy));
      else {
        const b = roomBox(d.base, d.id);
        let to: string | null = null;
        for (const r of d.base.rooms) {
          if (r.id === d.id) continue;
          const o = roomBox(d.base, r.id);
          if (o && inBox(o, wpt)) { to = r.id; break; }
        }
        d.to = to;
        if (b) setGhost2({ pts: boxCorners(b, lv.x, lv.y), label: to ? `↔ ${d.base.rooms.find((r) => r.id === to)?.name ?? ""} ile yer değiştir` : (d.base.rooms.find((r) => r.id === d.id)?.name ?? "") + ": başka odanın üstüne bırak", ok: !!to });
      }
    } else if (d.kind === "emove") {
      const cur = dataRef.current;
      const dx = wpt.x - d.start.x;
      const dy = wpt.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * viewRef.current.s < 6) return;
      d.moved = true;
      const np = sn({ x: d.x0 + dx, y: d.y0 + dy });
      setData({ ...cur, env: { ...cur.env, objs: cur.env.objs.map((q) => (q.id === d.id ? { ...q, x: np.x, y: np.y } : q)) } });
    } else if (d.kind === "imove") {
      const cur = dataRef.current;
      const dx = wpt.x - d.start.x;
      const dy = wpt.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * viewRef.current.s < 6) return;
      d.moved = true;
      const np = sn({ x: d.x0 + dx, y: d.y0 + dy });
      setData({ ...cur, items: cur.items.map((q) => (q.id === d.id ? { ...q, x: np.x, y: np.y } : q)) });
    } else if (d.kind === "bmove") {
      const cur = dataRef.current;
      const b = (cur.balconies ?? []).find((q) => q.id === d.id);
      const bw = b && cur.walls.find((q) => q.id === b.wall);
      if (!b || !bw) return;
      const L = Math.hypot(bw.b.x - bw.a.x, bw.b.y - bw.a.y) || 1;
      const ux = (bw.b.x - bw.a.x) / L, uy = (bw.b.y - bw.a.y) / L;
      const along = (wpt.x - d.start.x) * ux + (wpt.y - d.start.y) * uy;
      if (!d.moved && Math.abs(along) * viewRef.current.s < 6) return;
      d.moved = true;
      const np = round3(Math.max(b.w / 2, Math.min(L - b.w / 2, Math.round((d.pos0 + along) * 20) / 20)));
      setData({ ...cur, balconies: (cur.balconies ?? []).map((q) => (q.id === d.id ? { ...q, pos: np } : q)) });
    } else if (d.kind === "smove") {
      const cur = dataRef.current;
      const dx = wpt.x - d.start.x;
      const dy = wpt.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * viewRef.current.s < 6) return;
      d.moved = true;
      const np = sn({ x: d.x0 + dx, y: d.y0 + dy });
      setData({ ...cur, stairs: cur.stairs.map((q) => (q.id === d.id ? { ...q, x: np.x, y: np.y } : q)) });
    } else if (d.kind === "op") {
      const cur = dataRef.current;
      const o = cur.openings.find((x) => x.id === d.id);
      if (!o) return;
      const pl = placeOn(wpt, o.w);
      if (!pl) return;
      d.moved = true;
      setData({ ...cur, openings: cur.openings.map((x) => (x.id === d.id ? { ...x, wall: pl.wall.id, pos: pl.pos } : x)) });
    }
  }

  // ---------- çift / üç tıkla tam ekran ----------
  function hitPlotEdge(w: Pt): number {
    const d = dataRef.current;
    const pts0 = d.plot.points;
    if (pts0.length < 2) return -1;
    const tol = 9 / viewRef.current.s;
    for (let i = 0; i < pts0.length; i++) {
      if (i === pts0.length - 1 && !d.plot.closed) break;
      const sp = segProject(w, pts0[i], pts0[(i + 1) % pts0.length]);
      if (sp.d <= tol) return i;
    }
    return -1;
  }
  function fsZone(t: EventTarget | null, ev?: { clientX: number; clientY: number }): "plan" | "live" | "main3d" | null {
    const el = t as HTMLElement | null;
    if (!el || !el.closest) return null;
    if (el.closest("button,input,select,textarea,aside,.pad,.lenbox,.floatbtn,.h3handle,.v3bar,.fsback,.cmark,.cbox,.cedit")) return null;
    if (el.closest(".live3")) return "live";
    if (el.closest(".cv")) {
      if (ev && cv.current) {
        // duvar / arsa kenarı / köşe işareti üstünde çift tık = açı-ölçü kutusu, tam ekran değil
        const q = local(ev);
        const wpt = toWorld(q.x, q.y);
        if (hitWall(wpt, 10) || hitPlotEdge(wpt) >= 0) return null;
      }
      return "plan";
    }
    if (el.closest(".v3")) return "main3d";
    return null;
  }
  function stageDownCap(e: React.PointerEvent) {
    if (!e.isPrimary) return;
    const z = fsZone(e.target, e);
    const m = mt.current;
    const now = e.nativeEvent.timeStamp; // olayın gerçek zamanı (ağır 3B çizim yavaşlatsa da doğru)
    if (!z) {
      m.n = 0;
      return;
    }
    const near = Math.hypot(e.clientX - m.x, e.clientY - m.y) < 30;
    const lt = lastTap.current;
    if (m.n >= 1 && m.zone === z && m.ok && near && now - m.up < 450 && !(lt && now - lt.t < 450)) {
      if (m.n === 1) {
        // ikinci tık: tam ekranı aç/kapat; ilk tıkın çizime etkisini geri al
        if (z === "plan" && m.snap && (past.current.length !== m.snap.pl || chainRef.current !== m.snap.chain)) {
          past.current.length = Math.min(past.current.length, m.snap.pl);
          setFull(m.snap.full);
          setChain(m.snap.chain);
          setSel(null);
        }
        setFs(fsRef.current ? null : z);
      }
      m.n += 1; // 3. tık da yutulur, nokta eklemez
      m.up = now;
      if (z === "plan") e.stopPropagation();
      return;
    }
    m.zone = z;
    m.n = 1;
    m.ok = true;
    m.x = e.clientX;
    m.y = e.clientY;
    m.up = now;
    m.snap = { full: cloneF(fullRef.current), pl: past.current.length, chain: chainRef.current };
  }
  function stageMoveCap(e: React.PointerEvent) {
    const m = mt.current;
    if (m.ok && m.n === 1 && Math.hypot(e.clientX - m.x, e.clientY - m.y) > 12) m.ok = false;
  }
  function stageUpCap(e: React.PointerEvent) {
    mt.current.up = e.nativeEvent.timeStamp;
  }

  function onUp(e: React.PointerEvent) {
    const d = drag.current;
    ptrs.current.delete(e.pointerId);
    drag.current = null;
    if (!d || d.kind === "pinch") return;
    if (d.kind === "rot") {
      // dik açılara (0/90/180/270°) yakınsa yapış
      const r = viewRef.current.r ?? 0, q = Math.PI / 2, k = Math.round(r / q);
      if (Math.abs(r - k * q) < 0.06) setView({ ...viewRef.current, r: k % 4 === 0 ? 0 : k * q });
      return;
    }
    if (d.kind === "pan") {
      if (!d.moved) d.click?.();
      return;
    }
    if (d.kind === "cmove") {
      if (!d.moved) {
        const now = performance.now(), lt = lastTap.current;
        if (lt && lt.id === "cm" + d.i && now - lt.t < 450) { lastTap.current = null; openCorner(d.i); }
        else lastTap.current = { id: "cm" + d.i, t: now };
        return;
      }
      if (JSON.stringify(fullRef.current) !== JSON.stringify(d.before)) commit(d.before);
      setNote("Köşe taşındı. Beğenmezsen Geri al.");
      return;
    }
    if (d.kind === "marq") {
      setMarq(null);
      if (!d.moved) { d.click?.(); return; }
      const q = local(e);
      const x0 = Math.min(d.sx, q.x), x1 = Math.max(d.sx, q.x), y0 = Math.min(d.sy, q.y), y1 = Math.max(d.sy, q.y);
      const cur = dataRef.current;
      const found: Corner[] = [];
      const inside = (pt: Pt) => { const sp = toScreen(pt); return sp.x >= x0 && sp.x <= x1 && sp.y >= y0 && sp.y <= y1; };
      cur.walls.forEach((w) => [w.a, w.b].forEach((pt) => { if (inside(pt) && !found.some((c) => near(c.pt, pt, 1e-6))) found.push({ pt: { ...pt }, src: "wall" }); }));
      cur.plot.points.forEach((pt) => { if (inside(pt) && !found.some((c) => near(c.pt, pt, 1e-6))) found.push({ pt: { ...pt }, src: "plot" }); });
      // kutunun içinde kalan duvar / eşya / merdiven / çevre nesneleri: toplu seçim
      const mw = cur.walls.filter((w) => inside(w.a) && inside(w.b)).map((w) => w.id);
      const mi = simpleRef.current ? [] : cur.items.filter((it) => inside({ x: it.x, y: it.y })).map((it) => it.id);
      const ms = cur.stairs.filter((st) => inside({ x: st.x, y: st.y })).map((st) => st.id);
      const me = simpleRef.current ? [] : cur.env.objs.filter((o) => inside({ x: o.x, y: o.y })).map((o) => o.id);
      const total = mw.length + mi.length + ms.length + me.length;
      setCorners(found.length <= 10 ? found : []);
      setCornerSel(found.length === 1 ? 0 : -1);
      setSel(null);
      setMulti(total ? { walls: mw, items: mi, stairs: ms, env: me } : null);
      setNote(total ? `${total} öğe seçildi. “🗑 Seçileni sil” ya da Delete tuşu. Köşeyi tutup sürükleyerek taşıyabilirsin.` : found.length ? (found.length === 1 ? "Köşe seçildi. Tutup sürükle: taşı. Çift tıkla: açı ve ölçü." : found.length + " köşe bulundu. Tutup sürükle: taşı. Çift tıkla: açı ve ölçü.") : "Pencerede bir şey yok.");
      return;
    }
    if (d.kind === "wmove" && !d.moved) {
      const now = performance.now();
      const lt = lastTap.current;
      if (lt && lt.id === d.id && now - lt.t < 450) {
        lastTap.current = null;
        { const w0 = dataRef.current.walls.find((x) => x.id === d.id); if (w0) openEdgeAt("wall", w0.a, w0.b, toWorld(local(e).x, local(e).y)); }
      } else lastTap.current = { id: d.id, t: now };
      return;
    }
    if (d.kind === "bmove" && !d.moved) return;
    if (d.kind === "smove" && !d.moved) return;
    if (d.kind === "imove" && !d.moved) return;
    if (d.kind === "emove" && !d.moved) return;
    if (d.kind === "rdraw") {
      setGhost2(null);
      if (!d.moved) return;
      const q = rectPts(d.s, rectSnap(toWorld(local(e).x, local(e).y), d.th), d.th);
      if (q.w < 0.5 || q.d < 0.5) { setNote("Çok küçük; biraz daha büyük sürükle."); return; }
      const cur = dataRef.current;
      const sides = uncoveredSides(q.pts); // evin kendi duvarı varsa tekrar duvar eklenmez
      if (!sides.length) { setNote("Bu dikdörtgenin dört kenarı zaten duvar."); return; }
      const ids = sides.map(() => uid());
      ids.forEach((id) => rectNew.current.add(id));
      apply({ ...cur, walls: [...cur.walls, ...sides.map((sd, k) => ({ id: ids[k], a: sd.a, b: sd.b, t: fullRef.current.defT, color: WALL_COLOR }))] });
      setNote(`Dikdörtgen eklendi (${fmt(q.w)} × ${fmt(q.d)} m)${sides.length < 4 ? ", mevcut duvarlarla çakışan kenarlar tekrar çizilmedi" : ""}. Bitince “✂️ Duvarları kes”.`);
      return;
    }
    if (d.kind === "rmove") {
      setGhost2(null);
      if (!d.moved) return;
      if (!d.free) {
        if (d.to) { setData(swapRooms(d.base, d.id, d.to)); setNote(`${d.base.rooms.find((r) => r.id === d.id)?.name} ↔ ${d.base.rooms.find((r) => r.id === d.to)?.name} yer değiştirdi.`); }
        else return;
      }
    }
    if (d.kind === "op" && !d.moved) return;
    if (JSON.stringify(fullRef.current) !== JSON.stringify(d.before)) commit(d.before);
  }

  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const v = viewRef.current;
      const ns = Math.min(2000, Math.max(2, v.s * Math.exp(-e.deltaY * 0.0015)));
      setView(anchorView(toWorld(mx, my), { x: mx, y: my }, ns));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [loaded]);

  // ---------- eylemler ----------
  function deleteMulti() {
    const m = multiRef.current, d = dataRef.current;
    if (!m) return;
    const W = new Set(m.walls), I = new Set(m.items), S = new Set(m.stairs), E = new Set(m.env);
    apply({ ...d, walls: d.walls.filter((w) => !W.has(w.id)), openings: d.openings.filter((o) => !W.has(o.wall)), balconies: (d.balconies ?? []).filter((b) => !W.has(b.wall)), items: d.items.filter((q) => !I.has(q.id)), stairs: d.stairs.filter((q) => !S.has(q.id)), env: { ...d.env, objs: d.env.objs.filter((q) => !E.has(q.id)) } });
    setMulti(null); setCorners([]); setCornerSel(-1);
    setNote(`${W.size + I.size + S.size + E.size} öğe silindi. Beğenmezsen Geri al.`);
  }
  function deleteSel() {
    const s = selRef.current;
    const d = dataRef.current;
    if (!s) return;
    if (s.k === "pv") {
      if (d.plot.closed && d.plot.points.length <= 3) return;
      apply({ ...d, plot: { ...d.plot, points: d.plot.points.filter((_, i) => i !== s.i) } });
    } else if (s.k === "wall") {
      apply({ ...d, walls: d.walls.filter((w) => w.id !== s.id), openings: d.openings.filter((o) => o.wall !== s.id), balconies: (d.balconies ?? []).filter((b) => b.wall !== s.id) });
    } else if (s.k === "op") {
      apply({ ...d, openings: d.openings.filter((o) => o.id !== s.id) });
    } else if (s.k === "room") {
      apply({ ...d, rooms: d.rooms.filter((r) => r.id !== s.id) });
    } else if (s.k === "balcony") {
      apply({ ...d, balconies: (d.balconies ?? []).filter((q) => q.id !== s.id) });
    } else if (s.k === "stair") {
      apply({ ...d, stairs: d.stairs.filter((q) => q.id !== s.id) });
    } else if (s.k === "item") {
      apply({ ...d, items: d.items.filter((q) => q.id !== s.id) });
    } else if (s.k === "env") {
      apply({ ...d, env: { ...d.env, objs: d.env.objs.filter((q) => q.id !== s.id) } });
    }
    setSel(null);
  }
  /** Demo: o adımı plana örnek olarak uygular (Geri al ile silinir) */
  function applyDemo(kind: DemoKind): string {
    const d = dataRef.current;
    const ptsAll = d.walls.flatMap((w) => [w.a, w.b]);
    const bb = ptsAll.length ? bounds(ptsAll) : null;
    if (kind === "plot") {
      if (d.plot.closed && d.plot.points.length >= 3) return "Arsa zaten çizili.";
      apply({ ...d, plot: { points: [{ x: -3, y: -3 }, { x: 11, y: -3 }, { x: 11, y: 8.5 }, { x: -3, y: 8.5 }], closed: true } });
      return "Arsa çizildi. İstersen Geri al ile silebilirsin.";
    }
    if (kind === "walls") {
      if (d.walls.length) return "Bu katta zaten duvar var.";
      const P = [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 5.5 }, { x: 0, y: 5.5 }];
      const ws: Wall[] = P.map((a, k) => ({ id: uid(), a, b: P[(k + 1) % 4], t: d.defT, color: "#cccccc" }));
      apply({ ...d, walls: ws });
      return "4 duvar çizildi (8 × 5,5 m).";
    }
    if (!d.walls.length || !bb) return "Önce duvar adımındaki “Örnek duvarları çiz”e bas.";
    if (kind === "door" || kind === "window") {
      const w = kind === "door" ? d.walls[Math.min(2, d.walls.length - 1)] : d.walls[0];
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      const o: Opening = kind === "door" ? { id: uid(), wall: w.id, pos: L / 2, w: 1, h: 2.1, sill: 0, kind: "door", shape: "rect", flip: false, hinge: false } : { id: uid(), wall: w.id, pos: L / 2, w: 1.4, h: 1.3, sill: 0.9, kind: "window", shape: "rect", flip: false, hinge: false };
      apply({ ...d, openings: [...d.openings, o] });
      return kind === "door" ? "Kapı eklendi." : "Pencere eklendi.";
    }
    const c = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
    if (kind === "room") {
      if (d.rooms.length) return "Bu katta zaten oda var.";
      apply({ ...d, rooms: [{ id: uid(), name: "Salon", seed: c, color: "#f3d9a6", floor: "parquet" }] });
      return "Oda oluştu; alanı otomatik hesaplandı.";
    }
    const cat = CATALOG.find((q) => q.key === "sofa3");
    if (!cat) return "";
    const it: Item = { id: uid(), key: cat.key, name: cat.name, shape: cat.shape, x: c.x, y: c.y + 1.2, rot: 0, w: cat.w, d: cat.d, h: cat.h, elev: cat.elev ?? 0, color: cat.color };
    apply({ ...d, items: [...d.items, it] });
    return "Kanepe eklendi. Seç aracıyla sürükleyip taşıyabilirsin.";
  }
  function chooseTool(t: Tool) {
    setTool(t);
    setPoly(null);
    setChain(null);
    chainFirst.current = null;
    setHover(null);
    if (t !== "select") setSel(null);
    if (t !== "furn") setPick(null);
    if (t !== "env") setEnvPick(null);
  }
  const patchWall = (id: string, f: (w: Wall) => Wall) => apply({ ...dataRef.current, walls: dataRef.current.walls.map((w) => (w.id === id ? f(w) : w)) });
  const patchOp = (id: string, f: (o: Opening) => Opening) => apply({ ...dataRef.current, openings: dataRef.current.openings.map((o) => (o.id === id ? f(o) : o)) });
  const patchItem = (id: string, f: (q: Item) => Item) => apply({ ...dataRef.current, items: dataRef.current.items.map((q) => (q.id === id ? f(q) : q)) });
  function dupItem(it: Item) {
    const n: Item = { ...it, id: uid(), x: round3(it.x + 0.3), y: round3(it.y + 0.3) };
    apply({ ...dataRef.current, items: [...dataRef.current.items, n] });
    setSel({ k: "item", id: n.id });
  }
  function addCustom() {
    const num = (t: string, def: number) => {
      const v = parseFloat(t.replace(",", "."));
      return isFinite(v) && v > 0 ? v : def;
    };
    const ci: CatItem = {
      key: "c" + uid(),
      name: cust.name.trim() || "Özel eşya",
      cat: "Özel",
      w: round3(Math.min(20, num(cust.w, 100) / 100)),
      d: round3(Math.min(20, num(cust.d, 60) / 100)),
      h: round3(Math.min(5, num(cust.h, 75) / 100)),
      shape: "rect",
      color: cust.color,
    };
    apply({ ...dataRef.current, custom: [...dataRef.current.custom, ci] });
    setPick(ci);
    setCat("Özel");
  }
  const patchStair = (id: string, f: (q: Stair) => Stair) => apply({ ...dataRef.current, stairs: dataRef.current.stairs.map((q) => (q.id === id ? f(q) : q)) });
  const inside3 = v3.floors === "upto" && v3.sec === "h";
  /** 3D: evin içini gör (seçili kata tepeden, çatısız) / dışarıdan bütün ev */
  function viewInside(on: boolean, k = fi) {
    if (on) {
      setSecPos(+((floorBases(fullRef.current)[k] ?? 0) + 1.3).toFixed(2));
      setV3((v) => ({ ...v, sec: "h", floors: "upto", roof: false }));
      setCmd3({ preset: "top", n: Date.now() });
    } else {
      setV3((v) => ({ ...v, sec: "none", floors: "all", roof: true }));
      setCmd3({ preset: "corner", n: Date.now() });
    }
  }
  function chooseFloor(i: number) {
    if (is3d && inside3) setSecPos(+((floorBases(fullRef.current)[i] ?? 0) + 1.3).toFixed(2));
    setFi(i);
    setSel(null);
    setChain(null);
    chainFirst.current = null;
    setHover(null);
  }
  /** yeni kat: boş · dış duvarlar kopyalı · tüm duvarlar (kapı/pencere ile) kopyalı */
  function addFloor(mode: "empty" | "outer" | "all" = "empty") {
    const f = fullRef.current;
    commit(f);
    const nf = newFloor(`${f.floors.length}. kat`);
    const src = f.floors[f.floors.length - 1];
    if (src && mode !== "empty") {
      nf.height = src.height;
      const isOut = outsideFn(src);
      const outer = (w: Wall) => {
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
        const n = { x: -(w.b.y - w.a.y) / L, y: (w.b.x - w.a.x) / L };
        const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, d = w.t / 2 + 0.25;
        return isOut(m.x + n.x * d, m.y + n.y * d) !== isOut(m.x - n.x * d, m.y - n.y * d);
      };
      const idMap = new Map<string, string>();
      nf.walls = src.walls.filter((w) => mode === "all" || outer(w)).map((w) => { const id = uid(); idMap.set(w.id, id); return { ...w, id }; });
      // kapılar (zemin kapıları) dış duvarda pencereye çevrilir; pencereler aynen
      nf.openings = src.openings.filter((o) => idMap.has(o.wall)).map((o) => {
        const ext = outer(src.walls.find((w) => w.id === o.wall)!);
        if (ext && o.kind === "door") return { ...o, id: uid(), wall: idMap.get(o.wall)!, kind: "window" as const, style: undefined, h: 1.3, sill: 0.9 };
        return { ...o, id: uid(), wall: idMap.get(o.wall)! };
      });
      nf.rooms = mode === "all" ? src.rooms.map((r) => ({ ...r, id: uid() })) : [];
    }
    setFull({ ...f, floors: [...f.floors, nf] });
    setFi(f.floors.length);
    setSel(null);
    setTool("select");
  }
  function deleteFloor() {
    const f = fullRef.current;
    if (f.floors.length <= 1) return;
    commit(f);
    setFull({ ...f, floors: f.floors.filter((_, k) => k !== fiRef.current) });
    setFi(Math.max(0, fiRef.current - 1));
    setSel(null);
  }
  function copyBelow() {
    const f = fullRef.current;
    const i = fiRef.current;
    if (i < 1) return;
    commit(f);
    const copy = f.floors[i - 1].walls.map((w) => ({ ...w, id: uid(), a: { ...w.a }, b: { ...w.b } }));
    setFull({ ...f, floors: f.floors.map((fl, k) => (k === i ? { ...fl, walls: [...fl.walls, ...copy] } : fl)) });
  }
  const patchEnv = (id: string, f: (o: EnvObj) => EnvObj) => apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: dataRef.current.env.objs.map((q) => (q.id === id ? f(q) : q)) } });
  function dupEnv(o: EnvObj) {
    const n: EnvObj = { ...o, id: uid(), x: round3(o.x + 1), y: round3(o.y + 1) };
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: [...dataRef.current.env.objs, n] } });
    setSel({ k: "env", id: n.id });
  }
  /** Hobi yeri / garaj: evin yanında, arsa içinde boş en yakın yere tek tuşla koyar (garajda Honda City ölçüleri) */
  function addOutbuilding(kind: "hobi" | GarageKind, withCars = true) {
    const f = fullRef.current;
    const spec = kind === "hobi" ? { ...HOBI } : { name: GARAGE_NAME[kind], ...garageSize(kind) };
    const base = kind === "hobi" ? f.env.objs.filter((o) => !isHobi(o)) : f.env.objs.filter((o) => !isGarage(o) && !(o.kind === "car" && f.env.objs.some((g) => isGarage(g) && carsInGarage(g, f.env.objs).includes(o))));
    const poly = f.plot.points;
    const pts = f.floors.flatMap((fl) => fl.walls.flatMap((w) => [w.a, w.b]));
    if (!poly.length) { setNote("Önce arsayı çiz."); return; }
    const hx0 = pts.length ? Math.min(...pts.map((q) => q.x)) - 3 : 0, hx1 = pts.length ? Math.max(...pts.map((q) => q.x)) + 3 : 0;
    const hy0 = pts.length ? Math.min(...pts.map((q) => q.y)) - 3 : 0, hy1 = pts.length ? Math.max(...pts.map((q) => q.y)) + 3 : 0;
    const hc = pts.length ? { x: (hx0 + hx1) / 2, y: (hy0 + hy1) / 2 } : { x: poly.reduce((a, q) => a + q.x, 0) / poly.length, y: poly.reduce((a, q) => a + q.y, 0) / poly.length };
    const edge = (p: { x: number; y: number }) => {
      let m = Infinity;
      for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)); m = Math.min(m, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))); }
      return m;
    };
    const inPoly = (p: { x: number; y: number }) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
    const others = base.filter((o) => o.kind === "building" || o.kind === "tree" || o.kind === "pine");
    const xs = poly.map((q) => q.x), ys = poly.map((q) => q.y);
    let best: { x: number; y: number; s: number } | null = null;
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
      const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]].map(([i, j]) => ({ x: x + (i * spec.w) / 2, y: y + (j * spec.d) / 2 }));
      if (!cs.every((c) => inPoly(c) && edge(c) >= 1.5)) continue;
      if (x + spec.w / 2 > hx0 && x - spec.w / 2 < hx1 && y + spec.d / 2 > hy0 && y - spec.d / 2 < hy1) continue; // ev + 3 m pay
      if (others.some((o) => Math.hypot(o.x - x, o.y - y) < Math.hypot(o.w, o.d) / 2 + Math.hypot(spec.w, spec.d) / 2 + 0.5)) continue;
      const s = Math.hypot(x - hc.x, y - hc.y) + (kind === "hobi" ? 0.15 * y : 0.15 * x); // hobi: kuzeye, garaj: batıya (yola) yakın tercih
      if (!best || s < best.s) best = { x, y, s };
    }
    const at = best ?? { x: hc.x, y: hc.y + 8, s: 0 };
    const nx = round3(at.x), ny = round3(at.y);
    const add = kind === "hobi" ? [hobiObj(nx, ny, uid())] : garageObjs(kind, nx, ny, withCars, uid);
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: [...base, ...add] } });
    setNote(best ? `${spec.name} eklendi; haritada tıklayıp sürükleyerek yerini değiştirebilirsin.` : `${spec.name} eklendi ama arsada boş yer bulamadım; yerini sen ayarla.`);
  }
  function removeOutbuilding(kind: "hobi" | "garaj") {
    const objs = dataRef.current.env.objs;
    const gone = new Set<string>();
    for (const o of objs) if (kind === "hobi" ? isHobi(o) : isGarage(o)) { gone.add(o.id); if (kind === "garaj") carsInGarage(o, objs).forEach((c) => gone.add(c.id)); }
    if (!gone.size) return;
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: objs.filter((o) => !gone.has(o.id)) } });
    setSel(null);
    setNote(kind === "hobi" ? "Hobi yeri kaldırıldı." : "Garaj kaldırıldı.");
  }
  function toggleGarageCars(g: EnvObj) {
    const objs = dataRef.current.env.objs;
    const cars = carsInGarage(g, objs);
    if (cars.length) { apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: objs.filter((o) => !cars.includes(o)) } }); return; }
    const k = garageKindOf(g.name) ?? "g1";
    const add = garageObjs(k, g.x, g.y, true, uid).slice(1);
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: [...objs, ...add] } });
  }
  const renderOutBox = () => {
                  const hobi = env.objs.find(isHobi);
                  const gar = env.objs.find(isGarage);
                  const gk = gar ? garageKindOf(gar.name) : null;
                  const hasCars = gar ? carsInGarage(gar, env.objs).length > 0 : false;
                  return (
                    <div className="outbox">
                      <div className="outrow"><b>🛠 Hobi yeri</b>
                        <button className={hobi ? "on" : ""} onClick={() => (hobi ? removeOutbuilding("hobi") : addOutbuilding("hobi"))}>{hobi ? "Kaldır" : "Ekle"}</button></div>
                      <div className="outrow"><b>🚗 Garaj</b>
                        <div className="chips">
                          <button className={!gk ? "on" : ""} onClick={() => removeOutbuilding("garaj")}>Yok</button>
                          {(["g1", "g2", "g2w"] as GarageKind[]).map((k) => (
                            <button key={k} className={gk === k ? "on" : ""} onClick={() => addOutbuilding(k, hasCars || !gar)}>{GARAGE_LABEL[k]}</button>
                          ))}
                        </div></div>
                      {gar && (
                        <div className="outrow small muted">
                          <span>{gar.w} × {gar.d} m · Honda City 4,41 × 1,70 m · her yanda 0,95 m kapı payı · arkada raf/lastik, solda alet panosu</span>
                          <button onClick={() => toggleGarageCars(gar)}>{hasCars ? "Örnek arabayı kaldır" : "Örnek araba koy"}</button>
                        </div>
                      )}
                    </div>
                  );
  };
  /* ---- peyzaj: çit, ağaç sırası, bahçe alanları, ışıklar ---- */
  const gateOf = () => { const g = dataRef.current.env.objs.find(isGate); return g ? { x: g.x, y: g.y } : undefined; };
  function setFenceStyle(key: FenceKey | null) {
    const f = fullRef.current;
    if (!f.plot.points.length) { setNote("Önce arsayı çiz."); return; }
    const base = f.env.objs.filter((o) => !isPerimeterFence(o));
    const add = key ? perimeterFence(f.plot.points, key, uid, gateOf()) : [];
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: [...base, ...add] } });
    setNote(key ? `${FENCES.find((x) => x.key === key)!.name} arsanın çevresine çekildi.` : "Arsa çiti kaldırıldı.");
  }
  /** giriş kapısı türünü değiştir (yoksa evin giriş kapısına en yakın arsa kenarına koyar) */
  function setGate(key: GateKey) {
    const f = fullRef.current;
    let objs = f.env.objs;
    let g = objs.find(isGate);
    let created = false;
    if (!g) {
      const pl = f.plot.points;
      if (pl.length < 3) { setNote("Önce arsayı çiz."); return; }
      const door = entranceDoor(f);
      const ref = door ?? { x: pl.reduce((a, q) => a + q.x, 0) / pl.length, y: pl.reduce((a, q) => a + q.y, 0) / pl.length };
      let best: { x: number; y: number; rot: number; d: number } | null = null;
      for (let i = 0; i < pl.length; i++) {
        const a = pl[i], b = pl[(i + 1) % pl.length];
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 5) continue;
        const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
        const t = Math.max(2, Math.min(L - 2, (ref.x - a.x) * ux + (ref.y - a.y) * uy));
        const x = a.x + ux * t, y = a.y + uy * t, d = Math.hypot(ref.x - x, ref.y - y);
        if (!best || d < best.d) best = { x, y, rot: (Math.atan2(uy, ux) * 180) / Math.PI, d };
      }
      if (!best) return;
      g = { id: uid(), kind: "fence", name: gateName("normal", false), x: best.x, y: best.y, rot: best.rot, w: 3.6, d: 0.25, h: 1.6, color: "#6b4a2b" };
      objs = [...objs, g];
      created = true;
    }
    const open = gateOpen(g.name);
    const ng = { ...g, name: gateName(key, open), w: key === "normal" ? 3.6 : 3.8, h: key === "normal" ? 1.6 : 1.8 };
    objs = objs.map((q) => (q.id === g!.id ? ng : q));
    const fenceObj = objs.find(isPerimeterFence);
    const fk = fenceObj ? fenceKeyOf(fenceObj.name) : null;
    if (created && fk) objs = [...objs.filter((o) => !isPerimeterFence(o)), ...perimeterFence(f.plot.points, fk, uid, { x: ng.x, y: ng.y })];
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs } });
    setNote(key === "normal" ? "Giriş kapısı normal (ahşap) yapıldı." : `${GATE_KINDS.find((k) => k.key === key)!.name} kapı konuldu. Kumandayla açıp kapatabilirsin.`);
  }
  function toggleGate() {
    const g = dataRef.current.env.objs.find(isGate);
    if (!g || gateKeyOf(g.name) === "normal") return;
    const o = gateOpen(g.name);
    patchEnv(g.id, (q) => ({ ...q, name: gateName(gateKeyOf(q.name), !o) }));
    setNote(o ? "Kapı kumandayla kapandı." : "Kapı kumandayla açıldı.");
  }
  function setTreeRow(key: TreeKey | null) {
    const f = fullRef.current;
    if (!f.plot.points.length) { setNote("Önce arsayı çiz."); return; }
    const base = f.env.objs.filter((o) => !isFenceTree(o));
    const add = key ? fenceTrees(f.plot.points, key, uid, base, gateOf()) : [];
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: [...base, ...add] } });
    setNote(key ? `Çitin arkasına ${TREE_ROWS.find((x) => x.key === key)!.name.toLowerCase()} sırası eklendi (${add.length} ağaç).` : "Çit arkası ağaçlar kaldırıldı.");
  }
  function addZone(key: ZoneKey) {
    const f = fullRef.current;
    const z = ZONES.find((q) => q.key === key)!;
    const poly = f.plot.points;
    if (!poly.length) { setNote("Önce arsayı çiz."); return; }
    const pts = f.floors.flatMap((fl) => fl.walls.flatMap((w) => [w.a, w.b]));
    const hx0 = pts.length ? Math.min(...pts.map((q) => q.x)) - 2 : 0, hx1 = pts.length ? Math.max(...pts.map((q) => q.x)) + 2 : 0;
    const hy0 = pts.length ? Math.min(...pts.map((q) => q.y)) - 2 : 0, hy1 = pts.length ? Math.max(...pts.map((q) => q.y)) + 2 : 0;
    const hc = { x: (hx0 + hx1) / 2, y: (hy0 + hy1) / 2 };
    const inPoly = (p: { x: number; y: number }) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
    const others = f.env.objs.filter((o) => o.kind === "building" || o.kind === "tree" || o.kind === "pine" || o.kind === "car" || (o.kind === "ground" && !/Yürüme|Araç/.test(o.name)));
    const xs = poly.map((q) => q.x), ys = poly.map((q) => q.y);
    let best: { x: number; y: number; s: number } | null = null;
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
      const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]].map(([i, j]) => ({ x: x + (i * z.w) / 2, y: y + (j * z.d) / 2 }));
      if (!cs.every(inPoly)) continue;
      if (x + z.w / 2 > hx0 && x - z.w / 2 < hx1 && y + z.d / 2 > hy0 && y - z.d / 2 < hy1) continue;
      if (others.some((o) => Math.abs(o.x - x) < (o.w + z.w) / 2 + 0.5 && Math.abs(o.y - y) < (o.d + z.d) / 2 + 0.5)) continue;
      const sc = Math.hypot(x - hc.x, y - hc.y) - 0.25 * (y - hc.y); // evin güneyine yakın tercih
      if (!best || sc < best.s) best = { x, y, s: sc };
    }
    const at = best ?? { x: hc.x + 8, y: hc.y + 6, s: 0 };
    const o = zoneObj(key, Math.round(at.x * 10) / 10, Math.round(at.y * 10) / 10, uid());
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: [...dataRef.current.env.objs, o] } });
    setNote(best ? `${z.name} eklendi; haritada sürükleyerek taşı, tıklayıp boyutunu değiştir.` : `${z.name} eklendi ama boş yer bulamadım; yerini sen ayarla.`);
  }
  function removeZones() {
    const objs = dataRef.current.env.objs.filter((o) => !(isGround(o) && !/Yürüme|Araç/.test(o.name)));
    if (objs.length === dataRef.current.env.objs.length) return;
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs } });
    setNote("Bahçe/zemin alanları kaldırıldı (giriş yolları kalır).");
  }
  function toggleLights() {
    const f = fullRef.current;
    const has = f.env.objs.some(isLamp);
    const base = f.env.objs.filter((o) => !isLamp(o));
    const add = has ? [] : outdoorLights(f, uid, entranceDoor(f));
    apply({ ...dataRef.current, env: { ...dataRef.current.env, objs: [...base, ...add] } });
    setNote(has ? "Dış ışıklar kaldırıldı." : `${add.length} dış ışık eklendi; 3D'de “Gece” düğmesiyle gör.`);
  }
  function setTimeOfDay(mode: "day" | "dusk" | "night") {
    const sun = fullRef.current.env.sun;
    let dusk = 19.5;
    for (let h = 12; h <= 24; h += 0.25) if (sunPos({ ...sun, hour: h }).alt <= -3) { dusk = h; break; }
    setSun({ hour: mode === "day" ? 14 : mode === "dusk" ? Math.max(12.5, dusk - 0.5) : Math.min(23.75, dusk + 2.25) });
  }
  const renderLandBox = () => {
    const objs = env.objs;
    const fk = objs.find(isPerimeterFence) ? fenceKeyOf(objs.find(isPerimeterFence)!.name) : null;
    const tkObj = objs.find(isFenceTree);
    const tk = tkObj ? (tkObj.name.startsWith("Çit ağacı · Karışık") ? "karisik" : treeKeyOf(tkObj.name)) : null;
    const gObj = objs.find(isGate);
    const gk = gObj ? gateKeyOf(gObj.name) : "normal";
    const gOpen = gObj ? gateOpen(gObj.name) : false;
    const lights = objs.some(isLamp);
    const zones = objs.filter((o) => isGround(o) && !/Yürüme|Araç/.test(o.name)).length;
    return (
      <div className="outbox landbox">
        <div className="outrow"><b>🧱 Arsa çiti</b>
          <div className="chips">
            <button className={!fk ? "on" : ""} onClick={() => setFenceStyle(null)}>Yok</button>
            {FENCES.map((x) => (<button key={x.key} className={fk === x.key ? "on" : ""} onClick={() => setFenceStyle(x.key)}>{x.name}</button>))}
          </div></div>
        <div className="outrow"><b>🚪 Giriş kapısı</b>
          <div className="chips">
            {GATE_KINDS.map((x) => (<button key={x.key} className={gk === x.key ? "on" : ""} onClick={() => setGate(x.key)}>{x.name}</button>))}
            {gk !== "normal" && <button className="remote" onClick={toggleGate}>📡 Kumanda: {gOpen ? "Kapat" : "Aç"}</button>}
          </div></div>
        <div className="outrow"><b>🌳 Çit arkası ağaç</b>
          <div className="chips">
            <button className={!tk ? "on" : ""} onClick={() => setTreeRow(null)}>Yok</button>
            {TREE_ROWS.map((x) => (<button key={x.key} className={tk === x.key ? "on" : ""} onClick={() => setTreeRow(x.key)}>{x.name}</button>))}
          </div></div>
        {(tk === "mese" || tk === "cam" || tk === "karisik") && <div className="muted small">☀️ Güney kenarına uzun ağaç yerine alçak meyve ağacı kondu: kışın alçak güneşi evin önünü gölgelemesin.</div>}
        <div className="outrow"><b>🌱 Bahçe / zemin ekle</b>
          <div className="chips">
            {ZONES.map((x) => (<button key={x.key} onClick={() => addZone(x.key)}>+ {x.name}</button>))}
            {zones > 0 && <button className="danger" onClick={removeZones}>Hepsini kaldır ({zones})</button>}
          </div></div>
        <div className="outrow"><b>💡 Dış ışıklar</b>
          <button className={lights ? "on" : ""} onClick={toggleLights}>{lights ? "Kaldır" : "Ekle"}</button></div>
        <div className="muted small">Eklenen bahçe alanını haritada tıkla: sürükle, boyutunu/dönüşünü değiştir, Sil. Çit ve ağaçlar da tek tek seçilip silinebilir.</div>
      </div>
    );
  };
  /** Güneş ayarı: geri alma listesine yazılmaz */
  const setSun = (p: Partial<typeof env.sun>) => setFull({ ...fullRef.current, env: { ...fullRef.current.env, sun: { ...fullRef.current.env.sun, ...p } } });
  /** Başka bir kattaki öğeyi de değiştirebilen genel düzenleme (3D'de seçilenler için) */
  const onWallH = (floor: number, id: string, h: number, phase: "start" | "move") => {
    const f = fullRef.current;
    if (phase === "start") {
      commit(f);
      return;
    }
    const nf = cloneF(f);
    nf.floors = nf.floors.map((fl, i) => (i === floor ? { ...fl, walls: fl.walls.map((q) => (q.id === id ? { ...q, h } : q)) } : fl));
    setFull(nf);
  };
  const onItemMove = (floor: number, id: string, x: number, y: number, phase: "start" | "move" | "end") => {
    if (phase === "start") { commit(fullRef.current); return; }
    if (phase === "end") return;
    const g = fullRef.current.snap;
    const sx = g > 0 ? Math.round(x / g) * g : x, sy = g > 0 ? Math.round(y / g) * g : y;
    setFull((f) => ({ ...f, floors: f.floors.map((fl, i) => (i === floor ? { ...fl, items: fl.items.map((q) => (q.id === id ? { ...q, x: sx, y: sy } : q)), stairs: fl.stairs.map((q) => (q.id === id && !q.ext ? { ...q, x: sx, y: sy } : q)) } : fl)) }));
  };
  const [hm, setHm] = useState(false);
  const hbase = useRef<FullData | null>(null);
  function houseXf(b: FullData, dx: number, dy: number, deg: number): FullData {
    const f = cloneF(b);
    const pts = f.floors.flatMap((fl) => fl.walls.flatMap((w) => [w.a, w.b]));
    if (!pts.length) return f;
    const cx = (Math.min(...pts.map((q) => q.x)) + Math.max(...pts.map((q) => q.x))) / 2;
    const cy = (Math.min(...pts.map((q) => q.y)) + Math.max(...pts.map((q) => q.y))) / 2;
    const an = (deg * Math.PI) / 180, cs = Math.cos(an), sn = Math.sin(an);
    const T = (q: { x: number; y: number }) => ({ x: cx + dx + cs * (q.x - cx) - sn * (q.y - cy), y: cy + dy + sn * (q.x - cx) + cs * (q.y - cy) });
    const R = (r: number) => (((r + deg) % 360) + 360) % 360;
    for (const fl of f.floors) {
      for (const w of fl.walls) { w.a = T(w.a); w.b = T(w.b); }
      for (const r of fl.rooms) r.seed = T(r.seed);
      for (const st of fl.stairs) { const q = T(st); st.x = q.x; st.y = q.y; st.rot = R(st.rot); }
      for (const it of fl.items) { const q = T(it); it.x = q.x; it.y = q.y; it.rot = R(it.rot); }
      for (const c of fl.cols ?? []) { const q = T(c); c.x = q.x; c.y = q.y; }
    }
    return f;
  }
  const nudgeHouse = (dx: number, dy: number, deg = 0) => { const f = fullRef.current; commit(f); setFull(houseXf(f, dx, dy, deg)); };
  const onHouseDrag = (kind: "move" | "rot", dx: number, dy: number, phase: "start" | "move" | "end") => {
    if (phase === "start") { hbase.current = cloneF(fullRef.current); commit(fullRef.current); return; }
    if (phase !== "move" || !hbase.current) return;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    setFull(kind === "move" ? houseXf(hbase.current, r1(dx), r1(dy), 0) : houseXf(hbase.current, 0, 0, r1(dx * 0.5)));
  };
  const edit3d = (fn: (f: FullData) => FullData) => {
    const f = fullRef.current;
    commit(f);
    setFull(fn(cloneF(f)));
  };
  /* ---------- 3D çizim: duvar zinciri ve oda şablonu ---------- */
  const [chain3, setChain3] = useState<Pt | null>(null);
  const [dims3, setDims3] = useState(false);
  const [cur3, setCur3] = useState<Pt | null>(null);
  const [room3, setRoom3] = useState({ w: "4", d: "3.5" });
  /** türlü oda ekleme: Yatak odası, Mutfak, Tuvalet… (adıyla birlikte, hazır ölçüyle) */
  const ROOM_PRESETS: [string, number, number][] = [["Yatak odası", 3.6, 4], ["Salon", 5, 4.5], ["Mutfak", 3.5, 3.5], ["Banyo", 2.2, 2.6], ["Tuvalet", 1.3, 1.7], ["Antre / Koridor", 3, 1.6], ["Çalışma odası", 3, 3.2], ["Depo / Kiler", 2, 2], ["Boş oda", 4, 3.5]];
  const [roomName3, setRoomName3] = useState<string | null>(null);
  const [roomMenu3, setRoomMenu3] = useState(false);
  const [roomMove3, setRoomMove3] = useState(false);
  const rbase = useRef<FullData | null>(null);
  const onRoomMove = (floor: number, id: string, dx: number, dy: number, phase: "start" | "move" | "end") => {
    if (phase === "start") { commit(fullRef.current); rbase.current = fullRef.current; return; }
    if (phase === "end") { rbase.current = null; return; }
    const b = rbase.current;
    if (!b) return;
    const g = b.snap > 0 ? b.snap : 0.05;
    const sx = Math.round(dx / g) * g, sy = Math.round(dy / g) * g;
    setFull({ ...b, floors: b.floors.map((fl, i) => (i === floor ? moveRoom(fl, id, sx, sy) : fl)) });
  };
  const [len3, setLen3] = useState("");
  const chain3First = useRef<Pt | null>(null);
  const len3Ref = useRef<HTMLInputElement>(null);
  const snap3 = (x: number, y: number, from: Pt | null): Pt => {
    const g = fullRef.current.snap > 0 ? fullRef.current.snap : 0.05;
    let p = { x: Math.round(x / g) * g, y: Math.round(y / g) * g };
    const fl = fullRef.current.floors[fi];
    let best = 0.35, hit: Pt | null = null;
    for (const w of fl?.walls ?? []) for (const q of [w.a, w.b]) { const d = Math.hypot(q.x - x, q.y - y); if (d < best) { best = d; hit = q; } }
    if (chain3First.current) { const d = Math.hypot(chain3First.current.x - x, chain3First.current.y - y); if (d < best) hit = chain3First.current; }
    if (hit) return { x: hit.x, y: hit.y };
    if (from) {
      const dx = p.x - from.x, dy = p.y - from.y;
      if (Math.abs(dy) < Math.abs(dx) * 0.12) p = { x: p.x, y: from.y };
      else if (Math.abs(dx) < Math.abs(dy) * 0.12) p = { x: from.x, y: p.y };
    }
    return { x: round3(p.x), y: round3(p.y) };
  };
  const addWall3 = (a: Pt, b: Pt) => {
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.1) return false;
    edit3d((f) => ({ ...f, floors: f.floors.map((x, i) => (i === fi ? { ...x, walls: [...x.walls, { id: uid(), a, b, t: f.defT, color: WALL_COLOR }] } : x)) }));
    return true;
  };
  const roomRect = (c: Pt): Pt[] => {
    const t0 = fullRef.current.defT; // girilen ölçü iç ölçüdür; duvar ekseni yarım kalınlık dışarıda
    const w = Math.max(1, parseFloat(room3.w.replace(",", ".")) || 4) + t0, d = Math.max(1, parseFloat(room3.d.replace(",", ".")) || 3.5) + t0;
    const g = fullRef.current.snap > 0 ? fullRef.current.snap : 0.05;
    const x0 = Math.round((c.x - w / 2) / g) * g, y0 = Math.round((c.y - d / 2) / g) * g;
    return [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + d }, { x: x0, y: y0 + d }].map((q) => ({ x: round3(q.x), y: round3(q.y) }));
  };
  const step3 = (p: Pt) => {
    const ch = chain3;
    if (!ch) { setChain3(p); chain3First.current = p; return; }
    if (!addWall3(ch, p)) return;
    const first = chain3First.current;
    if (first && Math.hypot(first.x - p.x, first.y - p.y) < 1e-6) { setChain3(null); chain3First.current = null; setNote("Duvarlar kapandı, oda oluştu."); }
    else setChain3(p);
  };
  const onDraw3 = (x: number, y: number, phase: "move" | "click" | "end") => {
    if (!draw3) { if (phase === "click") place3({ x, y }); else if (phase === "end") chooseTool("select"); return; }
    if (phase === "end") { setChain3(null); chain3First.current = null; return; }
    if (draw3 === "room") {
      const c = { x, y };
      if (phase === "move") { setCur3(c); return; }
      const r = roomRect(c);
      const rid = uid();
      const nm = roomName3;
      edit3d((f) => ({ ...f, floors: f.floors.map((q, i) => (i === fi ? { ...q, walls: [...q.walls, ...r.map((a, k) => ({ id: uid(), a, b: r[(k + 1) % 4], t: f.defT, color: WALL_COLOR }))], rooms: nm ? [...q.rooms, { id: rid, name: nm, seed: { x: round3((r[0].x + r[2].x) / 2), y: round3((r[0].y + r[2].y) / 2) }, color: ROOM_COLORS[q.rooms.length % ROOM_COLORS.length] }] : q.rooms } : q)) }));
      if (nm) {
        setDraw3(null);
        setRoomName3(null);
        setPick3({ k: "room", id: rid, floor: fi });
        setNote(`${nm} eklendi. Sağ panelden ölçüsünü değiştir, ◀▲▼▶ ile ya da “Sürükleyerek taşı” ile yerini ayarla.`);
      } else setNote("Oda eklendi. Tekrar tıklayarak bir oda daha ekleyebilirsin.");
      return;
    }
    const p = snap3(x, y, chain3);
    if (phase === "move") { setCur3(p); return; }
    step3(p);
  };
  /** 3D'de desteklenen araçlar: panel sağda açılır, yerleştirme 3D zemine tıklayarak */
  const PANEL3: Tool[] = ["furn", "env", "stair", "xstair", "balcony", "build", "roof"];
  const PLACE3: Tool[] = ["furn", "env", "stair", "xstair", "balcony", "build"];
  function pickTool3(t: Tool) {
    if (!is3d) { chooseTool(t); return; }
    setMenu3(null);
    if (t === "plot" || t === "trim") { setNote(t === "plot" ? "Arsa haritadan alınıyor; değişiklik için Claude'a yaz." : "3D'de duvarı bölmek için duvara sağ tıkla → Duvarı buradan böl."); return; }
    if (t === "wall" || t === "room") { chooseTool("select"); setDraw3(t); return; }
    if (t === "door" || t === "window") { chooseTool("select"); setDraw3(null); setNote(t === "door" ? "3D'de kapı eklemek için duvara sağ tıkla." : "3D'de pencere eklemek için duvara sağ tıkla."); return; }
    if (PANEL3.includes(t)) { setDraw3(null); chooseTool(t); setPanel(true); if (t === "stair") setNote("Merdiveni koymak için zemine tıkla."); if (t === "xstair" || t === "balcony") setNote("Evin bir duvarının dışına tıkla."); return; }
    leave3d();
    chooseTool(t);
  }
  const nearWall3 = (p: Pt, tol = 0.8): Wall | null => {
    let best: Wall | null = null, bd = tol;
    for (const w of dataRef.current.walls) { const { s, d, L } = alongWall(w, p.x, p.y); if (s < -0.2 || s > L + 0.2) continue; if (d < bd) { bd = d; best = w; } }
    return best;
  };
  function place3(p0: Pt) {
    const cur = dataRef.current;
    const t = tool;
    const g = fullRef.current.snap > 0 ? fullRef.current.snap : 0.05;
    const pos = { x: round3(Math.round(p0.x / g) * g), y: round3(Math.round(p0.y / g) * g) };
    if (t === "env") {
      const pk = envPickRef.current;
      if (!pk) { setNote("Önce sağdaki listeden bir nesne seç."); return; }
      apply({ ...cur, env: { ...cur.env, objs: [...cur.env.objs, newEnv(pk, pos.x, pos.y, uid())] } });
      setNote("Eklendi. Tekrar tıklayarak bir tane daha koyabilirsin (Esc: bitir).");
    } else if (t === "furn") {
      const pk = pickRef.current;
      if (!pk) { setNote("Önce sağdaki listeden bir eşya seç."); return; }
      const it: Item = { id: uid(), key: pk.key, name: pk.name, shape: pk.shape, x: pos.x, y: pos.y, rot: 0, w: pk.w, d: pk.d, h: pk.h, elev: pk.elev ?? 0, color: pk.color };
      apply({ ...cur, items: [...cur.items, it] });
      setNote("Eklendi. Tekrar tıklayarak bir tane daha koyabilirsin; tutup sürükleyerek taşı.");
    } else if (t === "stair") {
      apply({ ...cur, stairs: [...cur.stairs, { id: uid(), kind: "straight", x: pos.x, y: pos.y, rot: 0, w: 1, mirror: false }] });
      chooseTool("select");
      setNote("Merdiven eklendi. Ayarları 2D planda seçerek değiştirebilirsin.");
    } else if (t === "build") {
      const list = cur.cols ?? [];
      const ex = list.find((c) => Math.hypot(c.x - pos.x, c.y - pos.y) < 0.3);
      apply({ ...cur, cols: ex ? list.filter((c) => c.id !== ex.id) : [...list, { id: uid(), x: pos.x, y: pos.y }] });
    } else if (t === "balcony" || t === "xstair") {
      const wl = nearWall3(p0);
      if (!wl) { setNote("Bir duvarın hemen dışına tıkla."); return; }
      if (t === "balcony") {
        const { s, L } = alongWall(wl, p0.x, p0.y);
        const df = defaultBalcony();
        const bw = Math.min(df.w, Math.max(0.6, L - 0.2));
        const cross = (wl.b.x - wl.a.x) * (p0.y - wl.a.y) - (wl.b.y - wl.a.y) * (p0.x - wl.a.x);
        const b: Balcony = { id: uid(), wall: wl.id, pos: round3(Math.max(bw / 2, Math.min(L - bw / 2, s))), side: cross >= 0 ? 1 : -1, ...df, w: bw };
        apply({ ...cur, balconies: [...(cur.balconies ?? []), b] });
        setNote("Balkon eklendi.");
      } else {
        const rise = stairRise(fullRef.current, fiRef.current, { ext: true } as Stair);
        const { stair, pos: pw } = placeExtStair(cur.walls, wl, p0, 1.0, rise);
        const st: Stair = { id: uid(), ...stair };
        const has = cur.openings.some((o) => o.wall === wl.id && o.kind === "door" && Math.abs(o.pos - pw) < 0.8);
        const ops = has ? cur.openings : [...cur.openings, { id: uid(), wall: wl.id, pos: round3(pw), w: 1, h: 2.1, sill: 0, kind: "door" as const, shape: "rect" as const, flip: false, hinge: false }];
        apply({ ...cur, stairs: [...cur.stairs, st], openings: ops });
        setNote("Dış merdiven ve kapısı eklendi.");
      }
      chooseTool("select");
    }
  }
  const placing3 = is3d && !draw3 && PLACE3.includes(tool);
  const commitLen3 = () => {
    const L = parseFloat(len3.replace(",", "."));
    setLen3("");
    if (!chain3 || !(L > 0)) return;
    const c = cur3 ?? { x: chain3.x + 1, y: chain3.y };
    let dx = c.x - chain3.x, dy = c.y - chain3.y;
    const n = Math.hypot(dx, dy);
    if (n < 1e-6) { dx = 1; dy = 0; } else { dx /= n; dy /= n; }
    step3({ x: round3(chain3.x + dx * L), y: round3(chain3.y + dy * L) });
  };
  const drawPrev3 = useMemo(() => {
    if (!draw3) return null;
    if (draw3 === "room") { if (!cur3) return null; const r = roomRect(cur3); return [...r, r[0]]; }
    if (chain3 && cur3) return [chain3, cur3];
    return cur3 ? [cur3] : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw3, chain3, cur3, room3]);
  useEffect(() => { if (!is3d) setDraw3(null); }, [is3d]);
  useEffect(() => { setChain3(null); chain3First.current = null; setCur3(null); }, [draw3, fi]);
  useEffect(() => {
    if (draw3 !== "wall") return;
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
      if (/^[0-9]$/.test(e.key) && chain3) { e.preventDefault(); setLen3(e.key); len3Ref.current?.focus(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [draw3, chain3]);
  function renderDraw3() {
    if (!is3d || inWalk) return null;
    const segL = chain3 && cur3 ? Math.hypot(cur3.x - chain3.x, cur3.y - chain3.y) : 0;
    return (
      <div className="draw3bar">
        <button className={draw3 === "wall" ? "on" : ""} onClick={() => setDraw3(draw3 === "wall" ? null : "wall")}>✏️ Duvar çiz</button>
        <span className="rmwrap">
          <button className={draw3 === "room" ? "on" : ""} onClick={() => { if (draw3 === "room") { setDraw3(null); setRoomName3(null); setRoomMenu3(false); } else setRoomMenu3((v) => !v); }}>▭ Oda ekle ▾</button>
          {roomMenu3 && (
            <div className="rmmenu" role="menu">
              {ROOM_PRESETS.map(([n, w, d]) => (
                <button key={n} role="menuitem" onClick={() => { setRoom3({ w: String(w), d: String(d) }); setRoomName3(n === "Boş oda" ? null : n); setRoomMenu3(false); setDraw3("room"); }}>
                  {n} <em>{String(w).replace(".", ",")}×{String(d).replace(".", ",")} m</em>
                </button>
              ))}
            </div>
          )}
        </span>
        {draw3 === "wall" && (<>
          <span className="d3info">{chain3 ? <>Uzunluk: <b>{fmt(segL)} m</b></> : "Zemine tıkla: başlangıç"}</span>
          <input ref={len3Ref} className="d3len" placeholder="m yaz + Enter" value={len3} onChange={(e) => setLen3(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { commitLen3(); (e.target as HTMLInputElement).blur(); } if (e.key === "Escape") { setLen3(""); (e.target as HTMLInputElement).blur(); } }} />
          <span className="muted small">Sağ tık / Esc: zinciri bitir</span>
        </>)}
        {draw3 === "room" && (<>
          <label>En <input className="d3len" value={room3.w} onChange={(e) => setRoom3({ ...room3, w: e.target.value })} /></label>
          <label>Boy <input className="d3len" value={room3.d} onChange={(e) => setRoom3({ ...room3, d: e.target.value })} /></label>
          <span className="muted small">m · {roomName3 ? <b>{roomName3}</b> : "Oda"}: zemine tıkla, koy</span>
        </>)}
        <button onClick={furnish3} title="Bu kattaki boş odalara hazır eşya yerleştir">🛋 Bu katı eşyala</button>
        <button onClick={furnishAll3} title="Bütün katlardaki boş odalara hazır eşya yerleştir">🏠 Tüm evi eşyala</button>
        <button onClick={() => setShop3(true)} title="Eşyaları oda oda gerçek ürün, model ve fiyatla gör">🛒 Eşyaları görüntüle</button>
        <button className={dims3 ? "on" : ""} onClick={() => setDims3((v) => !v)} title="Seçili kattaki duvar uzunlukları">📏 Ölçüler</button>
        {draw3 && <button onClick={() => setDraw3(null)}>✓ Bitti</button>}
      </div>
    );
  }
  /** 3D seçim: merdiven/balkon seçilince ayarları (2D panelindeki) sağda açılır */
  /** 3D: tıklanan çit yerine giriş kapısı ekle (çit orada kesilir). key: normal | kumandalı sürgülü | kumandalı çift kanat */
  function addGateAt(pt: Pt, key: GateKey) {
    const f = fullRef.current, pl = f.plot.points;
    if (pl.length < 3) { setNote("Önce arsayı çiz."); return; }
    let best: { a: Pt; L: number; ux: number; uy: number; t: number; d: number } | null = null;
    for (let i = 0; i < pl.length; i++) {
      const a = pl[i], b = pl[(i + 1) % pl.length], L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 2) continue;
      const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
      const t = Math.max(0, Math.min(L, (pt.x - a.x) * ux + (pt.y - a.y) * uy));
      const d = Math.hypot(pt.x - (a.x + ux * t), pt.y - (a.y + uy * t));
      if (!best || d < best.d) best = { a, L, ux, uy, t, d };
    }
    if (!best) return;
    const gw = key === "normal" ? 3.6 : 3.8;
    const { a, L, ux, uy } = best;
    const t = L < gw + 0.6 ? L / 2 : Math.max(gw / 2 + 0.3, Math.min(L - gw / 2 - 0.3, best.t));
    const gx = round3(a.x + ux * t), gy = round3(a.y + uy * t), rot = round3((Math.atan2(uy, ux) * 180) / Math.PI);
    const s0 = t - gw / 2 - 0.05, s1 = t + gw / 2 + 0.05;
    const out: EnvObj[] = [];
    for (const o of f.env.objs) {
      if (!isPerimeterFence(o)) { out.push(o); continue; }
      const rr = (o.rot * Math.PI) / 180;
      const par = Math.abs(Math.cos(rr) * uy - Math.sin(rr) * ux) < 0.05;
      const perp = Math.abs((o.x - a.x) * -uy + (o.y - a.y) * ux) < 1.2;
      if (!par || !perp) { out.push(o); continue; }
      const sc = (o.x - a.x) * ux + (o.y - a.y) * uy, h0 = o.w / 2;
      const e0 = sc - h0, e1 = sc + h0;
      if (e1 <= s0 || e0 >= s1) { out.push(o); continue; }
      for (const [p0, p1] of [[e0, Math.min(e1, s0)], [Math.max(e0, s1), e1]] as [number, number][]) {
        if (p1 - p0 < 0.6) continue;
        const m = (p0 + p1) / 2;
        out.push({ ...o, id: uid(), x: round3(o.x + ux * (m - sc)), y: round3(o.y + uy * (m - sc)), w: round3(p1 - p0) });
      }
    }
    const gate: EnvObj = { id: uid(), kind: "fence", name: gateName(key, false), x: gx, y: gy, rot, w: gw, d: 0.25, h: key === "normal" ? 1.6 : 1.8, color: "#6b4a2b" };
    edit3d((ff) => ({ ...ff, env: { ...ff.env, objs: [...out, gate] } }));
    setNote(key === "normal" ? "Buraya ahşap giriş kapısı eklendi." : "Buraya kumandalı otomatik kapı eklendi. Kapıya tıklayıp 📡 Kumanda ile aç/kapat.");
  }
  function toggleGateId(id: string) {
    const g = fullRef.current.env.objs.find((q) => q.id === id);
    if (!g || !isGate(g) || gateKeyOf(g.name) === "normal") return;
    const o = gateOpen(g.name);
    edit3d((f) => ({ ...f, env: { ...f.env, objs: f.env.objs.map((q) => (q.id === id ? { ...q, name: gateName(gateKeyOf(q.name), !o) } : q)) } }));
    setNote(o ? "Kapı kumandayla kapandı." : "Kapı kumandayla açıldı.");
  }
  /* ---- özel garaj (3D boş alana sağ tık) ---- */
  const [garDlg, setGarDlg] = useState<{ x: number; y: number; w: string; d: string; h: string; roof: GarageRoof; rot: number } | null>(null);
  function openGarageDlg(pt: Pt) {
    const pl = fullRef.current.plot.points;
    let rot = 0;
    if (pl.length >= 3) { // kapı en yakın arsa kenarına baksın (ör. kumandalı kapının önüne)
      let bd = Infinity, bp: Pt = pt;
      for (let i = 0; i < pl.length; i++) {
        const a = pl[i], b = pl[(i + 1) % pl.length], L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
        const tt = Math.max(0, Math.min(1, ((pt.x - a.x) * (b.x - a.x) + (pt.y - a.y) * (b.y - a.y)) / L2));
        const q = { x: a.x + (b.x - a.x) * tt, y: a.y + (b.y - a.y) * tt }, dd = Math.hypot(q.x - pt.x, q.y - pt.y);
        if (dd < bd) { bd = dd; bp = q; }
      }
      let bs = -Infinity;
      for (const r of [0, 90, 180, 270]) { const sc = -Math.sin((r * Math.PI) / 180) * (bp.x - pt.x) + Math.cos((r * Math.PI) / 180) * (bp.y - pt.y); if (sc > bs) { bs = sc; rot = r; } }
    }
    setGarDlg({ x: round3(pt.x), y: round3(pt.y), w: "3,6", d: "6", h: "2,7", roof: "besik", rot });
  }
  function confirmGarage() {
    const g = garDlg;
    if (!g) return;
    const num = (v: string, lo: number, hi: number, def: number) => { const n = parseFloat(v.replace(",", ".")); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
    const w = round3(num(g.w, 2.5, 12, 3.6)), d = round3(num(g.d, 3, 15, 6)), h = round3(num(g.h, 2.3, 5, 2.7));
    const o = customGarageObj(g.x, g.y, g.rot, w, d, h, g.roof, uid());
    edit3d((f) => ({ ...f, env: { ...f.env, objs: [...f.env.objs, o] } }));
    setGarDlg(null);
    setNote(`Garaj eklendi (${fmt(w)} × ${fmt(d)} m). Kapısı yukarı açılan çelik kepenk. Tıklayıp ölçü ve çatıyı değiştirebilirsin.`);
  }
  const editEnv3 = (id: string, fn: (o: EnvObj) => EnvObj) => edit3d((f) => ({ ...f, env: { ...f.env, objs: f.env.objs.map((q) => (q.id === id ? fn(q) : q)) } }));
  const onPick3 = (p: Pick3 | null) => {
    setPick3(p);
    if (p && (p.k === "stair" || p.k === "balcony")) {
      if (p.floor !== fi) setFi(p.floor);
      setTool("select");
      setSel({ k: p.k, id: p.id });
    } else if (is3d) setSel(null);
  };
  const sel3Panel = is3d && !!sel && (sel.k === "stair" || sel.k === "balcony");
  /* ---------- 3D sağ tık menüsü ---------- */
  const [menu3, setMenu3] = useState<{ p: Pick3; pt: { x: number; y: number } | null; floor: number; x: number; y: number } | null>(null);
  const pick3Ref = useRef<Pick3 | null>(null);
  pick3Ref.current = pick3;
  const del3Ref = useRef<(p: Pick3) => void>(() => {});
  const esc3Ref = useRef<() => void>(() => {});
  const onMenu3 = (p: Pick3 | null, pt: { x: number; y: number; h: number } | null, floor: number, cx: number, cy: number) => {
    let q = p;
    if (pt && floor >= 0) {
      const hit = opAt(fullRef.current.floors[floor], pt.x, pt.y, pt.h);
      if (hit) q = { k: "op", id: hit.op.id, floor };
    }
    onPick3(q);
    setMenu3(q ? { p: q, pt, floor, x: Math.min(cx, window.innerWidth - 230), y: Math.min(cy, window.innerHeight - (q.k === "env" ? 380 : 260)) } : null);
  };
  const onOpMove = (floor: number, id: string, pos: number, phase: "start" | "move" | "end") => {
    if (phase === "start") { commit(fullRef.current); return; }
    if (phase === "end") return;
    setFull((f) => {
      const fl = f.floors[floor];
      const op = fl?.openings.find((o) => o.id === id);
      const w = op && fl.walls.find((q) => q.id === op.wall);
      if (!op || !w) return f;
      const np = fitOpening(fl, w, Math.round(pos / 0.05) * 0.05, op.w, op.id);
      if (np == null) return f;
      return { ...f, floors: f.floors.map((x, i) => (i === floor ? { ...x, openings: x.openings.map((o) => (o.id === id ? { ...o, pos: round3(np) } : o)) } : x)) };
    });
  };
  const patchFloor3 = (floor: number, fn: (fl: Floor) => Floor) => edit3d((f) => ({ ...f, floors: f.floors.map((x, i) => (i === floor ? fn(x) : x)) }));
  const addOp3 = (kind: "door" | "window") => {
    const m = menu3;
    setMenu3(null);
    if (!m || m.p.k !== "wall") return;
    const fl = fullRef.current.floors[m.p.floor];
    const w = fl?.walls.find((q) => q.id === (m.p as { id: string }).id);
    if (!fl || !w) return;
    const ow = kind === "door" ? 1 : 1.4;
    const at = m.pt ? alongWall(w, m.pt.x, m.pt.y).s : Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) / 2;
    const pos = fitOpening(fl, w, at, ow);
    if (pos == null) { setNote("Buraya sığmıyor: duvar kısa ya da yanında başka kapı/pencere var."); return; }
    const o: Opening = kind === "door" ? { id: uid(), wall: w.id, pos: round3(pos), w: 1, h: 2.1, sill: 0, kind: "door", shape: "rect", flip: false, hinge: false } : { id: uid(), wall: w.id, pos: round3(pos), w: 1.4, h: 1.3, sill: 0.9, kind: "window", shape: "rect", flip: false, hinge: false };
    patchFloor3(m.p.floor, (x) => ({ ...x, openings: [...x.openings, o] }));
    setPick3({ k: "op", id: o.id, floor: m.p.floor });
    setNote(kind === "door" ? "Kapı eklendi. Sol tuşla tutup duvar boyunca kaydırabilirsin." : "Pencere eklendi. Sol tuşla tutup duvar boyunca kaydırabilirsin.");
  };
  const patchOp3 = (floor: number, id: string, fn: (o: Opening) => Opening | null) =>
    patchFloor3(floor, (x) => {
      const o = x.openings.find((q) => q.id === id);
      const w = o && x.walls.find((q) => q.id === o.wall);
      if (!o || !w) return x;
      const n = fn(o);
      if (n && n.w !== o.w) {
        const p = fitOpening(x, w, n.pos, n.w, n.id);
        if (p == null) { setNote("Bu genişlik sığmıyor."); return x; }
        n.pos = round3(p);
      }
      return { ...x, openings: n ? x.openings.map((q) => (q.id === id ? n : q)) : x.openings.filter((q) => q.id !== id) };
    });
  /** kapı türü; sürgülü cam en az 2 m genişliğe açılır (sığarsa) */
  const setDoorStyle = (floor: number, id: string, st: DoorStyle) =>
    patchOp3(floor, id, (q) => {
      const n = { ...q, style: st === "wood" ? undefined : st };
      if (st === "slide" && q.w < 2) n.w = 2.4;
      if (STEEL_DOORS.includes(st) && q.w < 0.9) n.w = 1;
      if ((st === "slide" || st === "glass") && q.h < 2.1) n.h = 2.2;
      return n;
    });
  const del3 = (p: Pick3 | null) => {
    if (!p) return;
    if (p.k === "op") patchOp3(p.floor, p.id, () => null);
    else if (p.k === "wall") patchFloor3(p.floor, (x) => ({ ...x, walls: x.walls.filter((q) => q.id !== p.id), openings: x.openings.filter((o) => o.wall !== p.id) }));
    else if (p.k === "item") patchFloor3(p.floor, (x) => ({ ...x, items: x.items.filter((q) => q.id !== p.id) }));
    else if (p.k === "env") edit3d((f) => ({ ...f, env: { ...f.env, objs: f.env.objs.filter((q) => q.id !== p.id) } }));
    else if (p.k === "stair") patchFloor3(p.floor, (x) => ({ ...x, stairs: x.stairs.filter((q) => q.id !== p.id) }));
    else if (p.k === "balcony") patchFloor3(p.floor, (x) => ({ ...x, balconies: (x.balconies ?? []).filter((q) => q.id !== p.id) }));
    else if (p.k === "porch") patchFloor3(p.floor, (x) => ({ ...x, porches: (x.porches ?? []).filter((q) => q.id !== p.id) }));
    else return;
    setSel(null);
    setPick3(null);
    setMenu3(null);
  };
  del3Ref.current = del3;
  esc3Ref.current = () => { if (chain3) { setChain3(null); chain3First.current = null; } else if (draw3) setDraw3(null); else if (tool !== "select") chooseTool("select"); };
  /** dış normal: kat merkezinden uzağa bakan duvar normali */
  const outN = (x: Floor, w: Wall) => {
    const pts = x.walls.flatMap((q) => [q.a, q.b]);
    const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    let n = { x: -(w.b.y - w.a.y) / L, y: (w.b.x - w.a.x) / L };
    if (n.x * ((w.a.x + w.b.x) / 2 - cx) + n.y * ((w.a.y + w.b.y) / 2 - cy) < 0) n = { x: -n.x, y: -n.y };
    return { n, L, u: { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L } };
  };
  const same = (p: Pt, q: Pt) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;
  /** cepheyi dışarı (+) / içeri (−) it: bağlı dik duvarlar uzar/kısalır; aynı doğrultudaki komşuya ara duvar eklenir */
  const push3 = (dist: number) => {
    const m = menu3;
    setMenu3(null);
    if (!m || m.p.k !== "wall") return;
    const wid = m.p.id;
    patchFloor3(m.p.floor, (x) => {
      const w = x.walls.find((q) => q.id === wid);
      if (!w) return x;
      const { n, u } = outN(x, w);
      const d = { x: n.x * dist, y: n.y * dist };
      const na = { x: round3(w.a.x + d.x), y: round3(w.a.y + d.y) }, nb = { x: round3(w.b.x + d.x), y: round3(w.b.y + d.y) };
      const extra: Wall[] = [];
      const walls = x.walls.map((q) => {
        if (q.id === wid) return { ...q, a: na, b: nb };
        let r = q;
        for (const [old, nw] of [[w.a, na], [w.b, nb]] as const) {
          for (const end of ["a", "b"] as const) {
            if (!same(r[end], old)) continue;
            const ql = Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y) || 1;
            const par = Math.abs(((r.b.x - r.a.x) / ql) * u.y - ((r.b.y - r.a.y) / ql) * u.x) < 0.05;
            if (par) extra.push({ id: uid(), a: old, b: nw, t: w.t, color: w.color });
            else r = { ...r, [end]: nw };
          }
        }
        return r;
      });
      return { ...x, walls: [...walls, ...extra] };
    });
    setNote(dist > 0 ? "Cephe dışarı çıkarıldı (alt kattan taşarsa çıkma olur)." : "Cephe içeri alındı.");
  };
  /** giriş verandası: tıklanan duvarın dışına, ortalanmış */
  const porch3 = () => {
    const m = menu3;
    setMenu3(null);
    if (!m || m.p.k !== "wall") return;
    const wid = m.p.id;
    let newId = "";
    patchFloor3(m.p.floor, (x) => {
      const w = x.walls.find((q) => q.id === wid);
      if (!w) return x;
      const { n, L } = outN(x, w);
      const side = n.x * -(w.b.y - w.a.y) + n.y * (w.b.x - w.a.x) >= 0 ? 1 : -1;
      const df = defaultPorch();
      const pw = Math.min(df.w, L);
      const at = m.pt ? alongWall(w, m.pt.x, m.pt.y).s : L / 2;
      newId = uid();
      return { ...x, porches: [...(x.porches ?? []).filter((q) => q.wall !== wid), { id: newId, wall: wid, pos: round3(Math.max(pw / 2, Math.min(L - pw / 2, at))), side: side as 1 | -1, ...df, w: round3(pw) }] };
    });
    if ((fullRef.current.build?.plinth ?? 0) < 0.3) setNote("Veranda eklendi. Ev yerden yüksek değil; verandaya sağ tıkla → yerden yüksekliği seç (basamaklar kendiliğinden gelir).");
    else setNote("Veranda eklendi. Sağ tıkla: sütun, korkuluk, oturma alanı.");
  };
  const patchPorch = (floor: number, id: string, fn: (p: Porch) => Porch | null) =>
    patchFloor3(floor, (x) => ({ ...x, porches: (x.porches ?? []).flatMap((q) => (q.id === id ? (fn(q) ? [fn(q)!] : []) : [q])) }));
  const setPlinth = (h: number) => edit3d((f) => ({ ...f, build: { ...(f.build ?? defaultBuild()), plinth: h, plinthTex: f.build?.plinthTex ?? "stone" } }));
  /** bu duvarın dışına bitişik garaj (kapısı dışa bakar, arabalarla) */
  const garage3 = (k: GarageKind) => {
    const m = menu3;
    setMenu3(null);
    if (!m || m.p.k !== "wall") return;
    const x = fullRef.current.floors[m.p.floor];
    const w = x?.walls.find((q) => q.id === (m.p as { id: string }).id);
    if (!w) return;
    const { n } = outN(x, w);
    const { d } = garageSize(k);
    const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
    const c = { x: round3(mid.x + n.x * (w.t / 2 + d / 2 + 0.02)), y: round3(mid.y + n.y * (w.t / 2 + d / 2 + 0.02)) };
    const r = (Math.atan2(-n.x, n.y) * 180) / Math.PI;
    const rr = (r * Math.PI) / 180, cs = Math.cos(rr), sn2 = Math.sin(rr);
    const objs = garageObjs(k, 0, 0, true, uid).map((o) => ({ ...o, x: round3(c.x + o.x * cs - o.y * sn2), y: round3(c.y + o.x * sn2 + o.y * cs), rot: (((o.rot + r) % 360) + 360) % 360 }));
    edit3d((f) => ({ ...f, env: { ...f.env, objs: [...f.env.objs.filter((o) => !isGarage(o) && !(o.kind === "car" && f.env.objs.some((g) => isGarage(g) && carsInGarage(g, f.env.objs).includes(o)))), ...objs] } }));
    setNote("Garaj evin yanına eklendi (eski garaj varsa kaldırıldı).");
  };
  /** köşe balkonu: tıklanan uca en yakın köşeyi saran iki balkon */
  const cornerBal3 = () => {
    const m = menu3;
    setMenu3(null);
    if (!m || m.p.k !== "wall" || !m.pt) return;
    const wid = m.p.id;
    patchFloor3(m.p.floor, (x) => {
      const w1 = x.walls.find((q) => q.id === wid);
      if (!w1) return x;
      const { s: at, L: L1 } = alongWall(w1, m.pt!.x, m.pt!.y);
      const C = at < L1 / 2 ? w1.a : w1.b;
      const w2 = x.walls.find((q) => q.id !== wid && (same(q.a, C) || same(q.b, C)) && outN(x, q).n.x * outN(x, w1).n.x + outN(x, q).n.y * outN(x, w1).n.y < 0.3);
      if (!w2) { setNote("Bu köşede dik bir dış duvar bulamadım."); return x; }
      const df = defaultBalcony();
      const t = w1.t;
      const mk = (w: Wall, p0: number, p1: number): Balcony => {
        const { n, L } = outN(x, w);
        const atA = same(w.a, C);
        const s0 = atA ? 0 : L, dir = atA ? 1 : -1;
        const side = n.x * -(w.b.y - w.a.y) + n.y * (w.b.x - w.a.x) >= 0 ? 1 : -1;
        return { id: uid(), wall: w.id, pos: round3(s0 + (dir * (p0 + p1)) / 2), side, ...df, w: round3(p1 - p0) };
      };
      const bw = Math.min(2.4, Math.hypot(w1.b.x - w1.a.x, w1.b.y - w1.a.y) - 0.3);
      const bw2 = Math.min(2.4, Math.hypot(w2.b.x - w2.a.x, w2.b.y - w2.a.y) - 0.3);
      return { ...x, balconies: [...(x.balconies ?? []), mk(w1, -(t / 2 + df.d), bw), mk(w2, -t / 2, bw2)] };
    });
    setNote("Köşe balkonu eklendi. Kapı için duvara sağ tıkla → kapı ekle → Sürgülü cam.");
  };
  /** duvarı tıklanan noktadan ikiye böl (kapı/pencereler doğru parçaya geçer) */
  const split3 = () => {
    const m = menu3;
    setMenu3(null);
    if (!m || m.p.k !== "wall" || !m.pt) return;
    const wid = m.p.id;
    patchFloor3(m.p.floor, (x) => {
      const w = x.walls.find((q) => q.id === wid);
      if (!w) return x;
      const { s: t, L } = alongWall(w, m.pt!.x, m.pt!.y);
      const g = fullRef.current.snap > 0 ? fullRef.current.snap : 0.05;
      const sp = Math.round(t / g) * g;
      if (sp < 0.3 || sp > L - 0.3) { setNote("Duvarın ucuna çok yakın, biraz daha ortaya tıkla."); return x; }
      if (x.openings.some((o) => o.wall === wid && Math.abs(o.pos - sp) < o.w / 2)) { setNote("Kapı/pencerenin üstünden bölünmez, yanına tıkla."); return x; }
      const P = { x: round3(w.a.x + ((w.b.x - w.a.x) * sp) / L), y: round3(w.a.y + ((w.b.y - w.a.y) * sp) / L) };
      const w2 = { ...w, id: uid(), a: P };
      return { ...x, walls: x.walls.flatMap((q) => (q.id === wid ? [{ ...w, b: P }, w2] : [q])), openings: x.openings.map((o) => (o.wall === wid && o.pos > sp ? { ...o, wall: w2.id, pos: round3(o.pos - sp) } : o)) };
    });
    setNote("Duvar ikiye bölündü.");
  };
  const ROOM_QUICK = ["Salon", "Mutfak", "Salon + mutfak", "Yatak odası", "Ebeveyn yatak odası", "Çocuk odası", "Misafir odası", "Banyo", "WC", "Çalışma odası", "Yemek odası", "Kiler", "Hol", "Antre"];
  /** alana yeni oda adı ver ya da var olan odanın adını değiştir */
  const nameRoom3 = (floor: number, name: string, roomId?: string, at?: Pt) => {
    if (roomId) patchFloor3(floor, (x) => ({ ...x, rooms: x.rooms.map((q) => (q.id === roomId ? { ...q, name } : q)) }));
    else if (at) patchFloor3(floor, (x) => ({ ...x, rooms: [...x.rooms, { id: uid(), name, seed: { x: round3(at.x), y: round3(at.y) }, color: ROOM_COLORS[x.rooms.length % ROOM_COLORS.length] }] }));
    setMenu3(null);
    setNote(`Oda adı: ${name}`);
  };
  const askName = (floor: number, roomId?: string, at?: Pt, cur = "") => {
    const n = window.prompt("Oda adı:", cur);
    if (n && n.trim()) nameRoom3(floor, n.trim().slice(0, 40), roomId, at);
  };
  /** kattaki eşyasız odaları doldur */
  const furnish3 = () => {
    const fl = fullRef.current.floors[fi];
    if (!fl) return;
    const r = furnishFloor(fl, uid);
    if (!r.items.length) { setNote("Eşyalanacak boş oda bulamadım (odalara Salon, Mutfak, Yatak odası, Banyo gibi ad ver)."); return; }
    patchFloor3(fi, (x) => ({ ...x, rooms: dressRooms(x.rooms), items: [...x.items, ...r.items] }));
    setNote(`${r.rooms} oda eşyalandı (${r.items.length} eşya). Beğenmediğini sağ tıkla sil ya da sürükle.`);
  };
  /** odaya gir: o katı tepeden kesitle aç, kamerayı odaya yaklaştır */
  const enterRoom3 = (floor: number, roomId: string) => {
    const fl = fullRef.current.floors[floor];
    const room = fl?.rooms.find((q) => q.id === roomId);
    if (!fl || !room) return;
    const reg = regionAt(rasterize(fl.walls), room.seed);
    let i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1;
    if (reg) for (let j = 0; j < reg.h; j++) for (let i = 0; i < reg.w; i++) if (reg.mask[j * reg.w + i]) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
    const c = reg && i1 >= 0 ? { x: reg.x0 + ((i0 + i1 + 1) / 2) * reg.cell, y: reg.y0 + ((j0 + j1 + 1) / 2) * reg.cell } : room.seed;
    const r = reg && i1 >= 0 ? (Math.hypot(i1 - i0, j1 - j0) * reg.cell) / 2 : 3;
    const base = floorBases(fullRef.current)[floor] ?? 0;
    setFi(floor);
    setSecPos(+(base + 1.3).toFixed(2));
    setV3((v) => ({ ...v, sec: "h", floors: "upto", roof: false }));
    setCmd3({ preset: "top", n: Date.now(), focus: { x: c.x, y: c.y, h: base, r } });
    setNote(`${room.name}: yakından bakıyorsun. Bütün eve dönmek için sağdaki "Kata tepeden bak → Bütün ev".`);
  };
  /** bütün katlardaki boş odaları doldur */
  const furnishAll3 = () => {
    let rooms = 0, n = 0;
    edit3d((f) => ({ ...f, floors: f.floors.map((fl) => { const r = furnishFloor(fl, uid); rooms += r.rooms; n += r.items.length; return { ...fl, rooms: dressRooms(fl.rooms), items: [...fl.items, ...r.items] }; }) }));
    setTimeout(() => setNote(n ? `Tüm ev: ${rooms} oda eşyalandı (${n} eşya).` : "Eşyalanacak boş oda bulamadım. Önce odalara ad ver (zemine sağ tıkla)."), 0);
  };
  /** tek odayı (varsa eşyalarını silip) yeniden eşyala */
  const furnishRoom3 = (floor: number, roomId: string) => {
    const fl = fullRef.current.floors[floor];
    const room = fl?.rooms.find((q) => q.id === roomId);
    if (!fl || !room) return;
    if (!roomKind(room.name)) { setNote(`"${room.name}" için hazır düzen yok. Odaya Salon, Mutfak, Yatak odası, Çocuk odası, Banyo, WC, Çalışma gibi bir ad ver.`); return; }
    const reg = regionAt(rasterize(fl.walls), room.seed);
    const rest = fl.items.filter((it) => !inRegion(reg, it));
    const its = furnishRoom({ ...fl, items: rest }, roomId, uid);
    if (!its.length) { setNote("Bu odaya hazır eşyalar sığmadı (oda küçük ya da kapılar engelliyor)."); return; }
    patchFloor3(floor, (x) => ({ ...x, rooms: dressRooms(x.rooms.map((q) => (q.id === roomId ? { ...q, floor: undefined } : q))), items: [...rest, ...its] }));
    setNote(`${room.name}: ${its.length} eşya yerleştirildi.`);
  };
  const rot3 = (p: Pick3) => {
    if (p.k === "stair") { patchFloor3(p.floor, (x) => ({ ...x, stairs: x.stairs.map((q) => (q.id === p.id ? { ...q, rot: (q.rot + 90) % 360 } : q)) })); return; }
    if (p.k === "item") patchFloor3(p.floor, (x) => ({ ...x, items: x.items.map((q) => (q.id === p.id ? { ...q, rot: (q.rot + 90) % 360 } : q)) }));
    else if (p.k === "env") edit3d((f) => ({ ...f, env: { ...f.env, objs: f.env.objs.map((q) => (q.id === p.id ? { ...q, rot: (q.rot + 90) % 360 } : q)) } }));
  };
  useEffect(() => {
    if (!menu3) return;
    const close = (e: Event) => { if (!(e.target as HTMLElement).closest?.(".menu3")) setMenu3(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu3(null); };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", close, true); window.removeEventListener("keydown", esc); };
  }, [menu3]);
  function renderMenu3() {
    if (!menu3 || !is3d) return null;
    const p = menu3.p;
    const f = full;
    const B = (label: string, fn: () => void, cls = "") => (<button className={cls} onClick={() => { fn(); setMenu3(null); }}>{label}</button>);
    let title = "";
    let body: React.ReactNode = null;
    if (p.k === "wall") {
      title = "Duvar";
      body = (<>
        <button onClick={() => addOp3("door")}>🚪 Buraya kapı ekle</button>
        <button onClick={() => addOp3("window")}>🪟 Buraya pencere ekle</button>
        <button onClick={split3}>✂ Duvarı buradan böl</button>
        <button onClick={() => push3(0.6)}>⇱ Cepheyi 60 cm dışarı çıkar</button>
        <button onClick={() => push3(-0.6)}>⇲ Cepheyi 60 cm içeri al</button>
        {p.floor > 0 && <button onClick={cornerBal3}>🏞 Bu köşeye köşe balkonu</button>}
        {p.floor === 0 && <button onClick={porch3}>🏡 Buraya giriş verandası (sütunlu)</button>}
        {p.floor === 0 && <button onClick={() => garage3("g1")}>🚗 Buraya bitişik garaj (1 araç)</button>}
        {p.floor === 0 && <button onClick={() => garage3("g2")}>🚗🚗 Buraya bitişik garaj (2 araç)</button>}
        {B("🎨 Renk / kaplama (sağ panel)", () => setPanel(true))}
        {B("🗑 Duvarı sil", () => del3(p), "danger")}
      </>);
    } else if (p.k === "op") {
      const o = f.floors[p.floor]?.openings.find((q) => q.id === p.id);
      if (!o) return null;
      title = o.kind === "door" ? "Kapı" : "Pencere";
      body = (<>
        {o.kind === "window" && B("🏠 Bu kattaki tüm pencereler bu tür olsun", () => patchFloor3(p.floor, (x) => ({ ...x, openings: x.openings.map((q) => (q.kind === "window" ? { ...q, style: o.style } : q)) })))}
        {o.kind === "window" && B("↔ Boydan boya cam (duvarın tamamı)", () => patchFloor3(p.floor, (x) => { const wl = x.walls.find((w) => w.id === o.wall); if (!wl) return x; const L = Math.hypot(wl.b.x - wl.a.x, wl.b.y - wl.a.y); return { ...x, openings: x.openings.map((q) => (q.id === o.id ? { ...q, w: round3(L), pos: round3(L / 2) } : q)) }; }))}
        {o.kind === "window" && B("↕ Yerden tavana cam", () => patchFloor3(p.floor, (x) => ({ ...x, openings: x.openings.map((q) => (q.id === o.id ? { ...q, sill: 0.05, h: round3(Math.max(1, (x.height ?? 2.6) - 0.3)) } : q)) })))}
        {B("⬌ Genişlet (+10 cm)", () => patchOp3(p.floor, p.id, (q) => ({ ...q, w: round3(Math.min(12, q.w + 0.1)) })))}
        {B("⬍ Daralt (−10 cm)", () => patchOp3(p.floor, p.id, (q) => ({ ...q, w: round3(Math.max(0.4, q.w - 0.1)) })))}
        {o.kind === "door" && (<div className="m3styles">
          {DOOR_STYLES.map(({ k, l }) => (
            <button key={k} className={(o.style ?? "wood") === k ? "on" : ""} onClick={() => { setDoorStyle(p.floor, p.id, k); setMenu3(null); }}>{l}</button>
          ))}
        </div>)}
        {o.kind === "window" && (<div className="m3styles">
          {WIN_STYLES.map(({ k, l }) => (
            <button key={l} className={o.style === k ? "on" : ""} onClick={() => { patchOp3(p.floor, p.id, (q) => ({ ...q, style: k })); setMenu3(null); }}>{l}</button>
          ))}
        </div>)}
        {o.kind === "door" && B("↺ Açılış yönünü çevir", () => patchOp3(p.floor, p.id, (q) => ({ ...q, flip: !q.flip })))}
        {o.kind === "door" && B("⇆ Menteşe tarafını değiştir", () => patchOp3(p.floor, p.id, (q) => ({ ...q, hinge: !q.hinge })))}
        {B(o.kind === "door" ? "🪟 Pencereye çevir" : "🚪 Kapıya çevir", () => patchOp3(p.floor, p.id, (q) => (q.kind === "door" ? { ...q, kind: "window", h: 1.3, sill: 0.9 } : { ...q, kind: "door", h: 2.1, sill: 0 })))}
        {B("⚙ Diğer ayarlar (sağ panel)", () => setPanel(true))}
        {B("🗑 Sil", () => del3(p), "danger")}
        <div className="muted small">Sol tuşla tutup duvar boyunca kaydır.</div>
      </>);
    } else if (p.k === "land") {
      title = "Boş arsa";
      body = (<>
        {B("🚗 Buraya garaj ekle…", () => openGarageDlg({ x: p.x, y: p.y }))}
        <div className="muted small">Ölçüyü, çatı tipini ve kapı yönünü seçersin. Kapı: yukarı açılan çelik kepenk.</div>
      </>);
    } else if (p.k === "item" || p.k === "env") {
      title = p.k === "item" ? f.floors[p.floor]?.items.find((q) => q.id === p.id)?.name ?? "Eşya" : f.env.objs.find((q) => q.id === p.id)?.name ?? "Nesne";
      const eo = p.k === "env" ? f.env.objs.find((q) => q.id === p.id) : undefined;
      const mp = menu3.pt;
      body = (<>
        {eo && isPerimeterFence(eo) && mp && (<>
          <div className="m3lbl">Buraya arsa giriş kapısı ekle</div>
          {B("🚪 Ahşap kapı", () => addGateAt(mp, "normal"))}
          {B("📡 Kumandalı otomatik · sürgülü", () => addGateAt(mp, "surgulu"))}
          {B("📡 Kumandalı otomatik · çift kanat", () => addGateAt(mp, "cift"))}
        </>)}
        {eo && isGate(eo) && gateKeyOf(eo.name) !== "normal" && B(gateOpen(eo.name) ? "📡 Kumanda: kapıyı kapat" : "📡 Kumanda: kapıyı aç", () => toggleGateId(eo.id))}
        {eo && isCustomGarage(eo) && B(customGarageOpen(eo.name) ? "⬇ Kepenği kapat" : "⬆ Kepenği yukarı aç", () => editEnv3(eo.id, (q) => ({ ...q, name: customGarageName(customGarageRoof(q.name), !customGarageOpen(q.name)) })))}
        {eo && isCustomGarage(eo) && B("📐 Ölçü / çatı (sağ panel)", () => setPanel(true))}
        {B("↻ 90° döndür", () => rot3(p))}
        {B("🎨 Renk (sağ panel)", () => setPanel(true))}
        {B("🗑 Sil", () => del3(p), "danger")}
        <div className="muted small">Sol tuşla tutup sürükleyerek taşı.</div>
      </>);
    } else if (p.k === "porch") {
      const po = f.floors[p.floor]?.porches?.find((q) => q.id === p.id);
      if (!po) return null;
      const pl = f.build?.plinth ?? 0;
      title = "Giriş verandası";
      body = (<>
        <div className="m3lbl">Sütun</div>
        <div className="m3styles m3four">{[0, 2, 3, 4].map((n) => (<button key={n} className={po.cols === n ? "on" : ""} onClick={() => patchPorch(p.floor, p.id, (q) => ({ ...q, cols: n }))}>{n === 0 ? "Yok (açık)" : n + " sütun"}</button>))}</div>
        <div className="m3lbl">Ev yerden yükseklik</div>
        <div className="m3styles m3four">{[0, 0.45, 0.9, 1.2].map((h) => (<button key={h} className={Math.abs(pl - h) < 0.02 ? "on" : ""} onClick={() => setPlinth(h)}>{h === 0 ? "Yok" : Math.round(h * 100) + " cm"}</button>))}</div>
        <div className="m3lbl">Korkuluk</div>
        <div className="m3styles">{([["x", "✕ Çapraz (X)"], ["bars", "▥ Dikey çıta"], ["none", "Yok"]] as const).map(([k, l]) => (<button key={k} className={po.rail === k ? "on" : ""} onClick={() => patchPorch(p.floor, p.id, (q) => ({ ...q, rail: k }))}>{l}</button>))}</div>
        <button onClick={() => patchPorch(p.floor, p.id, (q) => ({ ...q, seat: !q.seat }))}>{po.seat ? "🪑 Oturma alanını kaldır" : "🪑 Oturma alanı ekle"}</button>
        <button onClick={() => patchPorch(p.floor, p.id, (q) => ({ ...q, steps: q.steps === "front" ? "side" : "front" }))}>🪜 Basamak: {po.steps === "front" ? "ortada → yana al" : "yanda → ortaya al"}</button>
        <button onClick={() => patchPorch(p.floor, p.id, (q) => ({ ...q, w: round3(q.w + 1) }))}>⬌ 1 m genişlet</button>
        <button onClick={() => patchPorch(p.floor, p.id, (q) => ({ ...q, w: round3(Math.max(2, q.w - 1)) }))}>⬌ 1 m daralt</button>
        <button onClick={() => patchPorch(p.floor, p.id, (q) => ({ ...q, d: round3(q.d >= 3.4 ? 1.8 : q.d + 0.8) }))}>↕ Derinlik: {fmt(po.d)} m (değiştir)</button>
        {B("🗑 Verandayı sil", () => patchPorch(p.floor, p.id, () => null), "danger")}
      </>);
    } else if (p.k === "stair" || p.k === "balcony") {
      title = p.k === "stair" ? "Merdiven" : "Balkon";
      body = (<>
        {p.k === "balcony" && (<div className="m3styles">
          {BALCONY_RAILS.map(([k, l]) => (
            <button key={k} className={(f.floors[p.floor]?.balconies ?? []).find((q) => q.id === p.id)?.rail === k ? "on" : ""} onClick={() => { patchFloor3(p.floor, (x) => ({ ...x, balconies: (x.balconies ?? []).map((q) => (q.id === p.id ? { ...q, rail: k } : q)) })); setMenu3(null); }}>{l}</button>
          ))}
        </div>)}
        {p.k === "stair" && B("↻ 90° döndür", () => rot3(p))}
        {B("⚙ Ayarlar (sağ panel)", () => setPanel(true))}
        {B("🗑 Sil", () => del3(p), "danger")}
      </>);
    } else if (p.k === "room") {
      title = f.floors[p.floor]?.rooms.find((q) => q.id === p.id)?.name ?? "Oda";
      const rn = f.floors[p.floor]?.rooms.find((q) => q.id === p.id)?.name ?? "";
      body = (<>
        {B("🔍 Odaya gir (yakından bak)", () => enterRoom3(p.floor, p.id))}
        {B("🛋 Bu odayı eşyala", () => furnishRoom3(p.floor, p.id))}
        <div className="m3names">{ROOM_QUICK.map((n) => (<button key={n} className={rn === n ? "on" : ""} onClick={() => nameRoom3(p.floor, n, p.id)}>{n}</button>))}</div>
        <button onClick={() => askName(p.floor, p.id, undefined, rn)}>✏️ Başka ad yaz…</button>
        {B("🎨 Zemin / renk (sağ panel)", () => setPanel(true))}
      </>);
    } else if (p.k === "area") {
      title = "Adsız alan — ad ver";
      body = (<>
        <div className="m3names">{ROOM_QUICK.map((n) => (<button key={n} onClick={() => nameRoom3(p.floor, n, undefined, { x: p.x, y: p.y })}>{n}</button>))}</div>
        <button onClick={() => askName(p.floor, undefined, { x: p.x, y: p.y })}>✏️ Başka ad yaz…</button>
      </>);
    } else if (p.k === "roof") {
      title = "Çatı";
      body = B("🎨 Çatı ayarları (sağ panel)", () => setPanel(true));
    }
    return (<div className="menu3" style={{ left: menu3.x, top: menu3.y }} onContextMenu={(e) => e.preventDefault()}><b>{title}</b>{body}</div>);
  }
  function enterWalk(roomId: string) {
    const f = fullRef.current;
    const i = fiRef.current;
    const fl = f.floors[i];
    let id2 = roomId;
    if (id2 === "center" && fl.rooms.length) id2 = fl.rooms[0].id;
    let x = 0;
    let y = 0;
    let ok = false;
    if (id2 !== "center") {
      const r = fl.rooms.find((q) => q.id === id2);
      const reg = r ? regionAt(rasterize(fl.walls), r.seed) : null;
      if (r && reg && !reg.open) {
        const c = { x: reg.cx, y: reg.cy };
        const q = inRegion(reg, c) ? c : r.seed;
        x = q.x;
        y = q.y;
        ok = true;
      }
    }
    if (!ok) {
      const pts = fl.walls.flatMap((w) => [w.a, w.b]);
      const src = pts.length ? pts : f.plot.points;
      if (src.length) {
        x = (Math.min(...src.map((q) => q.x)) + Math.max(...src.map((q) => q.x))) / 2;
        y = (Math.min(...src.map((q) => q.y)) + Math.max(...src.map((q) => q.y))) / 2;
      }
    }
    setPick3(null);
    setWalk({ x, y, floor: i, yaw: 0 });
  }
  useEffect(() => {
    if (walk && walk.floor !== fi) enterWalk("center");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fi]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      const s0 = fullRef.current.env.sun;
      let h = s0.hour + 0.1;
      if (h > 21) h = 5;
      setFull({ ...fullRef.current, env: { ...fullRef.current.env, sun: { ...s0, hour: Math.round(h * 100) / 100 } } });
    }, 150);
    return () => clearInterval(t);
  }, [playing]);
  const selEnv = sel?.k === "env" ? env.objs.find((q) => q.id === sel.id) : undefined;
  const setFin = (p: Partial<Finish>) => apply({ ...dataRef.current, fin: { ...dataRef.current.fin, ...p } });
  const patchRoom = (id: string, f: (r: Room) => Room) => apply({ ...dataRef.current, rooms: dataRef.current.rooms.map((r) => (r.id === id ? f(r) : r)) });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT") return;
      if (e.key === "Escape" && fsRef.current) { setFs(null); return; }
      if (is3dRef.current) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
        else if (e.key === "Delete" && pick3Ref.current) del3Ref.current(pick3Ref.current);
        else if (e.key === "Escape") esc3Ref.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && multiRef.current) {
        deleteMulti();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selRef.current) {
        deleteSel();
      } else if (toolRef.current === "poly" && polyRef.current && (e.key === "Enter" || e.key === "Escape")) {
        if (e.key === "Enter") finishPoly(); else { setPoly(null); setHover(null); setNote("Şekil iptal edildi."); }
      } else if (toolRef.current === "wall" && chainRef.current && /^[0-9.,]$/.test(e.key) && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        openLenDraw(e.key);
      } else if (e.key === "Escape" && fsRef.current) {
        setFs(null);
      } else if (e.key === "Escape") {
        setLenEdit(null);
        setSel(null);
        setChain(null);
        chainFirst.current = null;
        if (envPickRef.current) setEnvPick(null);
        else if (pickRef.current) setPick(null);
        else setTool("select");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo, redo]);

  // ---------- panel ----------
  const nP = plot.points.length;
  const stat = conflict ? "Karar bekliyor" : saved === "saving" ? "Kaydediliyor…" : saved === "error" ? "Kaydedilemedi!" : "Kaydedildi ✓";
  const selWall = sel?.k === "wall" ? walls.find((w) => w.id === sel.id) : undefined;
  const selOp = sel?.k === "op" ? openings.find((o) => o.id === sel.id) : undefined;
  const selOpWall = selOp ? walls.find((w) => w.id === selOp.wall) : undefined;
  const selRoom = sel?.k === "room" ? rooms.find((r) => r.id === sel.id) : undefined;
  const selItem = sel?.k === "item" ? items.find((q) => q.id === sel.id) : undefined;
  const selBal = sel?.k === "balcony" ? (data.balconies ?? []).find((q) => q.id === sel.id) : undefined;
  const selStair = sel?.k === "stair" ? stairs.find((q) => q.id === sel.id) : undefined;
  const totalRoomArea = rooms.reduce((s, r) => {
    const reg = regions.get(r.id);
    return s + (reg && !reg.open ? reg.area : 0);
  }, 0);

  function hint() {
    if (!is3d && simple && tool === "select" && (!sel || sel.k === "room")) return "Odaya tıkla: ölçüsünü yaz. Odayı tutup sürükle: taşı ya da başka odayla yer değiştir. Alttan şekil çiz.";
    if (tool === "plot") {
      if (plot.closed) return "Arsa köşelerini sürükle, kenarın altındaki + ile yeni köşe ekle.";
      return nP === 0
        ? "Arsanın köşelerine sırayla dokun. Fare tekerleği ile yakınlaş."
        : nP < 3
        ? "Köşe eklemeye devam et."
        : "İlk (turuncu) noktaya dokun ya da “Arsayı tamamla”.";
    }
    return TOOL_HINT[tool];
  }

  // Sağ paneldeki bütün başlıklar ve çevre/peyzaj satırları: ok ile açılır/kapanır (varsayılan kapalı; kapalıyken seçili değer yanında görünür)
  const foldState = useRef<Record<string, boolean>>({});
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".editor .side");
    if (!root) return;
    const apply = () => {
      const kids = Array.from(root.children) as HTMLElement[];
      const heads = kids.filter((el) => el.tagName === "H4" && !el.textContent?.startsWith("Seçilen"));
      const few = heads.length <= 2; // az bölümlü panelde hepsi açık
      let cur: HTMLElement | null = null;
      for (const el of kids) {
        if (heads.includes(el)) {
          cur = el;
          const key = "h:" + (el.textContent ?? "");
          if (foldState.current[key] === undefined) foldState.current[key] = !few;
          el.classList.add("foldh");
          el.classList.toggle("closed", foldState.current[key]);
          el.setAttribute("role", "button");
          continue;
        }
        if (el.tagName === "H4" || el.tagName === "H3") { cur = null; el.classList.remove("fold-hide"); continue; }
        el.classList.toggle("fold-hide", !!cur && foldState.current["h:" + (cur.textContent ?? "")] === true && !el.classList.contains("danger") && !el.classList.contains("keep"));
      }
      // çevre / peyzaj satırları (outrow)
      for (const row of Array.from(root.querySelectorAll<HTMLElement>(".outrow"))) {
        const bt = row.querySelector<HTMLElement>(":scope > b");
        if (!bt) continue;
        const title = Array.from(bt.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
        const key = "r:" + title;
        if (foldState.current[key] === undefined) foldState.current[key] = true;
        row.classList.add("foldr");
        row.classList.toggle("closed", foldState.current[key]);
        const vals = Array.from(row.querySelectorAll<HTMLElement>("button.on")).map((q) => q.textContent?.trim()).filter(Boolean);
        let fv = bt.querySelector<HTMLElement>(".fval");
        if (!fv) { fv = document.createElement("span"); fv.className = "fval"; bt.appendChild(fv); }
        fv.textContent = foldState.current[key] ? vals.join(", ") : "";
      }
    };
    apply();
    const mo = new MutationObserver(() => { mo.disconnect(); apply(); mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] }); });
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    const click = (e: Event) => {
      const t = e.target as HTMLElement;
      const h = t.closest("h4.foldh") as HTMLElement | null;
      if (h && h.parentElement === root) {
        const key = "h:" + (h.textContent ?? "");
        foldState.current[key] = !foldState.current[key];
        apply();
        return;
      }
      const bt = t.closest(".outrow.foldr > b") as HTMLElement | null;
      if (bt) {
        const title = Array.from(bt.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
        foldState.current["r:" + title] = !foldState.current["r:" + title];
        apply();
      }
    };
    root.addEventListener("click", click);
    return () => { mo.disconnect(); root.removeEventListener("click", click); };
  });
  const GROUPS: [string, string, Tool[]][] = [
    ["ciz", "✏️ Çiz", is3d ? ["wall", "door", "window", "room"] : ["plot", "wall", "rect", "poly", "trim", "door", "window", "room"]],
    ["yer", "🪑 Yerleştir", ["furn", "env", "stair", "xstair", "balcony"]],
    ["yapi", "🏠 Yapı", ["build", "roof"]],
  ];
  const [grp, setGrp] = useState<string | null>(null);
  const leave3d = () => { setIs3d(false); setSel(null); setChain(null); setWalk(null); setPick3(null); setPlaying(false); };
  const toolGrp = GROUPS.find((g) => g[2].includes(tool))?.[0] ?? null;
  const curGrp = grp ?? toolGrp;
  useEffect(() => { setGrp(null); }, [tool]);
  const modes: [Tool, string][] = [
    ["select", "Seç"],
    ["plot", "Arsa"],
    ["wall", "Duvar"],
    ["rect", "▭ Dikdörtgen"],
    ["poly", "⬠ Şekil çiz"],
    ["trim", "✂ Kırp"],
    ["door", "Kapı"],
    ["window", "Pencere"],
    ["room", "Oda"],
    ["furn", "Eşya"],
    ["env", "Çevre"],
    ["stair", "Merdiven"],
    ["xstair", "Dış merdiven"],
    ["balcony", "Balkon"],
    ["build", "Yapı"],
    ["roof", "Çatı"],
  ];

  return (
    <div className="editor">
      <div className="bar">
        <button onClick={goBack} disabled={leaving}>{leaving ? "Kaydediliyor…" : "← Evlerim"}</button>
        <input className="nm" value={name} onChange={(e) => setName(e.target.value)} aria-label="Ev adı" />
        {onWizard && <button className="wizb" onClick={async () => { if (!window.confirm("Sihirbaza dönüp evi güncellersen, editörde elle yaptığın değişiklikler silinir (eski hâli 💾 Yedek'te kalır). Devam edilsin mi?")) return; if (dirty.current) await putNow(); onWizard(); }} title="Sihirbaz ekranına dön, planı ve görünümü değiştir">🧙<span className="lg"> Sihirbaza dön</span></button>}
        <span className={"stat " + saved}><span className="lg">{stat}</span><span className="sm">{saved === "saving" ? "…" : saved === "error" ? "⚠️" : "✓"}</span></span>
        <button className="fam" onClick={() => setShowFam(true)} title="Aile görüşleri ve notları">💬<span className="lg"> Aile</span>{votes.length > 0 && <span className="cnt">{votes.length}</span>}</button>
        <button className="bak" onClick={() => setShowBak(true)} title="Yedek ve sürüm geçmişi">💾<span className="lg"> Yedek</span></button>
        <span className="ver">Köy Evi Tasarım {VERSION}</span>
      </div>
      {conflict && (
        <div className="conflict" role="alert">
          <b>⚠️ Bu evi {conflict.by || "başka biri"} az önce değiştirdi.</b> Senin son değişikliklerin kaydedilmedi; ne yapalım?
          <div className="cbtns">
            <button onClick={() => reloadServer(`${conflict.by || "Öbür"} hâli açıldı.`)}>Onun hâlini aç</button>
            <button onClick={saveMineAsCopy}>Benimkini ayrı kopya kaydet</button>
            <button className="danger" onClick={overwriteMine}>Benimkiyle üzerine yaz</button>
          </div>
        </div>
      )}
      {shop3 && <ShopPanel full={fullRef.current} onClose={() => setShop3(false)} />}
      {guide3 && (
        <div className="modal" role="dialog" aria-label="3D rehber" onClick={(e) => e.target === e.currentTarget && setGuide3(false)}>
          <div className="mcard g3card">
            <div className="mhead"><b>📘 3D'de ev tasarımı — kısa rehber</b><button className="ghost" onClick={() => setGuide3(false)} aria-label="Kapat">✕</button></div>
            <ol className="g3list">
              <li><b>Başla:</b> Evlerim → <b>⚡ Hızlı ev</b>: şekil, yan yapı, görünüm, çatı, çit seç → <b>Evi oluştur</b>. Ev bizim arsaya yerleşik, odalar adlı ve eşyalı gelir.</li>
              <li><b>Dön, bak:</b> sol tuşla sürükle = döndür · sağ tuşla sürükle = kaydır · tekerlek = yaklaş. Üstte <b>Köşe / Ön / Yan / Üst</b>.</li>
              <li><b>İçini gör:</b> sağda <b>Kata tepeden bak → Zemin kat / 1. kat</b>. Odaya sağ tık → <b>🔍 Odaya gir</b>.</li>
              <li><b>Duvar:</b> sağ tık → kapı / pencere ekle, duvarı böl, cepheyi dışarı çıkar, köşe balkonu, bitişik garaj, sil.</li>
              <li><b>Kapı, pencere:</b> sol tuşla tutup duvar boyunca kaydır · sağ tık → tür (çelik, sürgülü cam, kepenkli…), genişlik.</li>
              <li><b>Oda:</b> zemine sağ tık → adını seç (Salon, Mutfak…) · <b>Bu odayı eşyala</b>. Sol altta <b>Tüm evi eşyala</b>.</li>
              <li><b>Yeni duvar / oda:</b> sol altta <b>✏️ Duvar çiz</b> (tıkla, tıkla; rakam yazıp Enter = tam ölçü) veya <b>▭ Oda ekle</b> (en × boy).</li>
              <li><b>Eşya, çevre, merdiven, balkon:</b> üstte <b>Yerleştir</b> → listeden seç → 3D zemine tıkla. Tut-sürükle ile taşı.</li>
              <li><b>Görünüm:</b> sağda <b>Malzeme ve renkler</b> → hazır cephe stili tek tıkla. Çatı: <b>Yapı → Çatı</b>.</li>
              <li><b>Geri al:</b> Ctrl+Z · ileri: Ctrl+Y · seçileni sil: Delete · iptal: Esc.</li>
              <li><b>Alternatif:</b> Evlerim'de <b>📋 Alternatif kopyala</b>, sonra iki-dört evi seçip <b>⚖️ Karşılaştır</b>. Aile puanı: üstte <b>💬 Aile</b>.</li>
            </ol>
          </div>
        </div>
      )}
      {showFam && (
        <div className="modal" role="dialog" aria-label="Aile görüşleri" onClick={(e) => e.target === e.currentTarget && setShowFam(false)}>
          <div className="mcard fambox">
            <div className="mhead"><b>💬 Aile görüşleri</b><button className="ghost" onClick={() => setShowFam(false)} aria-label="Kapat">✕</button></div>
            <p className="muted small" style={{ margin: 0 }}>{name} · Herkes kendi adıyla puan ve not bırakır; evin çizimi değişmez.</p>
            <FamilyVotes id={id} votes={votes} onVotes={setVotes} />
          </div>
        </div>
      )}

      <div className="toprow2">
      <div className="tools floors">
        {full.floors.map((fl, i) => (
          <button key={fl.id} className={fi === i ? "on" : ""} onClick={() => chooseFloor(i)}>
            {fl.name}
          </button>
        ))}
        {is3d && !inWalk && (<button className={"inbtn" + (inside3 ? " on" : "")} onClick={() => viewInside(!inside3)} title="Seçili katın içini tepeden gör / bütün eve dön">{inside3 ? "🏠 Dışarıdan bak" : "🔍 İçini gör"}</button>)}
        <span className="kataddw"><button className="add" onClick={() => setKatMenu((v) => !v)}>+ Kat</button>
          {katMenu && (<div className="katmenu" onMouseLeave={() => setKatMenu(false)}>
            <button onClick={() => { setKatMenu(false); addFloor("outer"); }}>🧱 Dış duvarları kopyala <small>(önerilen)</small></button>
            <button onClick={() => { setKatMenu(false); addFloor("all"); }}>📋 Alt katın aynısı (tüm duvarlar)</button>
            <button onClick={() => { setKatMenu(false); addFloor("empty"); }}>⬜ Boş kat</button>
          </div>)}</span>
        {is3d && (
          <button className="v3btn on to2d" onClick={() => { setIs3d(false); setSel(null); setChain(null); setWalk(null); setPick3(null); setPlaying(false); }} title="2D planda odaları seç, ölçüsünü değiştir, taşı; sonra 3D'ye dönünce farkı gör">
            ✏️ <span className="lg">2D planı düzenle</span><span className="sm">2D</span>
          </button>
        )}
        {!is3d && <button className={"v3btn live" + (live3 ? " on" : "")} style={{ marginLeft: "auto" }} onClick={() => setLive3((v) => !v)} aria-pressed={live3} title="Çizerken yanda canlı 3D göster"><span>◫ <span className="lg">Yan 3D</span><span className="sm">Yan</span></span></button>}
        <button className="v3btn rep" onClick={() => setShowRep(true)}>📋 Rapor</button>
        <span className="helpwrap">
          <button className="v3btn gd tourbtn" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHelpPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) }); setHelpMenu((v) => !v); }} aria-expanded={helpMenu} title="Yardım: demo ve adım adım izle">🎬</button>
          {helpMenu && (
            <div className="helpmenu" role="menu" style={{ top: helpPos.top, right: helpPos.right }}>
              <button role="menuitem" onClick={() => { setHelpMenu(false); setGuide3(true); }}>📘 3D'de nasıl kullanılır? (kısa rehber)</button>
              <button role="menuitem" onClick={() => { setHelpMenu(false); setTourOpen(true); setIs3d(false); }}>🎬 Eski 2D demo</button>
              <button role="menuitem" className="replaybtn" onClick={() => { setHelpMenu(false); setReplayOpen(true); }}>🎞️ Bu evi adım adım izle</button>
            </div>
          )}
        </span>
      </div>
      {!is3d && simple ? (
      <div className="tools modes groups simplebar">
        <span className="muted small">✏️ Sade 2D · odaya tıkla: ölçü yaz · tut-sürükle: taşı</span>
        <button onClick={() => { setSimple(false); chooseTool("select"); }} title="Kapı, pencere, eşya, arsa, merdiven, çatı… tüm araçlar">⋯ Tüm araçlar</button>
      </div>
      ) : (
      <div className="tools modes groups">
        {!is3d && <button className="simpbtn" onClick={() => { setSimple(true); setGrp(null); chooseTool("select"); }} title="Sade 2D: sadece oda ve şekil">◻ Sade 2D</button>}
        <button className={tool === "select" && !draw3 && !boxSel ? "on" : ""} onClick={() => { chooseTool("select"); setDraw3(null); setGrp(null); setBoxSel(false); }}>Seç</button>
        {!is3d && <button className={boxSel && tool === "select" ? "on" : ""} title="Fareyi basılı tutup sürükle: kutunun içindeki duvar, eşya ve köşeler seçilir" onClick={() => { chooseTool("select"); setDraw3(null); setGrp(null); setBoxSel((v) => !v); }}>⬚ Kutuyla seç</button>}
        {GROUPS.map(([g, l, ts]) => (
          <button key={g} className={"grp" + (curGrp === g ? " on" : "") + (guideTool && ts.includes(guideTool as Tool) && curGrp !== g ? " glow" : "")} aria-expanded={curGrp === g} onClick={() => setGrp(curGrp === g ? null : g)}>
            {l} {curGrp === g ? "▴" : "▾"}
          </button>
        ))}
      </div>
      )}
      </div>
      {curGrp && !(simple && !is3d) && (
        <div className="tools modes subtools">
          {GROUPS.find((x) => x[0] === curGrp)![2].map((t) => (
            <button key={t} className={(tool === t || (is3d && ((t === "wall" && draw3 === "wall") || (t === "room" && draw3 === "room"))) ? "on" : "") + (guideTool === t && tool !== t ? " glow" : "")} onClick={() => pickTool3(t)}>
              {modes.find((m) => m[0] === t)![1]}
            </button>
          ))}
        </div>
      )}
      {!is3d && (<>
      <div className="tools">
        <button onClick={undo} disabled={!past.current.length}>↶ Geri al</button>
        <button onClick={redo} disabled={!future.current.length}>↷ İleri al</button>
        <label className="snap">
          <span className="lbl">Izgara</span>
          <select value={data.snap} onChange={(e) => apply({ ...data, snap: parseFloat(e.target.value) })}>
            <option value={0}>Kapalı</option>
            <option value={0.05}>5 cm</option>
            <option value={0.1}>10 cm</option>
            <option value={0.25}>25 cm</option>
            <option value={0.5}>50 cm</option>
            <option value={1}>1 m</option>
          </select>
        </label>
        <button onClick={() => fit()}>Sığdır</button>
        <button className="onlym" onClick={() => setPanel((v) => !v)}>
          {panel ? "Panel ▾" : "Panel ▴"}
        </button>
      </div>
      </>)}

      {!is3d && !simple && (
        <Guide
          full={full}
          is3d={is3d}
          tool={tool}
          onHint={setGuideTool}
          forceOpen={guideOpen}
          onForceDone={() => setGuideOpen(false)}
          onAct={(a) => {
            if (a === "3d") setIs3d(true);
            else if (a === "report") setShowRep(true);
            else pickTool3(a as Tool);
          }}
        />
      )}
      {replayOpen && <Replay full={full} name={name} onClose={() => setReplayOpen(false)} />}
      {tourOpen && <Tour onClose={() => setTourOpen(false)} onStep={(t) => { setIs3d(false); setShowRep(false); if (t) chooseTool(t as Tool); }} onDemo={(k) => { const m = applyDemo(k); window.setTimeout(() => fit(), 80); return m; }} />}
      {showBak && (
        <Backup
          id={id}
          name={name}
          full={full}
          flush={async () => {
            if (dirty.current) await putNow();
          }}
          onRestore={(d, at) => {
            if (at) base.current = at; // sunucudaki geri yüklenmiş sürüm artık esas
            past.current.push(full);
            future.current = [];
            const nd = normalizeFull(d);
            setFull(nd);
            setSel(null);
            setFi((i) => Math.min(i, nd.floors.length - 1));
          }}
          onClose={() => setShowBak(false)}
        />
      )}
      {showRep && <Report full={full} name={name} onClose={() => setShowRep(false)} onPrices={(pr, c) => setFull((f) => ({ ...f, prices: pr, cur: c }))} />}
      <div className={"stage" + (fs ? " fs fs-" + fs : "")} onPointerDownCapture={stageDownCap} onPointerMoveCapture={stageMoveCap} onPointerUpCapture={stageUpCap}>
        {is3d && !fs && !walk && <button className="fsbtn m3" onClick={() => setFs("main3d")} aria-label="3D görünümü tam ekran yap">⤢ Büyüt</button>}
        {fs && <button className="fsback" onClick={() => setFs(null)} aria-label="Tam ekrandan çık">⤡ Geri dön</button>}
        {renderMenu3()}
        {garDlg && is3d && (
          <div className="gdlg" onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
            <b>🚗 Garaj ekle</b>
            <div className="gdrow">
              <label>En (m)<input inputMode="decimal" value={garDlg.w} onChange={(e) => setGarDlg({ ...garDlg, w: e.target.value })} onFocus={(e) => e.currentTarget.select()} /></label>
              <label>Derinlik (m)<input inputMode="decimal" value={garDlg.d} onChange={(e) => setGarDlg({ ...garDlg, d: e.target.value })} onFocus={(e) => e.currentTarget.select()} /></label>
              <label>Yükseklik (m)<input inputMode="decimal" value={garDlg.h} onChange={(e) => setGarDlg({ ...garDlg, h: e.target.value })} onFocus={(e) => e.currentTarget.select()} /></label>
            </div>
            <div className="m3lbl">Çatı tipi</div>
            <div className="chips seg">{GARAGE_ROOFS.map((r) => (<button key={r.key} className={garDlg.roof === r.key ? "on" : ""} onClick={() => setGarDlg({ ...garDlg, roof: r.key })}>{r.label}</button>))}</div>
            <div className="m3lbl">Kapı (kepenk) hangi yöne baksın</div>
            <div className="chips seg">{([[0, "⬇ Güney"], [180, "⬆ Kuzey"], [270, "➡ Doğu"], [90, "⬅ Batı"]] as [number, string][]).map(([r, l]) => (<button key={r} className={garDlg.rot === r ? "on" : ""} onClick={() => setGarDlg({ ...garDlg, rot: r })}>{l}</button>))}</div>
            <div className="muted small">Kapı: yukarı açılan çelik kepenk.</div>
            <div className="row"><button className="primary" onClick={confirmGarage}>✓ Garajı ekle</button><button onClick={() => setGarDlg(null)}>Vazgeç</button></div>
          </div>
        )}
        {renderDraw3()}
        {is3d && note && <div className={"toast3" + (draw3 ? " up" : "")}>{note}</div>}
        {is3d && cmpAsk && cmpBase && !cmpOpen && (
          <div className="cmpban c3" onPointerDown={(e) => e.stopPropagation()}>
            <span>Plan değişti.</span>
            <button className="primary" onClick={() => setCmpOpen(true)}>🔍 Önce / şimdi (kesit)</button>
            <button onClick={() => { commit(fullRef.current); setFull(cmpBase); setCmpAsk(false); setCmpBase(null); setNote("Ev 2D'ye geçmeden önceki hâline döndü (Geri al ile tekrar getirebilirsin)."); }}>↶ Önceki hâle dön</button>
            <button className="ghost" onClick={() => { setCmpAsk(false); setCmpBase(null); }} aria-label="Kapat">✕</button>
          </div>
        )}
        {is3d && cmpOpen && cmpBase && (
          <PlanCompare before={cmpBase} after={full} fi={fi}
            onClose={() => { setCmpOpen(false); setCmpAsk(false); setCmpBase(null); }}
            onRevert={() => { commit(fullRef.current); setFull(cmpBase); setCmpOpen(false); setCmpAsk(false); setCmpBase(null); setNote("Ev önceki hâline döndü (Geri al ile tekrar getirebilirsin)."); }} />
        )}
        {is3d && <View3D roomDrag={roomMove3 && pick3?.k === "room" ? { floor: pick3.floor, id: pick3.id } : null} onRoomMove={onRoomMove} camKey={`${v3.floors}|${v3.cut}|${v3.sec}|${v3.floors === "all" && v3.sec === "none" ? "" : fi}|${inWalk}`} dims={dims3 || !!draw3} drawOn={!!draw3 || placing3} drawPrev={drawPrev3} onDraw={onDraw3} onMenu={onMenu3} onOpMove={onOpMove} full={full} fi={fi} v3={v3eff} name={name} walk={walk} pan={pan3} sel={pick3} onPick={onPick3} onExit={() => setWalk(null)} onWallH={onWallH} onItemMove={onItemMove} secPos={secPos} secFlip={secFlip} cmd={cmd3} onFly={() => enterWalk(walkRoom)} onHouseMenu={() => setHm((v) => !v)} hmOn={hm} onHouseDrag={hm ? onHouseDrag : undefined} />}
        {is3d && hm && !walk && (
          <div className="hmove hmed" role="group" aria-label="Evi taşı ve döndür">
            <span className="hmt">🏠 Evin yerini değiştir:</span>
            <button onClick={() => nudgeHouse(-1, 0)} aria-label="Sola">◀</button>
            <button onClick={() => nudgeHouse(0, -1)} aria-label="Yukarı (kuzey)">▲</button>
            <button onClick={() => nudgeHouse(0, 1)} aria-label="Aşağı (güney)">▼</button>
            <button onClick={() => nudgeHouse(1, 0)} aria-label="Sağa">▶</button>
            <button onClick={() => nudgeHouse(0, 0, -5)} aria-label="Sola döndür">⟲</button>
            <button onClick={() => nudgeHouse(0, 0, 5)} aria-label="Sağa döndür">⟳</button>
            <button onClick={() => setHm(false)}>✕ Kapat</button>
            <span className="hmt2">Evi tutup sürükle = taşı · Shift veya sağ tuş = döndür · Geri al çalışır</span>
          </div>
        )}
        {!is3d && live3 && (
          <div className="live3" aria-label="Canlı 3D önizleme">
            <View3D full={dfull} fi={fi} v3={liveV3} name={name} walk={null} pan={false} sel={null} onPick={noop} onExit={noop} onItemMove={onItemMove} />
            <span className="live3tag">Canlı 3D</span>
            {!fs && <button className="fsbtn br" onClick={() => { setIs3d(true); setSel(null); setChain(null); }} aria-label="3D'yi tam ekran aç (araçlarıyla)">⤢ Büyüt</button>}
          </div>
        )}
        <div className="cv" ref={wrap} style={is3d ? { display: "none" } : undefined}>
          {!is3d && live3 && !fs && <button className="fsbtn tr" onClick={() => setFs("plan")} aria-label="2D planı tam ekran yap">⤢ Büyüt</button>}
          <canvas
            ref={cv}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={() => !drag.current && setHover(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setChain(null);
            }}
          />
          <div className="hint">{note || hint()}</div>
          {!is3d && cmpBase && !(simple && sel?.k === "room") && (
            <div className="cmpban" onPointerDown={(e) => e.stopPropagation()}>
              <span>✏️ 2D'de düzenliyorsun. Bitince:</span>
              <button className="primary" onClick={() => { setIs3d(true); setSel(null); setChain(null); setCmpOpen(JSON.stringify(cmpBase.floors) !== JSON.stringify(fullRef.current.floors)); }}>🔍 3D'de önce / şimdi farkını gör</button>
            </div>
          )}
          {!is3d && tool !== "plot" && (
            <div className="draw2bar" onPointerDown={(e) => e.stopPropagation()}>
              {simple && <button className={tool === "select" && !place2 && !boxSel ? "on" : ""} onClick={() => { chooseTool("select"); setPlace2(null); setBoxSel(false); }}>👆 Seç / taşı</button>}
              {simple && <button className={boxSel && tool === "select" ? "on" : ""} title="Fareyi basılı tutup sürükle: kutunun içindeki duvar, eşya ve köşeler seçilir. Sonra sil ya da köşeyi tutup oynat." onClick={() => { chooseTool("select"); setPlace2(null); setBoxSel((v) => !v); }}>⬚ Kutuyla seç</button>}
              <button className={tool === "rect" ? "on" : ""} onClick={() => chooseTool(tool === "rect" ? "select" : "rect")}>▭ Dikdörtgen çiz</button>
              <button className={tool === "poly" ? "on" : ""} onClick={() => chooseTool(tool === "poly" ? "select" : "poly")}>⬠ Şekil çiz</button>
              {tool === "poly" && poly && poly.length >= 3 && <button className="primary" onClick={finishPoly}>✓ Şekli kapat</button>}
              <button onClick={cutAll} title="Kesişen duvarları kesişme yerlerinden böl, ev dışına taşan parçaları sil">✂️ Duvarları kes</button>
              <span className="rmwrap">
                <button className={place2 ? "on" : ""} onClick={() => { if (place2) { setPlace2(null); setRoomMenu2(false); } else setRoomMenu2((v) => !v); }}>{place2 ? `✕ ${place2.name ?? "Oda"} koymayı bırak` : "▭ Oda ekle ▾"}</button>
                {roomMenu2 && (
                  <div className="rmmenu" role="menu">
                    {ROOM_PRESETS.map(([n, w, d]) => (
                      <button key={n} role="menuitem" onClick={() => { setPlace2({ name: n === "Boş oda" ? null : n, w, d }); setRoomMenu2(false); setSel(null); setNote(`${n}: plana tıkla, oraya konur (${String(w).replace(".", ",")}×${String(d).replace(".", ",")} m, iç ölçü).`); }}>
                        {n} <em>{String(w).replace(".", ",")}×{String(d).replace(".", ",")} m</em>
                      </button>
                    ))}
                  </div>
                )}
              </span>
            </div>
          )}
          {!is3d && simple && selRoom && tool === "select" && (
            <div className="rmcard" onPointerDown={(e) => e.stopPropagation()}>
              <div className="rmhead">
                <input value={selRoom.name} onChange={(e) => patchRoom(selRoom.id, (r) => ({ ...r, name: e.target.value }))} aria-label="Oda adı" />
                <button onClick={() => setSel(null)} aria-label="Kapat">✕</button>
              </div>
              <RoomEdit fl={data} roomId={selRoom.id} onApply={(fn, nt) => { apply(fn(dataRef.current)); if (nt) setNote(nt); }} />
              <span className="muted small">✋ Odayı tutup sürükle: {standalone(data, selRoom.id) ? "serbestçe taşınır." : "başka odanın üstüne bırak, yer değiştirsinler."}</span>
              <button className="danger" onClick={deleteSel}>🗑 Odayı sil</button>
            </div>
          )}
          {marq && <div className="marq" style={{ left: Math.min(marq.x0, marq.x1), top: Math.min(marq.y0, marq.y1), width: Math.abs(marq.x1 - marq.x0), height: Math.abs(marq.y1 - marq.y0) }} />}
          {corners.map((c, i) => {
            const sp = toScreen(c.pt);
            return <button key={i} className={"cmark" + (cornerSel === i ? " on" : "")} style={{ left: sp.x, top: sp.y, touchAction: "none" }} aria-label="Köşe" onPointerDown={(e) => {
              e.stopPropagation();
              if (e.button !== 0) return;
              setCornerSel(i);
              try { cv.current?.setPointerCapture(e.pointerId); } catch { /* */ }
              const lp = local(e);
              drag.current = { kind: "cmove", i, src: c.src, from: { ...c.pt }, before: cloneFull(), moved: false, sx: lp.x, sy: lp.y };
            }} />;
          })}
          {multi && !is3d && (
            <svg className="multisvg" width="100%" height="100%">
              {multi.walls.map((id) => { const w = data.walls.find((q) => q.id === id); if (!w) return null; const a = toScreen(w.a), b = toScreen(w.b); return <line key={id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />; })}
              {[...multi.items.map((id) => data.items.find((q) => q.id === id)), ...multi.stairs.map((id) => data.stairs.find((q) => q.id === id)), ...multi.env.map((id) => data.env.objs.find((q) => q.id === id))].map((o, k) => { if (!o) return null; const sp = toScreen({ x: o.x, y: o.y }); return <circle key={k} cx={sp.x} cy={sp.y} r={9} />; })}
            </svg>
          )}
          {multi && !is3d && (
            <div className="multibar" onPointerDown={(e) => e.stopPropagation()}>
              <b>{multi.walls.length + multi.items.length + multi.stairs.length + multi.env.length} öğe seçili</b>
              <button className="danger" onClick={deleteMulti}>🗑 Seçileni sil</button>
              <button onClick={() => { setMulti(null); setCorners([]); setCornerSel(-1); }}>✕</button>
            </div>
          )}
          {cornerSel >= 0 && !cornerEdit && corners[cornerSel] && (() => { const sp = toScreen(corners[cornerSel].pt); return <button className="cedit" style={{ left: Math.min(sp.x + 14, (wrap.current?.clientWidth ?? 300) - 150), top: sp.y + 14 }} onPointerDown={(e) => e.stopPropagation()} onClick={() => openCorner(cornerSel)}>📐 Açı / ölçü / radius</button>; })()}
          {cornerEdit && (() => {
            const sp = toScreen(cornerEdit.c.pt);
            const W = wrap.current?.clientWidth ?? 320;
            const field = (lbl: string, k: "ang" | "l1" | "l2", unit: string) => (
              <label className="cf"><span>{lbl}</span><input autoFocus={k === "l1"} inputMode="decimal" value={cornerEdit[k]} onChange={(e) => setCornerEdit({ ...cornerEdit, [k]: e.target.value })} onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === "Enter") applyCorner(); else if (e.key === "Escape") setCornerEdit(null); e.stopPropagation(); }} /><em>{unit}</em></label>
            );
            return (
              <div className="cbox" style={{ left: Math.max(8, Math.min(sp.x + 16, W - 236)), top: Math.max(8, sp.y - 20) }} onPointerDown={(e) => e.stopPropagation()}>
                <b>{cornerEdit.c.src === "plot" ? "Arsa köşesi" : "Duvar köşesi"}</b>
                {cornerEdit.hasAng && field("Açı", "ang", "°")}
                {field("1. kenar", "l1", "m")}
                {cornerEdit.hasL2 && field("2. kenar", "l2", "m")}
                {cornerEdit.canRad && (
                  <label className="cf"><span>Radius</span><input inputMode="decimal" value={cornerEdit.rad} onChange={(e) => setCornerEdit({ ...cornerEdit, rad: e.target.value })} onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === "Enter") applyRadius(); else if (e.key === "Escape") setCornerEdit(null); e.stopPropagation(); }} /><em>m</em></label>
                )}
                <div className="crow">
                  <button className="primary" onClick={() => applyCorner()}>Uygula</button>
                  {cornerEdit.hasAng && <button onClick={() => applyCorner(true)}>90° yap</button>}
                  {cornerEdit.canRad && <button onClick={applyRadius}>Yuvarla</button>}
                  <button onClick={() => setCornerEdit(null)}>İptal</button>
                </div>
              </div>
            );
          })()}
          {lenEdit && (
            <div className="lenbox" style={{ left: Math.max(8, lenEdit.x - 60), top: Math.max(8, lenEdit.y - 52) }}>
              <input
                autoFocus
                inputMode="decimal"
                value={lenEdit.v}
                aria-label="Duvar uzunluğu (m)"
                onFocus={(e) => (lenEdit.kind === "wall" ? e.currentTarget.select() : e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length))}
                onChange={(e) => setLenEdit({ ...lenEdit, v: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitLen();
                  else if (e.key === "Escape") setLenEdit(null);
                  e.stopPropagation();
                }}
                onBlur={() => commitLen()}
              />
              <span>m</span>
            </div>
          )}
          {tool === "wall" && chain && (
            <div className="floatbtn">
              <button onClick={() => openLenDraw("")}>📏 Ölçü yaz</button>
              <button onClick={() => setChain(null)}>Duvarı bitir</button>
            </div>
          )}
        </div>

        {panel && !(!is3d && tool === "select" && !sel) && !(!is3d && simple && (!sel || sel.k === "room")) && (
          <aside className="side">
            {sel3Panel && (<div className="row3back"><button onClick={() => { setSel(null); setPick3(null); }}>← 3D görünüm paneline dön</button></div>)}
            {is3d && PANEL3.includes(tool) && (
              <div className="row3back"><button onClick={() => chooseTool("select")}>← 3D görünüm paneline dön</button>{PLACE3.includes(tool) && <span className="muted small">{tool === "build" ? "Zemine tıkla: kolon ekle/kaldır" : tool === "balcony" || tool === "xstair" ? "Duvarın dışına tıkla" : "3D zemine tıklayarak yerleştir"}</span>}</div>
            )}
            {is3d && !PANEL3.includes(tool) && !sel3Panel ? (
              <>
                <h3>{walk ? "Serbest uçuş" : "3D görünüm"}</h3>
                {(() => {
                  const alt = sunPos(env.sun).alt;
                  const cur = alt > 4 ? "day" : alt > -7 ? "dusk" : "night";
                  return (
                    <div className="todrow" role="group" aria-label="Günün saati">
                      <button className={cur === "day" ? "on" : ""} aria-pressed={cur === "day"} onClick={() => setTimeOfDay("day")}>☀️ Gündüz</button>
                      <button className={cur === "dusk" ? "on" : ""} aria-pressed={cur === "dusk"} onClick={() => setTimeOfDay("dusk")}>🌆 Akşam</button>
                      <button className={cur === "night" ? "on" : ""} aria-pressed={cur === "night"} onClick={() => setTimeOfDay("night")}>🌙 Gece</button>
                    </div>
                  );
                })()}
                {!walk && <div className="furnrow3">
                      <button onClick={furnish3} title="Bu kattaki boş odalara hazır eşya yerleştir">🛋 Bu katı eşyala</button>
                      <button onClick={furnishAll3} title="Bütün katlardaki boş odalara hazır eşya yerleştir">🏠 Tüm evi eşyala</button>
                      <button onClick={() => setShop3(true)} title="Eşyaları oda oda gerçek ürün ve fiyatla gör">🛒 Eşyaları görüntüle</button>
                    </div>}
                {(() => {
                  const fl = full.floors[fi];
                  const closed = fl?.rooms ?? [];
                  return (
                    <>
                      <label className="edge">
                        <span>{walk ? "Şuraya git" : "Serbest uçuş başlangıcı"}</span>
                        <select value={walkRoom} onChange={(e) => setWalkRoom(e.target.value)}>
                          {closed.map((r) => (<option key={r.id} value={r.id}>{r.name}</option>))}
                          <option value="center">Evin ortası</option>
                        </select>
                      </label>
                      {walk && (<div className="row">
                        <button className="primary" onClick={() => enterWalk(walkRoom)}>🕊 Git</button>
                        <button onClick={() => setWalk(null)}>Uçuşu bitir</button>
                      </div>)}
                    </>
                  );
                })()}
                {walk && <div className="muted small">{full.floors[walk.floor]?.name} için uçuyorsun. Duvarlardan geçebilirsin. Bakmak için sürükle, uçmak için ▲▼◀▶ veya W A S D, yükselmek için Boşluk, alçalmak için C / Shift.</div>}

                {/* 3B'de seçilen nesne: rengini / kaplamasını değiştir */}
                {(() => {
                  if (!pick3) return <div className="hint3"><b>Sol tık:</b> seç, ayarları burada · <b>Sağ tık:</b> seçenekler (kapı/pencere ekle, oda adı, eşyala, odaya gir, sil…) · <b>Tut-sürükle:</b> eşya, kapı, pencere taşı. <button className="linkbtn" onClick={() => setGuide3(true)}>📘 Kısa rehber</button></div>;
                  if (pick3.k === "wall") {
                    const w = full.floors[pick3.floor]?.walls.find((q) => q.id === pick3.id);
                    if (!w) return null;
                    const face = pick3.face === "int" ? "int" : "ext";
                    const col = face === "int" ? (w.int ?? full.fin.intColor) : (w.ext ?? full.fin.extColor);
                    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
                    const setW = (c: string | undefined) => edit3d((f) => ({ ...f, floors: f.floors.map((fl, i) => (i === pick3.floor ? { ...fl, walls: fl.walls.map((q) => (q.id === w.id ? (face === "int" ? { ...q, int: c } : { ...q, ext: c }) : q)) } : fl)) }));
                    return (
                      <div className="pk">
                        <h4>Seçilen: duvar, {face === "int" ? "iç yüz" : "dış yüz"} ({fmt(L)} m)</h4>
                        <NumField key={w.id + ":L:" + L} label="Uzunluk (m)" value={L} onCommit={(v) => {
                          if (!(v > 0.1)) return;
                          const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
                          const nb = { x: round3(w.a.x + ux * v), y: round3(w.a.y + uy * v) };
                          edit3d((f) => ({ ...f, floors: f.floors.map((fl, i) => (i === pick3.floor ? { ...fl, walls: fl.walls.map((q) => {
                            if (q.id === w.id) return { ...q, b: nb };
                            // bu uca bağlı diğer duvarlar da birlikte uzasın
                            const m = (p: Pt) => (Math.abs(p.x - w.b.x) < 1e-3 && Math.abs(p.y - w.b.y) < 1e-3 ? nb : p);
                            return { ...q, a: m(q.a), b: m(q.b) };
                          }) } : fl)) }));
                        }} />
                        <MatRow label="Bu yüzün rengi" color={col} onColor={(c) => setW(c)} />
                        {(face === "int" ? w.int : w.ext) && <button onClick={() => setW(undefined)}>Genel renge dön</button>}
                      </div>
                    );
                  }
                  if (pick3.k === "room") {
                    const r = full.floors[pick3.floor]?.rooms.find((q) => q.id === pick3.id);
                    if (!r) return null;
                    const setR = (fn: (x: Room) => Room) => edit3d((f) => ({ ...f, floors: f.floors.map((fl, i) => (i === pick3.floor ? { ...fl, rooms: fl.rooms.map((q) => (q.id === r.id ? fn(q) : q)) } : fl)) }));
                    return (
                      <div className="pk">
                        <h4>Seçilen: {r.name}</h4>
                        {full.floors[pick3.floor] && (
                          <RoomEdit fl={full.floors[pick3.floor]} roomId={r.id}
                            onApply={(fn, nt) => { patchFloor3(pick3.floor, (fl) => fn(fl)); if (nt) setNote(nt); }}
                            drag={roomMove3} onDrag={standalone(full.floors[pick3.floor], r.id) ? () => setRoomMove3((v) => !v) : undefined} />
                        )}
                        <h4>Zemin</h4>
                        <label className="edge">
                          <span>Kaplama</span>
                          <select value={r.floor ?? "none"} onChange={(e) => setR((q) => ({ ...q, floor: e.target.value === "none" ? undefined : e.target.value, floorColor: undefined }))}>
                            {FLOOR_TEX.map(([k, l]) => (<option key={k} value={k}>{l}</option>))}
                          </select>
                        </label>
                        {r.floor && r.floor !== "none" && <MatRow label="Kaplama rengi" color={r.floorColor ?? FLOOR_DEFAULT[r.floor] ?? "#cccccc"} onColor={(c) => setR((q) => ({ ...q, floorColor: c }))} />}
                      </div>
                    );
                  }
                  if (pick3.k === "item") {
                    const it = full.floors[pick3.floor]?.items.find((q) => q.id === pick3.id);
                    if (!it) return null;
                    const setI = (fn: (x: Item) => Item) => edit3d((f) => ({ ...f, floors: f.floors.map((fl, i) => (i === pick3.floor ? { ...fl, items: fl.items.map((q) => (q.id === it.id ? fn(q) : q)) } : fl)) }));
                    return (
                      <div className="pk">
                        <h4>Seçilen: {it.name}</h4>
                        <MatRow label="Renk" color={it.color} onColor={(c) => setI((q) => ({ ...q, color: c }))} />
                        <div className="row">
                          <button onClick={() => setI((q) => ({ ...q, rot: (q.rot + 90) % 360 }))}>↻ 90° döndür</button>
                          <button className="danger" onClick={() => { edit3d((f) => ({ ...f, floors: f.floors.map((fl, i) => (i === pick3.floor ? { ...fl, items: fl.items.filter((q) => q.id !== it.id) } : fl)) })); setPick3(null); }}>Sil</button>
                        </div>
                      </div>
                    );
                  }
                  if (pick3.k === "op") {
                    const o = full.floors[pick3.floor]?.openings.find((q) => q.id === pick3.id);
                    if (!o) return null;
                    const pid = pick3.id, pf = pick3.floor;
                    return (<>
                      <h4>Seçilen: {o.kind === "door" ? "Kapı" : "Pencere"}</h4>
                      {o.kind === "window" && (
                        <label className="edge">
                          <span>Pencere türü</span>
                          <select value={o.style ?? ""} onChange={(e) => patchOp3(pf, pid, (q) => ({ ...q, style: (e.target.value || undefined) as Opening["style"] }))}>
                            {WIN_STYLES.map(({ k, l }) => <option key={l} value={k ?? ""}>{l}</option>)}
                          </select>
                        </label>
                      )}
                      {o.kind === "door" && (
                        <label className="edge">
                          <span>Kapı türü</span>
                          <select value={o.style ?? "wood"} onChange={(e) => setDoorStyle(pf, pid, e.target.value as DoorStyle)}>
                            {DOOR_STYLES.map(({ k, l, g }) => <option key={k} value={k}>{g}: {l}</option>)}
                          </select>
                        </label>
                      )}
                      <NumField key={pid + ":w:" + o.w} label="Genişlik (m)" value={o.w} onCommit={(v) => patchOp3(pf, pid, (q) => ({ ...q, w: round3(Math.max(0.4, Math.min(12, v))) }))} />
                      <NumField key={pid + ":h:" + o.h} label="Yükseklik (m)" value={o.h} onCommit={(v) => patchOp3(pf, pid, (q) => ({ ...q, h: round3(Math.max(0.3, Math.min(3, v))) }))} />
                      <NumField key={pid + ":s:" + o.sill} label="Yerden yükseklik (m)" value={o.sill || 0.0001} onCommit={(v) => patchOp3(pf, pid, (q) => ({ ...q, sill: round3(Math.max(0, Math.min(2.5, v))) }))} />
                      <NumField key={pid + ":p:" + o.pos} label="Duvar ucundan uzaklık (m)" value={o.pos} onCommit={(v) => patchOp3(pf, pid, (q) => ({ ...q, pos: round3(v) }))} />
                      <div className="muted small">Sağ tıkla daha fazla seçenek; sol tuşla tutup kaydır.</div>
                      <button className="danger" onClick={() => del3(pick3)}>Sil</button>
                    </>);
                  }
                  if (pick3.k === "roof") {
                    return (
                      <div className="pk">
                        <h4>Seçilen: çatı</h4>
                        <MatRow label="Çatı" color={full.roof.color} tex={full.roof.tex} opts={ROOF_TEX}
                          onColor={(c) => edit3d((f) => ({ ...f, roof: { ...f.roof, color: c } }))}
                          onTex={(t) => edit3d((f) => ({ ...f, roof: { ...f.roof, tex: t } }))} />
                      </div>
                    );
                  }
                  if (pick3.k === "area" || pick3.k === "land") return null;
                  const eo = full.env.objs.find((q) => q.id === pick3.id);
                  if (!eo) return null;
                  return (
                    <div className="pk">
                      <h4>Seçilen: {eo.name}</h4>
                      <MatRow label="Renk" color={eo.color} onColor={(c) => edit3d((f) => ({ ...f, env: { ...f.env, objs: f.env.objs.map((q) => (q.id === eo.id ? { ...q, color: c } : q)) } }))} />
                      {isCustomGarage(eo) && (<>
                        <div className="chips seg">
                          {GARAGE_ROOFS.map((r) => (<button key={r.key} className={customGarageRoof(eo.name) === r.key ? "on" : ""} onClick={() => editEnv3(eo.id, (q) => ({ ...q, name: customGarageName(r.key, customGarageOpen(q.name)) }))}>{r.label}</button>))}
                        </div>
                        <NumField key={eo.id + ":w:" + eo.w} label="En (m)" value={eo.w} onCommit={(v) => editEnv3(eo.id, (q) => ({ ...q, w: round3(Math.min(12, Math.max(2.5, v))) }))} />
                        <NumField key={eo.id + ":d:" + eo.d} label="Derinlik (m)" value={eo.d} onCommit={(v) => editEnv3(eo.id, (q) => ({ ...q, d: round3(Math.min(15, Math.max(3, v))) }))} />
                        <NumField key={eo.id + ":h:" + eo.h} label="Duvar yüksekliği (m)" value={eo.h} onCommit={(v) => editEnv3(eo.id, (q) => ({ ...q, h: round3(Math.min(5, Math.max(2.3, v))) }))} />
                        <button className="remote" onClick={() => editEnv3(eo.id, (q) => ({ ...q, name: customGarageName(customGarageRoof(q.name), !customGarageOpen(q.name)) }))}>⬆ Çelik kepenk: {customGarageOpen(eo.name) ? "kapat" : "yukarı aç"}</button>
                        <button onClick={() => rot3(pick3)}>↻ 90° döndür (kapı yönü)</button>
                      </>)}
                      {(isGarage(eo) || isHobi(eo)) && (<>
                        <h5>Çatı</h5>
                        <div className="chips seg">
                          {GARAGE_ROOFS.map((r) => (<button key={r.key} className={(roofOfName(eo.name) ?? (isHobi(eo) ? "besik" : "duz")) === r.key ? "on" : ""} onClick={() => editEnv3(eo.id, (q) => ({ ...q, name: withRoofWord(q.name, r.key) }))}>{r.label}</button>))}
                        </div>
                        <button onClick={() => rot3(pick3)}>↻ 90° döndür</button>
                      </>)}
                      {isGate(eo) && gateKeyOf(eo.name) !== "normal" && <button className="remote" onClick={() => toggleGateId(eo.id)}>📡 Kumanda: {gateOpen(eo.name) ? "Kapıyı kapat" : "Kapıyı aç"}</button>}
                      <button className="danger" onClick={() => { edit3d((f) => ({ ...f, env: { ...f.env, objs: f.env.objs.filter((q) => q.id !== eo.id) } })); setPick3(null); }}>Sil</button>
                    </div>
                  );
                })()}

                {!walk && (() => {
                  // kesit aralığı: evin sınırları ve yüksekliği
                  const pts = full.floors.flatMap((fl) => fl.walls.flatMap((w) => [w.a, w.b]));
                  const bb = pts.length ? bounds(pts) : { minX: 0, maxX: 10, minY: 0, maxY: 10 };
                  const bases = floorBases(full);
                  const H = Math.max(0.5, totalHeight(full));
                  const rng: [number, number] = v3.sec === "h" ? [0.1, H] : v3.sec === "x" ? [bb.minX - 0.5, bb.maxX + 0.5] : [bb.minY - 0.5, bb.maxY + 0.5];
                  const setSec = (sec: V3["sec"]) => {
                    if (sec === "h") setSecPos(+((bases[fi] ?? 0) + 1.3).toFixed(2));
                    if (sec === "x") setSecPos(+((bb.minX + bb.maxX) / 2).toFixed(2));
                    if (sec === "z") setSecPos(+((bb.minY + bb.maxY) / 2).toFixed(2));
                    setV3({ ...v3, sec });
                  };
                  const fromTop = (k: number) => {
                    setFi(k);
                    setSecPos(+((bases[k] ?? 0) + 1.3).toFixed(2));
                    setV3({ ...v3, sec: "h", floors: "upto", roof: false });
                    setCmd3({ preset: "top", n: Date.now() });
                  };
                  return (
                    <>
                      <h4>✂️ Kesit</h4>
                      <div className="chips seg">
                        {([["none", "Yok"], ["h", "Yatay"], ["x", "Doğu–Batı"], ["z", "Kuzey–Güney"]] as [V3["sec"], string][]).map(([k, l]) => (
                          <button key={k} className={v3.sec === k ? "on" : ""} onClick={() => setSec(k)}>{l}</button>
                        ))}
                      </div>
                      {v3.sec !== "none" && (
                        <>
                          <label className="rng">
                            <span>{v3.sec === "h" ? "Kesit yüksekliği" : "Kesit yeri"}: <b>{fmt(secPos, 2)} m</b></span>
                            <input type="range" min={rng[0]} max={rng[1]} step={0.05} value={Math.min(rng[1], Math.max(rng[0], secPos))} onChange={(e) => setSecPos(parseFloat(e.target.value))} aria-label="Kesit yeri" />
                          </label>
                          {v3.sec !== "h" && <button onClick={() => setSecFlip((v) => !v)}>⇄ Diğer tarafı göster</button>}
                          <div className="muted small">Kaydırıcıyı sürükle; düzlemin ötesi gizlenir, kesilen duvarlar koyu görünür.</div>
                        </>
                      )}
                      <h4>🔝 Kata tepeden bak</h4>
                      <div className="chips seg">
                        {full.floors.map((fl, k) => (
                          <button key={fl.id} className={v3.sec === "h" && v3.floors === "upto" && fi === k ? "on" : ""} onClick={() => fromTop(k)}>{fl.name}</button>
                        ))}
                        {(v3.sec !== "none" || v3.floors !== "all" || !v3.roof) && (
                          <button onClick={() => { setV3({ ...v3, sec: "none", floors: "all", roof: true }); setCmd3({ preset: "corner", n: Date.now() }); }}>🏠 Bütün ev</button>
                        )}
                      </div>
                    </>
                  );
                })()}
                <h4>🏗️ İnşaat aşamaları</h4>
                {(() => {
                  const stages = buildStages(full);
                  const last = stages.length - 1;
                  const si = v3.stage === undefined ? last : Math.min(v3.stage, last);
                  const go = (n: number) => setV3({ ...v3, stage: n >= last ? undefined : Math.max(0, n), sec: "none", floors: "all", roof: true });
                  return (
                    <div className="stagebox">
                      <div className="muted small">{si + 1} / {stages.length}</div>
                      <div className="stagename">{stages[si].label}</div>
                      <input type="range" min={0} max={last} value={si} aria-label="İnşaat aşaması" onChange={(e) => go(+e.target.value)} />
                      <div className="row">
                        <button onClick={() => go(si - 1)} disabled={si <= 0}>◀ Geri</button>
                        <button onClick={() => go(si + 1)} disabled={si >= last}>İleri ▶</button>
                        {si < last && <button onClick={() => go(last)}>Tamamlandı</button>}
                      </div>
                      <div className="muted small">Kazı, temel, şap, direk, duvar, kapı-pencere ve betonu sırayla gör. Ayarlar: Yapı aracı.</div>
                    </div>
                  );
                })()}
                <h4>Güneş ve gölge</h4>
                {(() => {
                  const sp = sunPos(env.sun);
                  const hh = Math.floor(env.sun.hour);
                  const mm = Math.round((env.sun.hour - hh) * 60);
                  return (
                    <>
                      <label className="chk"><input type="checkbox" checked={env.sun.shadows} onChange={(e) => setSun({ shadows: e.target.checked })} /> Gölgeleri göster</label>
                      <label className="edge">
                        <span>Ay</span>
                        <select value={env.sun.month} onChange={(e) => setSun({ month: parseInt(e.target.value) })}>
                          {MONTHS.map((m, i) => (<option key={m} value={i + 1}>{m}</option>))}
                        </select>
                      </label>
                      <label className="rng">
                        <span>Saat: {String(hh).padStart(2, "0")}:{String(mm).padStart(2, "0")}</span>
                        <input type="range" min={0} max={24} step={0.25} value={env.sun.hour} onChange={(e) => setSun({ hour: parseFloat(e.target.value) })} />
                      </label>
                      <button onClick={() => setPlaying((v) => !v)}>{playing ? "⏸ Durdur" : "▶ Gün boyu oynat"}</button>
                      <label className="rng">
                        <span>Kuzey yönü: {Math.round(env.sun.north)}°</span>
                        <input type="range" min={0} max={359} step={1} value={env.sun.north} onChange={(e) => setSun({ north: parseFloat(e.target.value) })} />
                      </label>
                      <NumField key={"lat" + env.sun.lat} label="Enlem (°)" value={env.sun.lat} decimals={1} onCommit={(v) => setSun({ lat: Math.min(80, v) })} />
                      <div className="stats">
                        <div><span>Güneş yüksekliği</span><b>{sp.alt > 0 ? Math.round(sp.alt) + "°" : "Gece"}</b></div>
                        <div><span>Güneşin yönü</span><b>{sp.alt > 0 ? compassName(sp.az) + " (" + Math.round(sp.az) + "°)" : "–"}</b></div>
                      </div>
                      <div className="muted small">Planın üst kenarı kuzey sayılır. Arsanın kuzeyi başka yöndeyse “Kuzey yönü” ile çevir; 2D plandaki pusula da döner. Enlem: Polonya için yaklaşık 50–54.</div>
                    </>
                  );
                })()}

                {!walk && (
                  <>
                    <h4>Görünüm</h4>
                    <label className="edge">
                      <span>Katlar</span>
                      <select value={v3.floors} onChange={(e) => setV3({ ...v3, floors: e.target.value as V3["floors"] })}>
                        <option value="all">Tüm katlar</option>
                        <option value="upto">{full.floors[fi]?.name}’e kadar</option>
                        <option value="only">Yalnız {full.floors[fi]?.name}</option>
                      </select>
                    </label>
                    <label className="chk"><input type="checkbox" checked={v3.roof} disabled={v3.sec === "h" || full.roof.kind === "none"} onChange={(e) => setV3({ ...v3, roof: e.target.checked })} /> Çatıyı göster{full.roof.kind === "none" ? " (çatı eklenmedi)" : v3.sec === "h" ? " (yatay kesitte gizli)" : ""}</label>
                    <label className="chk"><input type="checkbox" checked={v3.items} onChange={(e) => setV3({ ...v3, items: e.target.checked })} /> Eşyaları göster</label>
                    <label className="chk"><input type="checkbox" checked={pan3} onChange={(e) => setPan3(e.target.checked)} /> Tek parmakla kaydır (telefon)</label>
                    <div className="stats">
                      <div><span>Kat sayısı</span><b>{full.floors.length}</b></div>
                      <div><span>Toplam yükseklik</span><b>{fmt(totalHeight(full), 2)} m</b></div>
                    </div>
                  </>
                )}
                <h4>Malzeme ve renkler</h4>
                <div className="muted small">Hazır cephe stili (tek tık):</div>
                <div className="facades">
                  {FACADES.map((st) => (<button key={st.key} onClick={() => { commit(fullRef.current); setFull(applyFacade(fullRef.current, st)); }}>{st.name}</button>))}
                </div>
                <MatRow label="Dış duvar" color={full.fin.extColor} tex={full.fin.extTex} opts={EXT_TEX}
                  onColor={(c) => setFin({ extColor: c })} onTex={(t) => setFin({ extTex: t })} />
                <MatRow label="İç duvar" color={full.fin.intColor} tex={full.fin.intTex} opts={INT_TEX}
                  onColor={(c) => setFin({ intColor: c })} onTex={(t) => setFin({ intTex: t })} />
                <MatRow label="Çatı" color={full.roof.color} tex={full.roof.tex} opts={ROOF_TEX}
                  onColor={(c) => apply({ ...dataRef.current, roof: { ...dataRef.current.roof, color: c } })}
                  onTex={(t) => apply({ ...dataRef.current, roof: { ...dataRef.current.roof, tex: t } })} />
                <MatRow label="Subasman (taban taşı)" color={full.fin.baseColor ?? "#a39b8e"} tex={full.fin.baseTex ?? "stone"} opts={BASE_TEX}
                  onColor={(c) => setFin({ baseColor: c })} onTex={(t) => setFin({ baseTex: t })} />
                <MatRow label="Kapılar" color={full.fin.doorColor} onColor={(c) => setFin({ doorColor: c })} />
                <MatRow label="Pencere çerçevesi" color={full.fin.frameColor} onColor={(c) => setFin({ frameColor: c })} />
                <MatRow label="Bahçe zemini" color={full.fin.groundColor} onColor={(c) => setFin({ groundColor: c })} />
                <div className="muted small">
                  Fare: sol veya orta tuşa basılı tutup sürükle = 360° döndür · sağ tuş = kaydır · tekerlek = yakınlaştır.
                  Telefon: tek parmak = döndür · iki parmak = yakınlaştır ve döndür.
                </div>
                {full.floors.every((fl) => !fl.walls.length) && <div className="muted small">Henüz duvar yok. 2D planda duvar çizince ev burada görünür.</div>}
              </>
            ) : (<>
            {/* --- Arsa aracı --- */}
            {tool === "plot" && (
              <>
                <h3>Arsa</h3>
                {!plot.closed ? (
                  <>
                    <div className="muted">Çizim sürüyor · {nP} köşe</div>
                    <div className="row">
                      <button onClick={undo} disabled={nP === 0}>Son noktayı geri al</button>
                      <button
                        className="primary"
                        disabled={nP < 3}
                        onClick={() => {
                          apply({ ...data, plot: { ...plot, closed: true } });
                          setHover(null);
                          setTool("select");
                        }}
                      >
                        Arsayı tamamla
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="stats">
                      <div><span>Alan</span><b>{fmt(area(plot.points))} m²</b></div>
                      <div><span>Çevre</span><b>{fmt(perimeter(plot.points, true))} m</b></div>
                    </div>
                    {plotRState(plot.points) && (
                      <div className="triask">
                        <b>Üstteki 176 m² üçgen arsaya dahil mi?</b>
                        <div className="row">
                          <button className={plotRState(plot.points) === "main" ? "on" : ""} onClick={() => apply({ ...data, plot: { ...plot, points: PLOT_R_MAIN.map((q) => ({ ...q })) } })}>Dahil değil · 1618 m²</button>
                          <button className={plotRState(plot.points) === "full" ? "on" : ""} onClick={() => apply({ ...data, plot: { ...plot, points: PLOT_R_FULL.map((q) => ({ ...q })) } })}>Dahil · 1794 m²</button>
                        </div>
                      </div>
                    )}
                    <h4>Arsa eğimi</h4>
                    <NumField key={"slope" + (full.terrain?.slope ?? 0)} label="Eğim (%)" value={full.terrain?.slope ?? 0} decimals={1}
                      onCommit={(v) => edit3d((f) => ({ ...f, terrain: { slope: Math.max(0, Math.min(25, Math.round(v * 10) / 10)), dir: f.terrain?.dir ?? 0 } }))} />
                    <label className="edge">
                      <span>Alçalma yönü</span>
                      <select value={full.terrain?.dir ?? 0} onChange={(e) => edit3d((f) => ({ ...f, terrain: { slope: f.terrain?.slope ?? 0, dir: +e.target.value } }))}>
                        {[["Kuzeye doğru", 0], ["Kuzeydoğu", 45], ["Doğuya doğru", 90], ["Güneydoğu", 135], ["Güneye doğru", 180], ["Güneybatı", 225], ["Batıya doğru", 270], ["Kuzeybatı", 315]].map(([l, v]) => (<option key={v as number} value={v as number}>{l as string}</option>))}
                      </select>
                    </label>
                    <div className="muted small">Eğim 3D'de görünür; ev en yüksek köşesinde zemine oturur, alçalan tarafta beton cokol çıkar ve metraja eklenir. 0 = düz arsa.</div>
                    <h4>Kenar uzunlukları (m)</h4>
                    <div className="edges">
                      {plot.points.map((p, i) => (
                        <NumField
                          key={i + ":" + nP}
                          label={"Kenar " + (i + 1)}
                          value={dist(p, plot.points[(i + 1) % nP])}
                          onCommit={(v) => apply({ ...data, plot: { ...plot, points: setEdgeLength(plot.points, i, round3(v)) } })}
                        />
                      ))}
                    </div>
                    <div className="muted small">Bir kenarın uzunluğunu değiştirince o kenarın sonundaki köşe kayar.</div>
                    {sel?.k === "pv" && (
                      <button className="danger" onClick={deleteSel} disabled={nP <= 3}>Seçili köşeyi sil</button>
                    )}
                    <button onClick={() => apply({ ...data, plot: { points: [], closed: false } })}>Arsayı sil ve yeniden çiz</button>
                  </>
                )}
              </>
            )}

            {/* --- Duvar özellikleri --- */}
            {tool !== "plot" && selWall && (
              <>
                <h3>Duvar</h3>
                <NumField
                  key={selWall.id + ":len:" + fmt(dist(selWall.a, selWall.b), 3)}
                  label="Uzunluk (m)"
                  value={dist(selWall.a, selWall.b)}
                  onCommit={(v) => {
                    const d = dataRef.current;
                    const nb = setEdgeLength([selWall.a, selWall.b], 0, round3(v))[1];
                    apply({ ...d, walls: moveEndpoints(d, selWall.b, nb) });
                  }}
                />
                <button className="straightbtn" onClick={() => straightenWall(selWall.id)}>
                  📐 90° / düz yap
                </button>
                <NumField
                  key={selWall.id + ":t:" + selWall.t}
                  label="Kalınlık (cm)"
                  value={selWall.t * 100}
                  decimals={0}
                  onCommit={(v) => patchWall(selWall.id, (w) => ({ ...w, t: round3(Math.max(0.05, Math.min(1.5, v / 100))) }))}
                />
                <NumField
                  key={selWall.id + ":h:" + (selWall.h ?? "kat") + data.height}
                  label={selWall.h ? "Yükseklik (cm) · özel" : "Yükseklik (cm) · kat ile aynı"}
                  value={(selWall.h ?? data.height) * 100}
                  decimals={0}
                  onCommit={(v) =>
                    patchWall(selWall.id, (w) => {
                      const h = round3(Math.max(0.3, Math.min(8, v / 100)));
                      const { h: _old, ...rest } = w;
                      void _old;
                      return Math.abs(h - data.height) < 0.001 ? rest : { ...rest, h };
                    })
                  }
                />
                <label className="edge">
                  <span>Plan rengi (2D)</span>
                  <input type="color" value={selWall.color} onChange={(e) => patchWall(selWall.id, (w) => ({ ...w, color: e.target.value }))} />
                </label>
                <h4>Boya / kaplama rengi (3D)</h4>
                <label className="edge">
                  <span>Dış kaplama (vurgu)</span>
                  <select value={selWall.extTex ?? ""} onChange={(e) => patchWall(selWall.id, (w) => ({ ...w, extTex: e.target.value || undefined }))}>
                    <option value="">Genel ({EXT_TEX.find((t) => t[0] === full.fin.extTex)?.[1] ?? "düz"})</option>
                    {EXT_TEX.map(([k, n]) => (<option key={k} value={k}>{n}</option>))}
                  </select>
                </label>
                <label className="edge">
                  <span>Dış yüz</span>
                  <input type="color" value={selWall.ext ?? full.fin.extColor} onChange={(e) => patchWall(selWall.id, (w) => ({ ...w, ext: e.target.value }))} />
                </label>
                <label className="edge">
                  <span>İç yüz</span>
                  <input type="color" value={selWall.int ?? full.fin.intColor} onChange={(e) => patchWall(selWall.id, (w) => ({ ...w, int: e.target.value }))} />
                </label>
                {(selWall.ext || selWall.int || selWall.extTex) && (
                  <button onClick={() => patchWall(selWall.id, (w) => ({ ...w, ext: undefined, int: undefined, extTex: undefined }))}>Genel renge dön</button>
                )}
                <div className="muted small">Uçlardaki turuncu noktaları sürükleyerek uzat, duvarın gövdesini sürükleyerek taşı.</div>
                <button className="danger" onClick={deleteSel}>Duvarı sil</button>
              </>
            )}

            {/* --- Kapı / pencere --- */}
            {tool !== "plot" && selOp && selOpWall && (
              <>
                <h3>{selOp.kind === "door" ? "Kapı" : "Pencere"}</h3>
                <div className="muted small">Hazır ölçüler</div>
                <div className="chips seg">
                  {(selOp.kind === "door"
                    ? [["Tek kanat 90", 0.9, 2.1, 0, "rect"], ["Çift kanat 160", 1.6, 2.15, 0, "rect"], ["Giriş 100", 1.0, 2.2, 0, "rect"], ["Kemerli 100", 1.0, 2.3, 0, "arch"], ["Garaj 250", 2.5, 2.2, 0, "rect"], ["Balkon kapısı 150", 1.5, 2.2, 0, "rect"]]
                    : [["Küçük 60", 0.6, 0.6, 1.5, "rect"], ["Standart 120", 1.2, 1.2, 0.9, "rect"], ["Geniş 180", 1.8, 1.3, 0.9, "rect"], ["Fransız 150", 1.5, 2.2, 0, "rect"], ["Kemerli 90", 0.9, 1.4, 0.9, "arch"], ["Yuvarlak 60", 0.6, 0.6, 1.5, "round"]]
                  ).map(([l, w, h, sl, sh]) => (
                    <button key={l as string} onClick={() => {
                      const L = dist(selOpWall.a, selOpWall.b);
                      const ww = Math.min(w as number, Math.max(0.3, L - 0.2));
                      patchOp(selOp.id, (o) => ({ ...o, w: ww, h: h as number, sill: sl as number, shape: sh as Opening["shape"], pos: round3(Math.max(ww / 2 + 0.05, Math.min(L - ww / 2 - 0.05, o.pos))) }));
                    }}>{l as string}</button>
                  ))}
                </div>
                {selOp.kind === "window" && (
                  <div className="chips seg">
                    <button title="Cam duvarın bir ucundan diğer ucuna uzanır; bitişik duvarda da böyle bir cam varsa köşe cam olur" onClick={() => { const L = dist(selOpWall.a, selOpWall.b); patchOp(selOp.id, (o) => ({ ...o, w: round3(L), pos: round3(L / 2), shape: "rect" })); }}>↔ Boydan boya</button>
                    <button onClick={() => patchOp(selOp.id, (o) => ({ ...o, sill: 0.05, h: 2.3, shape: "rect" }))}>↕ Yerden tavana</button>
                  </div>
                )}
                <NumField key={selOp.id + ":w:" + selOp.w} label="Genişlik (cm)" value={selOp.w * 100} decimals={0}
                  onCommit={(v) => {
                    const L = dist(selOpWall.a, selOpWall.b);
                    const w = Math.max(0.3, Math.min(L - 0.1, v / 100));
                    patchOp(selOp.id, (o) => ({ ...o, w: round3(w), pos: round3(Math.max(w / 2 + 0.05, Math.min(L - w / 2 - 0.05, o.pos))) }));
                  }} />
                <NumField key={selOp.id + ":h:" + selOp.h} label="Yükseklik (cm)" value={selOp.h * 100} decimals={0}
                  onCommit={(v) => patchOp(selOp.id, (o) => ({ ...o, h: round3(Math.max(0.3, Math.min(4, v / 100))) }))} />
                {selOp.kind === "window" && (
                  <NumField key={selOp.id + ":s:" + selOp.sill} label="Yerden yükseklik (cm)" value={selOp.sill * 100} decimals={0}
                    onCommit={(v) => patchOp(selOp.id, (o) => ({ ...o, sill: round3(Math.max(0, Math.min(3, v / 100))) }))} />
                )}
                <NumField key={selOp.id + ":p:" + selOp.pos} label="Duvar başından (cm)" value={selOp.pos * 100} decimals={0}
                  onCommit={(v) => {
                    const L = dist(selOpWall.a, selOpWall.b);
                    patchOp(selOp.id, (o) => ({ ...o, pos: round3(Math.max(o.w / 2 + 0.05, Math.min(L - o.w / 2 - 0.05, v / 100))) }));
                  }} />
                {selOp.kind === "window" ? (
                  <label className="edge">
                    <span>Şekil</span>
                    <select value={selOp.shape} onChange={(e) => patchOp(selOp.id, (o) => ({ ...o, shape: e.target.value as Opening["shape"] }))}>
                      <option value="rect">Dikdörtgen</option>
                      <option value="arch">Kemerli</option>
                      <option value="round">Yuvarlak</option>
                    </select>
                  </label>
                ) : (
                  <div className="row">
                    <button onClick={() => patchOp(selOp.id, (o) => ({ ...o, flip: !o.flip }))}>İçe/dışa aç</button>
                    <button onClick={() => patchOp(selOp.id, (o) => ({ ...o, hinge: !o.hinge }))}>Menteşe yanı</button>
                  </div>
                )}
                <div className="muted small">Kapıyı veya pencereyi sürükleyerek duvar boyunca kaydırabilirsin.</div>
                <button className="danger" onClick={deleteSel}>Sil</button>
              </>
            )}

            {/* --- Oda --- */}
            {tool !== "plot" && selRoom && (
              <>
                <h3>Oda</h3>
                <label className="edge">
                  <span>Ad</span>
                  <input value={selRoom.name} onChange={(e) => patchRoom(selRoom.id, (r) => ({ ...r, name: e.target.value }))} />
                </label>
                <RoomEdit fl={data} roomId={selRoom.id} onApply={(fn, nt) => { apply(fn(dataRef.current)); if (nt) setNote(nt); }} />
                <span className="muted small">Seçili odayı tutup sürükle: {standalone(data, selRoom.id) ? "serbestçe taşınır." : "başka bir odanın üstüne bırakırsan yer değiştirirler."}</span>
                <label className="edge">
                  <span>Zemin rengi</span>
                  <input type="color" value={selRoom.color} onChange={(e) => patchRoom(selRoom.id, (r) => ({ ...r, color: e.target.value }))} />
                </label>
                <label className="edge">
                  <span>Zemin kaplaması (3D)</span>
                  <select value={selRoom.floor ?? "none"} onChange={(e) => patchRoom(selRoom.id, (r) => ({ ...r, floor: e.target.value === "none" ? undefined : e.target.value, floorColor: undefined }))}>
                    {FLOOR_TEX.map(([k, l]) => (<option key={k} value={k}>{l}</option>))}
                  </select>
                </label>
                {selRoom.floor && selRoom.floor !== "none" && (
                  <label className="edge">
                    <span>Kaplama rengi</span>
                    <input type="color" value={selRoom.floorColor ?? FLOOR_DEFAULT[selRoom.floor] ?? "#cccccc"} onChange={(e) => patchRoom(selRoom.id, (r) => ({ ...r, floorColor: e.target.value }))} />
                  </label>
                )}
                {(() => {
                  const reg = regions.get(selRoom.id);
                  return reg && !reg.open ? (
                    <div className="stats"><div><span>Alan (net)</span><b>{fmt(reg.area)} m²</b></div></div>
                  ) : (
                    <div className="err">Bu oda artık kapalı değil. Duvarların köşelerini birleştir.</div>
                  );
                })()}
                <button className="danger" onClick={deleteSel}>Odayı sil</button>
              </>
            )}

            {/* --- Eşya listesi --- */}
            {tool === "furn" && !selItem && (
              <>
                <h3>Eşya</h3>
                <div className="chips">
                  {CATS.map((c) => (
                    <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>
                      {c}
                    </button>
                  ))}
                </div>
                <div className="catgrid">
                  {[...CATALOG, ...custom].filter((c) => c.cat === cat).map((c) => (
                    <button key={c.key} className={pick?.key === c.key ? "on" : ""} onClick={() => setPick(c)}>
                      <b>{c.name}</b>
                      <span>{Math.round(c.w * 100)} × {Math.round(c.d * 100)} cm</span>
                    </button>
                  ))}
                  {cat === "Özel" && custom.length === 0 && <div className="muted small">Henüz özel eşyan yok. Aşağıdan ekle.</div>}
                </div>
                <h4>Özel eşya ekle (kendi ölçünle)</h4>
                <label className="edge"><span>Ad</span><input value={cust.name} placeholder="Örn. Dolap" onChange={(e) => setCust({ ...cust, name: e.target.value })} /></label>
                <div className="row3">
                  <label>Genişlik (cm)<input inputMode="decimal" value={cust.w} onChange={(e) => setCust({ ...cust, w: e.target.value })} /></label>
                  <label>Derinlik (cm)<input inputMode="decimal" value={cust.d} onChange={(e) => setCust({ ...cust, d: e.target.value })} /></label>
                  <label>Yükseklik (cm)<input inputMode="decimal" value={cust.h} onChange={(e) => setCust({ ...cust, h: e.target.value })} /></label>
                </div>
                <label className="edge"><span>Renk</span><input type="color" value={cust.color} onChange={(e) => setCust({ ...cust, color: e.target.value })} /></label>
                <button className="primary" onClick={addCustom}>Listeye ekle ve seç</button>
                {pick && (
                  <div className="muted small">Seçili: <b>{pick.name}</b>. Yerleştirmek için plana dokun. Bitirince Esc veya başka bir araç seç.</div>
                )}
              </>
            )}

            {/* --- Eşya özellikleri --- */}
            {tool !== "plot" && selItem && (
              <>
                <h3>{selItem.name}</h3>
                <label className="edge">
                  <span>Ad</span>
                  <input value={selItem.name} onChange={(e) => patchItem(selItem.id, (q) => ({ ...q, name: e.target.value }))} />
                </label>
                <NumField key={selItem.id + ":w:" + selItem.w} label="Genişlik (cm)" value={selItem.w * 100} decimals={0}
                  onCommit={(v) => patchItem(selItem.id, (q) => ({ ...q, w: round3(Math.max(0.05, Math.min(20, v / 100))) }))} />
                <NumField key={selItem.id + ":d:" + selItem.d} label="Derinlik (cm)" value={selItem.d * 100} decimals={0}
                  onCommit={(v) => patchItem(selItem.id, (q) => ({ ...q, d: round3(Math.max(0.05, Math.min(20, v / 100))) }))} />
                <NumField key={selItem.id + ":h:" + selItem.h} label="Yükseklik (cm)" value={selItem.h * 100} decimals={0}
                  onCommit={(v) => patchItem(selItem.id, (q) => ({ ...q, h: round3(Math.max(0.01, Math.min(5, v / 100))) }))} />
                <NumField key={selItem.id + ":r:" + selItem.rot} label="Açı (derece)" value={selItem.rot || 0.0001} decimals={0}
                  onCommit={(v) => patchItem(selItem.id, (q) => ({ ...q, rot: ((Math.round(v) % 360) + 360) % 360 }))} />
                <label className="edge">
                  <span>Renk</span>
                  <input type="color" value={selItem.color} onChange={(e) => patchItem(selItem.id, (q) => ({ ...q, color: e.target.value }))} />
                </label>
                <div className="row">
                  <button onClick={() => patchItem(selItem.id, (q) => ({ ...q, rot: (q.rot + 90) % 360 }))}>↻ 90° döndür</button>
                  <button onClick={() => dupItem(selItem)}>Çoğalt</button>
                </div>
                <div className="muted small">Eşyayı sürükleyerek taşı.</div>
                <button className="danger" onClick={deleteSel}>Eşyayı sil</button>
              </>
            )}

            {/* --- Çevre listesi --- */}
            {tool === "env" && !selEnv && (
              <>
                <h3>Çevre nesneleri</h3>
                {renderOutBox()}
                {renderLandBox()}
                <div className="catgrid">
                  {ENV_KINDS.map((k) => (
                    <button key={k.kind} className={envPick === k.kind ? "on" : ""} onClick={() => setEnvPick(k.kind)}>
                      <b>{k.name}</b>
                      <span>{k.w} × {k.d} m</span>
                    </button>
                  ))}
                </div>
                {envPick ? (
                  <div className="muted small">Seçili: <b>{ENV_KINDS.find((q) => q.kind === envPick)?.name}</b>. Yerleştirmek için plana dokun. Bitirince Esc veya başka bir araç seç.</div>
                ) : (
                  <div className="muted small">Arsanın dışına da koyabilirsin (yol, komşu bina). Yerleştirdikten sonra boyutunu ve rengini değiştirebilirsin.</div>
                )}
                <div className="muted small">{env.objs.length} çevre nesnesi var.</div>
              </>
            )}

            {/* --- Çevre nesnesi özellikleri --- */}
            {tool !== "plot" && selEnv && (
              <>
                <h3>{selEnv.name}</h3>
                <label className="edge">
                  <span>Ad</span>
                  <input value={selEnv.name} onChange={(e) => patchEnv(selEnv.id, (q) => ({ ...q, name: e.target.value }))} />
                </label>
                <NumField key={selEnv.id + ":w:" + selEnv.w} label="Genişlik (m)" value={selEnv.w} onCommit={(v) => patchEnv(selEnv.id, (q) => ({ ...q, w: round3(Math.min(200, v)) }))} />
                <NumField key={selEnv.id + ":d:" + selEnv.d} label="Derinlik (m)" value={selEnv.d} onCommit={(v) => patchEnv(selEnv.id, (q) => ({ ...q, d: round3(Math.min(200, v)) }))} />
                <NumField key={selEnv.id + ":h:" + selEnv.h} label="Yükseklik (m)" value={selEnv.h} onCommit={(v) => patchEnv(selEnv.id, (q) => ({ ...q, h: round3(Math.min(50, v)) }))} />
                <NumField key={selEnv.id + ":r:" + selEnv.rot} label="Açı (derece)" value={selEnv.rot || 0.0001} decimals={0}
                  onCommit={(v) => patchEnv(selEnv.id, (q) => ({ ...q, rot: ((Math.round(v) % 360) + 360) % 360 }))} />
                <label className="edge">
                  <span>Renk</span>
                  <input type="color" value={selEnv.color} onChange={(e) => patchEnv(selEnv.id, (q) => ({ ...q, color: e.target.value }))} />
                </label>
                {isGate(selEnv) && gateKeyOf(selEnv.name) !== "normal" && (
                  <button className="remote" onClick={toggleGate}>📡 Kumanda: {gateOpen(selEnv.name) ? "Kapıyı kapat" : "Kapıyı aç"}</button>
                )}
                <div className="row">
                  <button onClick={() => patchEnv(selEnv.id, (q) => ({ ...q, rot: (q.rot + 90) % 360 }))}>↻ 90° döndür</button>
                  <button onClick={() => dupEnv(selEnv)}>Çoğalt</button>
                </div>
                <div className="muted small">Nesneyi sürükleyerek taşı.</div>
                <button className="danger" onClick={deleteSel}>Nesneyi sil</button>
              </>
            )}

            {/* --- Merdiven --- */}
            {tool !== "plot" && selStair && (
              <>
                <h3>Merdiven</h3>
                {selStair.ext && <div className="muted small">🪜 Dış merdiven: zeminden bu katın döşemesine çıkar, üstünde sahanlık ve korkuluk vardır.</div>}
                {!selStair.ext && <label className="edge">
                  <span>Tür</span>
                  <select value={selStair.kind} onChange={(e) => patchStair(selStair.id, (q) => ({ ...q, kind: e.target.value as Stair["kind"] }))}>
                    <option value="straight">Düz</option>
                    <option value="L">L şeklinde</option>
                    <option value="U">U şeklinde</option>
                    <option value="spiral">Sarmal</option>
                  </select>
                </label>}
                <NumField key={selStair.id + ":w:" + selStair.w} label="Genişlik (cm)" value={selStair.w * 100} decimals={0}
                  onCommit={(v) => patchStair(selStair.id, (q) => ({ ...q, w: round3(Math.max(0.6, Math.min(2, v / 100))) }))} />
                <div className="row">
                  <button onClick={() => patchStair(selStair.id, (q) => ({ ...q, rot: (q.rot + 90) % 360 }))}>↻ 90° döndür</button>
                  <button onClick={() => patchStair(selStair.id, (q) => ({ ...q, mirror: !q.mirror }))}>Aynala</button>
                </div>
                {(() => {
                  const rise = stairRise(full, fi, selStair);
                  const ck = stairCheck(rise, selStair);
                  const bx = stairBox(selStair, rise);
                  const manual = !!(selStair.risers || selStair.tread);
                  return (<>
                    <NumField key={selStair.id + ":n:" + ck.risers} label={"Basamak sayısı" + (selStair.risers ? "" : " (otomatik)")} value={ck.risers} decimals={0}
                      onCommit={(v) => patchStair(selStair.id, (q) => ({ ...q, risers: Math.max(3, Math.min(30, Math.round(v))) }))} />
                    <NumField key={selStair.id + ":r:" + ck.riser} label="Basamak yüksekliği (cm)" value={ck.riser * 100} decimals={1}
                      onCommit={(v) => { if (v > 5) patchStair(selStair.id, (q) => ({ ...q, risers: Math.max(3, Math.min(30, Math.round(rise / (v / 100)))) })); }} />
                    <NumField key={selStair.id + ":t:" + ck.tread} label={"Basamak derinliği (cm)" + (selStair.tread ? "" : " (otomatik)")} value={ck.tread * 100} decimals={0}
                      onCommit={(v) => patchStair(selStair.id, (q) => ({ ...q, tread: round3(Math.max(0.2, Math.min(0.4, v / 100))) }))} />
                    <div className={"stairsum " + (ck.ok ? "ok" : "bad")}>
                      {ck.risers} basamak × {fmt(ck.riser * 100, 1)} cm = <b>{fmt(rise * 100, 0)} cm</b> {ck.ok ? "✓ rahat" : "⚠️"}
                      <div className="small">Adım ölçüsü (2×yükseklik + derinlik): {fmt(ck.blondel * 100, 0)} cm · kapladığı yer {fmt(bx.W)} × {fmt(bx.D)} m</div>
                      {ck.msgs.map((m) => (<div key={m} className="small">{m}</div>))}
                    </div>
                    {manual && <button onClick={() => patchStair(selStair.id, (q) => ({ ...q, risers: undefined, tread: undefined }))}>↺ Otomatik hesapla</button>}
                  </>);
                })()}
                {selStair.ext && stairRise(full, fi, selStair) <= 0.31 && <div className="warnbox">⚠️ Çıkılacak yükseklik yok. Yapı panelinden kaide yüksekliğini gir ya da bu merdiveni üst kata koy.</div>}
                <div className="muted small">Basamak sayısı, {selStair.ext ? "zeminden bu katın döşemesine olan yükseklikten" : "bu katın yüksekliğinden"} ({fmt(stairRise(full, fi, selStair) * 100, 0)} cm) hesaplanır. Üst katta merdiven boşluğu kesikli çizgiyle görünür.</div>
                <button className="danger" onClick={deleteSel}>Merdiveni sil</button>
              </>
            )}

            {tool !== "plot" && selBal && (() => {
              const bw = data.walls.find((q) => q.id === selBal.wall);
              const L = bw ? Math.hypot(bw.b.x - bw.a.x, bw.b.y - bw.a.y) : 0;
              const patch = (f: (q: Balcony) => Balcony) => apply({ ...data, balconies: (data.balconies ?? []).map((q) => (q.id === selBal.id ? f(q) : q)) });
              return (
                <>
                  <h3>Balkon</h3>
                  <NumField key={selBal.id + ":w:" + selBal.w} label="Genişlik (cm)" value={selBal.w * 100} decimals={0}
                    onCommit={(v) => patch((q) => { const w2 = round3(Math.max(0.6, Math.min(L || 8, v / 100))); return { ...q, w: w2, pos: round3(Math.max(w2 / 2, Math.min(L - w2 / 2, q.pos))) }; })} />
                  <NumField key={selBal.id + ":d:" + selBal.d} label="Dışarı çıkma (cm)" value={selBal.d * 100} decimals={0}
                    onCommit={(v) => patch((q) => ({ ...q, d: round3(Math.max(0.6, Math.min(4, v / 100))) }))} />
                  <NumField key={selBal.id + ":p:" + selBal.pos} label="Duvar başından konum (cm)" value={selBal.pos * 100} decimals={0}
                    onCommit={(v) => patch((q) => ({ ...q, pos: round3(Math.max(q.w / 2, Math.min(L - q.w / 2, v / 100))) }))} />
                  <label className="edge">
                    <span>Korkuluk</span>
                    <select value={selBal.rail} onChange={(e) => patch((q) => ({ ...q, rail: e.target.value as Balcony["rail"] }))}>
                      {BALCONY_RAILS.map(([k, n]) => (<option key={k} value={k}>{n}</option>))}
                    </select>
                  </label>
                  <NumField key={selBal.id + ":h:" + selBal.railH} label="Korkuluk yüksekliği (cm)" value={selBal.railH * 100} decimals={0}
                    onCommit={(v) => patch((q) => ({ ...q, railH: round3(Math.max(0.8, Math.min(1.4, v / 100))) }))} />
                  <NumField key={selBal.id + ":t:" + selBal.slabT} label="Döşeme kalınlığı (cm)" value={selBal.slabT * 100} decimals={0}
                    onCommit={(v) => patch((q) => ({ ...q, slabT: round3(Math.max(0.1, Math.min(0.4, v / 100))) }))} />
                  <div className="row">
                    <button onClick={() => patch((q) => ({ ...q, side: (q.side === 1 ? -1 : 1) as 1 | -1 }))}>⇄ Diğer yöne çevir</button>
                  </div>
                  <div className="stats">
                    <div><span>Alan</span><b>{fmt(selBal.w * selBal.d)} m²</b></div>
                    <div><span>Korkuluk</span><b>{fmt(selBal.w + 2 * selBal.d)} m</b></div>
                  </div>
                  <div className="muted small">Balkon kapısı için aynı duvara Kapı aracıyla kapı ekle. Korkuluk yüksekliği yönetmeliklerde en az 100 cm istenir.</div>
                  <button className="danger" onClick={deleteSel}>Balkonu sil</button>
                </>
              );
            })()}

            {/* --- Yapı: temel, şap, beton, direk --- */}
            {tool === "build" && (() => {
              const b = full.build ?? defaultBuild();
              const setB = (patch: Partial<typeof b>) => apply({ ...data, build: { ...b, ...patch } });
              const manual = (data.cols ?? []).length;
              const total = floorCols(full, fi).length;
              return (
                <>
                  <h3>Yapı: temel, şap, beton, direk</h3>
                  <div className="muted small">Burada yaptığın ayarlar 3D'deki <b>🏗️ İnşaat aşamaları</b>nda ve metrajda kullanılır.</div>
                  <h4>Temel</h4>
                  <label className="edge">
                    <span>Temel türü</span>
                    <select value={b.foundation} onChange={(e) => setB({ foundation: e.target.value as typeof b.foundation })}>
                      <option value="strip">Şerit temel (duvar altı)</option>
                      <option value="raft">Radye (tüm zemin)</option>
                      <option value="none">Temel yok</option>
                    </select>
                  </label>
                  {b.foundation === "strip" && (
                    <>
                      <NumField key={"fd" + b.fDepth} label="Temel derinliği (cm)" value={b.fDepth * 100} decimals={0} onCommit={(v) => setB({ fDepth: round3(Math.max(0.3, Math.min(2.5, v / 100))) })} />
                      <NumField key={"fw" + b.fWidth} label="Temel genişliği (cm)" value={b.fWidth * 100} decimals={0} onCommit={(v) => setB({ fWidth: round3(Math.max(0.3, Math.min(1.5, v / 100))) })} />
                    </>
                  )}
                  <h4>Kaide (yükseltilmiş temel)</h4>
                  <NumField key={"pl" + b.plinth} label="Ev zeminden ne kadar yüksekte (cm)" value={b.plinth * 100} decimals={0} onCommit={(v) => setB({ plinth: round3(Math.max(0, Math.min(2.5, v / 100))) })} />
                  {b.plinth > 0 && (
                    <label className="edge">
                      <span>Kaide görünümü</span>
                      <select value={b.plinthTex} onChange={(e) => setB({ plinthTex: e.target.value as typeof b.plinthTex })}>
                        <option value="concrete">Beton (gri)</option>
                        <option value="stone">Taş kaplama</option>
                      </select>
                    </label>
                  )}
                  <div className="muted small">0 = ev zeminle aynı seviyede. Yükseltirsen ev bu kadar yukarıdan başlar; girişe çıkmak için <b>Dış merdiven</b> aracını kullan.</div>
                  <h4>Zemin ve katlar</h4>
                  <label className="chk"><input type="checkbox" checked={b.screed} onChange={(e) => setB({ screed: e.target.checked })} /> Zemin betonu ve şap</label>
                  <NumField key={"sl" + b.slabT} label="Kat betonu kalınlığı (cm)" value={b.slabT * 100} decimals={0} onCommit={(v) => setB({ slabT: round3(Math.max(0.1, Math.min(0.4, v / 100))) })} />
                  <label className="chk"><input type="checkbox" checked={b.topSlab} onChange={(e) => setB({ topSlab: e.target.checked })} /> En üst kata da tavan betonu at</label>
                  <h4>Direkler (kolonlar)</h4>
                  <label className="chk"><input type="checkbox" checked={b.autoCols} onChange={(e) => setB({ autoCols: e.target.checked })} /> Köşelere ve uzun duvarlara otomatik direk</label>
                  <NumField key={"cs" + b.colSize} label="Direk kenarı (cm)" value={b.colSize * 100} decimals={0} onCommit={(v) => setB({ colSize: round3(Math.max(0.15, Math.min(0.6, v / 100))) })} />
                  <div className="stats">
                    <div><span>Bu katta direk</span><b>{total}</b></div>
                    <div><span>Elle koyduğun</span><b>{manual}</b></div>
                  </div>
                  {manual > 0 && <button onClick={() => apply({ ...data, cols: [] })}>Elle koyduğum direkleri sil</button>}
                  <div className="muted small">Mavi kare: elle koyduğun, gri kare: otomatik. Plana dokunarak direk ekle; elle koyduğuna tekrar dokunursan silinir.</div>
                </>
              );
            })()}

            {/* --- Çatı --- */}
            {tool === "roof" && (
              <>
                <h3>Çatı</h3>
                <label className="edge">
                  <span>Tür</span>
                  <select value={full.roof.kind} onChange={(e) => apply({ ...data, roof: { ...full.roof, kind: e.target.value as FullData["roof"]["kind"] } })}>
                    <option value="none">Çatı yok (3D'de çatı görünmez)</option>
                    <option value="gable">Beşik (iki yöne eğimli)</option>
                    <option value="hip">Kırma (dört yöne eğimli)</option>
                    <option value="pyramid">Piramit (4 yön, tek tepe)</option>
                    <option value="halfhip">Yarım kırma</option>
                    <option value="mansard">Mansard (kırık, 4 yön)</option>
                    <option value="shed">Tek eğimli</option>
                    <option value="flat">Düz</option>
                  </select>
                </label>
                {full.roof.kind === "none" && <div className="muted small">Çatı eklenmedi. 3D görünümde ev çatısız görünür. Çatı istersen yukarıdan bir tür seç.</div>}
                {full.roof.kind !== "none" && (
                  <>
                {full.roof.kind !== "flat" && (
                  <NumField key={"pitch" + full.roof.pitch} label="Eğim (derece)" value={full.roof.pitch} decimals={0}
                    onCommit={(v) => apply({ ...data, roof: { ...full.roof, pitch: Math.max(5, Math.min(70, Math.round(v))) } })} />
                )}
                <NumField key={"ov" + full.roof.overhang} label="Saçak çıkıntısı (cm)" value={full.roof.overhang * 100} decimals={0}
                  onCommit={(v) => apply({ ...data, roof: { ...full.roof, overhang: round3(Math.max(0, Math.min(2, v / 100))) } })} />
                {(full.roof.kind === "gable" || full.roof.kind === "hip" || full.roof.kind === "pyramid" || full.roof.kind === "halfhip" || full.roof.kind === "mansard" || full.roof.kind === "shed") && (
                  <label className="edge">
                    <span>Mahya yönü</span>
                    <select value={full.roof.ridge} onChange={(e) => apply({ ...data, roof: { ...full.roof, ridge: e.target.value as FullData["roof"]["ridge"] } })}>
                      <option value="auto">Otomatik (uzun kenar)</option>
                      <option value="x">Yatay (sağ-sol)</option>
                      <option value="y">Dikey (yukarı-aşağı)</option>
                    </select>
                  </label>
                )}
                <label className="edge">
                  <span>Kaplama (3D)</span>
                  <select value={full.roof.tex} onChange={(e) => apply({ ...data, roof: { ...full.roof, tex: e.target.value } })}>
                    {ROOF_TEX.map(([k, l]) => (<option key={k} value={k}>{l}</option>))}
                  </select>
                </label>
                <label className="edge">
                  <span>Renk</span>
                  <input type="color" value={full.roof.color} onChange={(e) => apply({ ...data, roof: { ...full.roof, color: e.target.value } })} />
                </label>
                {(() => {
                  const ri = roofInfo(full);
                  if (!ri) return <div className="muted small">Çatıyı görmek için önce duvarları çiz.</div>;
                  return (
                    <>
                      <div className="stats">
                        <div><span>Tepe yüksekliği</span><b>{full.roof.kind === "flat" ? "—" : fmt(ri.ridgeHeight) + " m"}</b></div>
                        <div><span>Tavan arası ({fmt(ATTIC_MIN)} m üstü)</span><b>{ri.usable > 0 ? fmt(ri.usable) + " m²" : "yok"}</b></div>
                      </div>
                      <div className="muted small">Çatı, en üst katın dış sınırına göre hesaplanır; L, T, U gibi şekillerde her kanada ayrı çatı kurulur. Tavan arasını kat olarak kullanmak istersen “+ Kat” ile ekleyip duvarlarını alt kattan kopyalayabilirsin.</div>
                    </>
                  );
                })()}
                  </>
                )}
              </>
            )}

            {/* --- Genel --- */}
            {tool !== "plot" && tool !== "roof" && tool !== "build" && tool !== "balcony" && tool !== "furn" && tool !== "env" && !selWall && !selOp && !selRoom && !selStair && !selBal && !selItem && !selEnv && (
              <>
                <h3>{data.name}</h3>
                <label className="edge">
                  <span>Kat adı</span>
                  <input value={data.name} onChange={(e) => setData({ ...data, name: e.target.value })} onBlur={() => bump((n) => n + 1)} />
                </label>
                <NumField key={"fh" + fi + data.height} label="Tavan / kat yüksekliği (cm)" value={data.height * 100} decimals={0}
                  onCommit={(v) => apply({ ...data, height: round3(Math.max(2, Math.min(5, v / 100))) })} />
                <div className="row">
                  {fi > 0 && <button onClick={copyBelow}>Alt katın duvarlarını kopyala</button>}
                  {full.floors.length > 1 && <button className="danger" onClick={deleteFloor}>Bu katı sil</button>}
                </div>
                <div className="outbox movebox">
                  <div className="outrow"><b>🏠 Evi taşı / yönünü değiştir</b></div>
                  <div className="outrow mvbtns">
                    <button onClick={() => nudgeHouse(-1, 0)} aria-label="Batıya 1 m">◀</button>
                    <button onClick={() => nudgeHouse(0, -1)} aria-label="Kuzeye 1 m">▲</button>
                    <button onClick={() => nudgeHouse(0, 1)} aria-label="Güneye 1 m">▼</button>
                    <button onClick={() => nudgeHouse(1, 0)} aria-label="Doğuya 1 m">▶</button>
                    <button onClick={() => nudgeHouse(0, 0, -5)} aria-label="Sola döndür">⟲ 5°</button>
                    <button onClick={() => nudgeHouse(0, 0, 5)} aria-label="Sağa döndür">⟳ 5°</button>
                  </div>
                  <div className="muted small">Her tık 1 m / 5°. Geri al çalışır. 3D'de “Evin yerini değiştir” ile sürükleyebilirsin.</div>
                </div>
                {renderOutBox()}
                {renderLandBox()}
                <div className="stats">
                  <div><span>Arsa</span><b>{plot.closed ? fmt(area(plot.points)) + " m²" : "—"}</b></div>
                  <div><span>Oda toplamı</span><b>{fmt(totalRoomArea)} m²</b></div>
                </div>
                <NumField key={"dt" + data.defT} label="Yeni duvar kalınlığı (cm)" value={data.defT * 100} decimals={0}
                  onCommit={(v) => apply({ ...data, defT: round3(Math.max(0.05, Math.min(1.5, v / 100))) })} />
                <div className="muted small">
                  {walls.length} duvar · {openings.filter((o) => o.kind === "door").length} kapı · {openings.filter((o) => o.kind === "window").length} pencere · {rooms.length} oda · {items.length} eşya
                </div>
                {tool === "select" && walls.length === 0 && <div className="muted small">Başlamak için “Duvar” aracını seç.</div>}
              </>
            )}
            </>)}
            <div className="ver pushb">Köy Evi Tasarım {VERSION}</div>
          </aside>
        )}
      </div>
    </div>
  );
}

