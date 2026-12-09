"use client";
import { alongWall, opAt } from "@/lib/opHit";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { FullData } from "@/lib/types";
import { terrainFn } from "@/lib/terrain";
import { buildHouse, disposeTree, fadeOccluders, floorBases, roomAtPoint, setNight, setSecPlane, type V3 } from "@/lib/scene3d";
import dynamic from "next/dynamic";
import type { PhotoCam } from "@/lib/photo";
import { buildTour, type Tour } from "@/lib/tour3d";
import { applyLookSun, disposeLook, renderLook, resizeLook, setLookClip, setupLook, type Look } from "@/lib/look";

const Photo = dynamic(() => import("./Photo"), { ssr: false });

export type Preset = "corner" | "front" | "side" | "top" | "keep";

export type Pick3 =
  | { k: "wall"; id: string; face: "ext" | "int" | "side"; floor: number }
  | { k: "room"; id: string; floor: number }
  | { k: "area"; floor: number; x: number; y: number }
  | { k: "land"; x: number; y: number }
  | { k: "item"; id: string; floor: number }
  | { k: "roof" }
  | { k: "env"; id: string }
  | { k: "op"; id: string; floor: number }
  | { k: "stair"; id: string; floor: number }
  | { k: "balcony"; id: string; floor: number }
  | { k: "porch"; id: string; floor: number }
  | { k: "awning"; id: string; floor: number };

export type Walk = { x: number; y: number; floor: number; yaw: number } | null;

type Api = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  look: Look;
  lamp: THREE.PointLight;
  root: THREE.Group | null;
  hl: THREE.Object3D | null;
  render: () => void;
  framed: boolean;
  secPlane: THREE.Plane;
  bounds: THREE.Box3;
  houseBox?: THREE.Box3;
  kick: () => void;
  userMoved: boolean;
};

export type View3DCmd = { preset: Preset; n: number; /** plan noktasına yakından bak (odaya gir) */ focus?: { x: number; y: number; h: number; r: number } };

export default function View3D({ roomDrag, onRoomMove, camKey, dims, drawOn, drawPrev, onDraw, onMenu, onOpMove, full, fi, v3: v3in, name, walk: walkIn, pan, sel, onPick, onExit, onWallH, onItemMove, onHouseDrag, onFly, onHouseMenu, hmOn, secPos = 0, secFlip = false, cmd }: { onFly?: () => void; /** seçili odayı tutup sürükleme (açıkken) */ roomDrag?: { floor: number; id: string } | null; onRoomMove?: (floor: number, id: string, dx: number, dy: number, phase: "start" | "move" | "end") => void; onHouseMenu?: () => void; hmOn?: boolean; full: FullData; fi: number; v3: V3; name: string; walk: Walk; pan: boolean; sel: Pick3 | null; onPick: (p: Pick3 | null) => void; onExit: () => void; onWallH?: (floor: number, id: string, h: number, phase: "start" | "move") => void; onItemMove?: (floor: number, id: string, x: number, y: number, phase: "start" | "move" | "end") => void; /** evi tutup sürükle: sol tuş/tek parmak = taşı (dx,dy metre), Shift/sağ tuş = döndür (dx,dy ekran pikseli) */ onHouseDrag?: (kind: "move" | "rot", dx: number, dy: number, phase: "start" | "move" | "end") => void; secPos?: number; secFlip?: boolean; cmd?: View3DCmd; /** kamera yeniden kadrajı bu anahtar değişince olur (çizim modu değişince olmaz) */ camKey?: string; /** duvar ölçü etiketlerini göster (seçili kat) */ dims?: boolean; /** 3D çizim modu: zemine tıklayarak duvar/oda */ drawOn?: boolean; drawPrev?: { x: number; y: number }[] | null; onDraw?: (x: number, y: number, phase: "move" | "click" | "end") => void; /** sağ tık (kısa): menü aç */ onMenu?: (p: Pick3 | null, pt: { x: number; y: number; h: number } | null, floor: number, cx: number, cy: number) => void; /** kapı/pencereyi duvar boyunca kaydır */ onOpMove?: (floor: number, id: string, pos: number, phase: "start" | "move" | "end") => void }) {
  const host = useRef<HTMLDivElement>(null);
  const compass = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const viewKey = useRef("");
  const fullRef = useRef(full);
  fullRef.current = full;
  const onHouseDragRef = useRef(onHouseDrag);
  onHouseDragRef.current = onHouseDrag;
  /* ---------- 3D tur: girişten başlayıp tüm odaları otomatik gezer ---------- */
  const [tourWalk, setTourWalk] = useState<Walk>(null);
  const tourRef = useRef<Tour | null>(null);
  const tourTxt = useRef<HTMLSpanElement>(null);
  const tourSeek = useRef<HTMLInputElement>(null);
  const tourT = useRef(0);
  const tourPlay = useRef(false);
  const tourDirty = useRef(false);
  const tourScrub = useRef(false);
  const tourShow = useRef<((t: number) => void) | null>(null);
  const [tourPlaying, setTourPlaying] = useState(false);
  const walk: Walk = walkIn ?? tourWalk;
  const touring = !walkIn && !!tourWalk;
  const v3 = useMemo<V3>(() => (touring ? { ...v3in, floors: "all", sec: "none", cut: false } : v3in), [v3in, touring]);
  const walkRef = useRef(walk);
  walkRef.current = walk;
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const selRef = useRef(sel);
  selRef.current = sel;
  const onWallHRef = useRef(onWallH);
  onWallHRef.current = onWallH;
  const drawOnRef = useRef(drawOn);
  drawOnRef.current = drawOn;
  const onDrawRef = useRef(onDraw);
  onDrawRef.current = onDraw;
  const fiRef = useRef(fi);
  fiRef.current = fi;
  const onMenuRef = useRef(onMenu);
  onMenuRef.current = onMenu;
  const onOpMoveRef = useRef(onOpMove);
  onOpMoveRef.current = onOpMove;
  const onItemMoveRef = useRef(onItemMove);
  const roomDragRef = useRef(roomDrag);
  roomDragRef.current = roomDrag;
  const onRoomMoveRef = useRef(onRoomMove);
  onRoomMoveRef.current = onRoomMove;
  onItemMoveRef.current = onItemMove;
  const handle = useRef<HTMLDivElement>(null);
  const placeRef = useRef<() => void>(() => {});
  const dimBox = useRef<HTMLDivElement>(null);
  const dimsRef = useRef(dims);
  dimsRef.current = dims;
  /** her çizimde: seçili kattaki duvarların ortasına uzunluk etiketi */
  const labelsRef = useRef<() => void>(() => {});
  labelsRef.current = () => {
    const box = dimBox.current;
    const a = api.current;
    if (!box) return;
    const hs = (a as unknown as { house?: THREE.Object3D } | null)?.house;
    if (!dimsRef.current || !a || !hs || walkRef.current) { if (box.childElementCount) box.innerHTML = ""; return; }
    const f = fullRef.current;
    const fl = f.floors[fiRef.current];
    const base = floorBases(f)[fiRef.current] ?? 0;
    const W = a.renderer.domElement.clientWidth, H = a.renderer.domElement.clientHeight;
    const walls = (fl?.walls ?? []).filter((w) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) >= 0.5);
    const rooms = fl?.rooms ?? [];
    const total = walls.length + rooms.length;
    while (box.childElementCount < total) box.appendChild(document.createElement("span"));
    while (box.childElementCount > total) box.lastChild!.remove();
    rooms.forEach((r, k) => {
      const el = box.children[walls.length + k] as HTMLElement;
      el.className = "rname";
      const v = hs.localToWorld(new THREE.Vector3(r.seed.x, base + 0.3, r.seed.y)).project(a.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { el.style.display = "none"; return; }
      el.style.display = "";
      el.style.left = ((v.x + 1) / 2) * W + "px";
      el.style.top = ((1 - v.y) / 2) * H + "px";
      el.textContent = r.name;
    });
    walls.forEach((w, i) => {
      const el = box.children[i] as HTMLElement;
      el.className = "";
      const v = hs.localToWorld(new THREE.Vector3((w.a.x + w.b.x) / 2, base + (w.h ?? fl.height) + 0.2, (w.a.y + w.b.y) / 2)).project(a.camera);
      if (v.z > 1 || v.x < -1.05 || v.x > 1.05 || v.y < -1.05 || v.y > 1.05) { el.style.display = "none"; return; }
      el.style.display = "";
      el.style.left = ((v.x + 1) / 2) * W + "px";
      el.style.top = ((1 - v.y) / 2) * H + "px";
      el.textContent = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y).toFixed(2).replace(".", ",") + " m";
    });
  };
  /** seçili duvarın üst orta noktasını ekrana yansıt, tutamacı oraya koy */
  const wallTop = (H?: number) => {
    const a = api.current, sl = selRef.current, h = handle.current, hs = host.current;
    if (!a || !h || !hs || !sl || sl.k !== "wall") return null;
    const f = fullRef.current;
    const fl = f.floors[sl.floor];
    const w = fl?.walls.find((q) => q.id === sl.id);
    if (!w) return null;
    const base = floorBases(f)[sl.floor];
    const hh = H ?? w.h ?? fl.height;
    const r = hs.getBoundingClientRect();
    const proj = (y: number) => {
      const v = new THREE.Vector3((w.a.x + w.b.x) / 2, base + y, (w.a.y + w.b.y) / 2).project(a.camera);
      return { x: (v.x * 0.5 + 0.5) * r.width, y: (-v.y * 0.5 + 0.5) * r.height, z: v.z };
    };
    return { top: proj(hh), bot: proj(0), h: hh, floor: sl.floor, id: sl.id };
  };
  placeRef.current = () => {
    const h = handle.current;
    if (!h) return;
    const t = wallTop();
    if (!t || walk || t.top.z > 1) {
      h.style.display = "none";
      return;
    }
    h.style.display = "flex";
    h.style.left = t.top.x + "px";
    h.style.top = t.top.y + "px";
  };
  const secPosRef = useRef(secPos);
  secPosRef.current = secPos;
  const secFlipRef = useRef(secFlip);
  secFlipRef.current = secFlip;
  const secRef = useRef(v3.sec);
  secRef.current = v3.sec;
  // yürürken duvardan geç
  const ghost = true; // serbest uçuş her zaman açık: duvarlardan geç, istediğin yere git
  const ghostRef = useRef(ghost);
  ghostRef.current = ghost;
  const ws = useRef({ yaw: 0, pitch: 0, x: 0, z: 0, y: 1.6, fov: 70 });
  const held = useRef(new Set<string>());
  const raf = useRef(0);
  const adaptRef = useRef<((t: number) => void) | null>(null);
  const motionRef = useRef<{ start: () => void; end: () => void } | null>(null);
  const pivotRef = useRef<((cx: number, cy: number) => void) | null>(null);
  const [hq, setHq] = useState(() => {
    try {
      return localStorage.getItem("kte_q") !== "low";
    } catch {
      return true;
    }
  });
  const [photo, setPhoto] = useState<{ cam: PhotoCam; inside: { floor: number } | null; aspect: number } | null>(null);
  const hqRef = useRef(hq);
  hqRef.current = hq;

  // güneş dışındaki her şey değişirse sahne yeniden kurulur
  const key = useMemo(() => JSON.stringify([full.plot, full.floors, full.roof, full.fin, full.env.objs, full.custom]), [full]);

  /* ---------- kurulum ---------- */
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2);
    renderer.setPixelRatio(dpr);
    renderer.localClippingEnabled = true;
    renderer.domElement.className = "v3cv";
    el.insertBefore(renderer.domElement, el.firstChild);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog("#cfdbe6", 120, 640);
    const look = setupLook(renderer, scene, { shadow: coarse ? 2048 : 4096, composer: true, msaa: coarse ? 2 : 4 });
    // gölge haritası her karede değil, yalnızca sahne / güneş değişince hesaplanır
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    // iç mekân lambası (yalnızca odaya girince yanar)
    const lamp = new THREE.PointLight("#ffe4bd", 0, 14, 1.4);
    scene.add(lamp);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
    camera.rotation.order = "YXZ";
    camera.position.set(18, 14, 18);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 1;
    controls.maxDistance = 250;
    controls.screenSpacePanning = true;
    // sol / orta tuş: döndür (360°), sağ tuş: kaydır; iki parmak: yakınlaştır + döndür
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };

    const updCompass = () => {
      const c = compass.current;
      if (!c) return;
      const n = (fullRef.current.env.sun.north * Math.PI) / 180;
      const f = new THREE.Vector3();
      camera.getWorldDirection(f);
      f.y = 0;
      if (f.lengthSq() < 1e-6) f.set(0, 0, -1);
      f.normalize();
      const nx = Math.sin(n);
      const nz = -Math.cos(n);
      const sx = nx * -f.z + nz * f.x;
      const sy = nx * f.x + nz * f.z;
      c.style.transform = `rotate(${(Math.atan2(sx, sy) * 180) / Math.PI}deg)`;
    };
    // dokunmatik cihazda: hareket ederken hızlı çizim, durunca yüksek kalite
    let moving = false;
    let refineT = 0;
    (window as unknown as { __v3info?: () => unknown }).__v3info = () => {
      let nodes = 0;
      let meshes = 0;
      scene.traverse((o) => {
        nodes++;
        if ((o as THREE.Mesh).isMesh) meshes++;
      });
      const part = (o: THREE.Object3D | undefined) => {
        let m = 0;
        let pk = 0;
        o?.traverse((x) => {
          if ((x as THREE.Mesh).isMesh) {
            m++;
            if (x.userData.pick) pk++;
          }
        });
        return [m, pk];
      };
      const rc = (api.current as unknown as { root?: THREE.Object3D })?.root?.children;
      const kinds: Record<string, number[]> = {};
      const envG = rc?.[2];
      const objs = (fullRef.current.env.objs || []) as { id: string; kind: string }[];
      envG?.children.forEach((c) => {
        const o = objs.find((q) => q.id === c.userData.id);
        const k = o?.kind || "?";
        let m = 0;
        c.traverse((x) => (x as THREE.Mesh).isMesh && m++);
        (kinds[k] ||= [0, 0]);
        kinds[k][0]++;
        kinds[k][1] += m;
      });
      return { kinds, parts: (rc || []).map(part), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, nodes, meshes, geos: renderer.info.memory.geometries, dpr: renderer.getPixelRatio() };
    };
    const render = () => {
      // hareket ederken hızlı çizim (ortam gölgesi yok), durunca yüksek kalite
      const hq = hqRef.current && !(moving || held.current.size > 0);
      if (api.current) fadeOccluders(api.current.root, camera.position, api.current.houseBox ?? null, !walkRef.current);
      // hareket sırasında gökyüzü gölgelendiricisi kapalı, hazır bulanık gökyüzü arka plan (ekran kartını rahatlatır)
      const fast = moving || held.current.size > 0;
      if (look.sky.visible === fast) {
        look.sky.visible = !fast;
        scene.background = fast ? look.envRT?.texture ?? null : null;
      }
      const t0 = performance.now();
      renderLook(look, camera, hq);
      const w2 = window as unknown as { __rms?: number[] };
      (w2.__rms ||= []).push(performance.now() - t0);
      if (w2.__rms.length > 60) w2.__rms.shift();
      updCompass();
      placeRef.current();
      labelsRef.current();
      if (!hq && hqRef.current) {
        clearTimeout(refineT);
        refineT = window.setTimeout(() => {
          if (!moving && held.current.size === 0) {
            renderLook(look, camera, true);
          }
        }, 320);
      }
    };
    // kamera hareketinde: aynı karede gelen birden çok olayı tek çizime indir, yüksek çözünürlüklü ekranda hareket sırasında çözünürlüğü düşür
    let chRaf = 0;
    // uyarlanır çözünürlük: kareler uzun sürüyorsa hareket sırasında çözünürlük kademeli düşer, hızlanırsa geri artar
    let pScale = 1;
    let lastT = 0;
    let lastSet = 0;
    let ema = 16;
    // hareket sırasında çözünürlük: ekranın kendi oranından fazla düşmesin (bulanıklaşmasın), en az 0,9
    const motionPr = () => Math.max(Math.min(dpr, 0.9), dpr * pScale);
    const setDpr = (v: number) => {
      if (Math.abs(renderer.getPixelRatio() - v) < 0.01) return;
      renderer.setPixelRatio(v);
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w && h) renderer.setSize(w, h, false); // composer hareket sırasında kullanılmıyor, ona dokunma (yeniden tahsis takılma yapar)
    };
    const adapt = (now: number) => {
      if (lastT) {
        const d = now - lastT;
        if (d < 250) ema = ema * 0.8 + d * 0.2;
      }
      lastT = now;
      if (now - lastSet < 450) return;
      let ns = pScale;
      if (ema > 28) ns = Math.max(0.6, pScale * 0.85);
      else if (ema < 15 && pScale < 1) ns = Math.min(1, pScale * 1.15);
      if (Math.abs(ns - pScale) > 0.04) {
        pScale = ns;
        lastSet = now;
        setDpr(motionPr());
      }
    };
    adaptRef.current = adapt;
    const motionStart = () => {
      lastT = 0;
      ema = 16;
      setDpr(motionPr());
    };
    const motionEnd = () => {
      lastT = 0;
      setDpr(dpr);
    };
    motionRef.current = { start: motionStart, end: motionEnd };
    controls.addEventListener("change", () => {
      if (chRaf) return;
      chRaf = requestAnimationFrame((t) => {
        chRaf = 0;
        if (moving) adapt(t);
        render();
      });
    });
    // dönüş merkezi göstergesi (turuncu nokta): döndürürken nereye göre döndüğü görünsün
    const pivotDot = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: "#e0782a", depthTest: false, transparent: true, opacity: 0.9 }));
    pivotDot.renderOrder = 999;
    pivotDot.visible = false;
    scene.add(pivotDot);
    const showPivot = (on: boolean) => {
      pivotDot.visible = on;
      if (on) { pivotDot.position.copy(controls.target); pivotDot.scale.setScalar(Math.max(0.05, camera.position.distanceTo(controls.target) * 0.008)); }
    };
    controls.addEventListener("change", () => { if (pivotDot.visible) showPivot(true); });
    pivotRef.current = (cx: number, cy: number) => {
      const a = api.current;
      if (!a?.root) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
      let pt: THREE.Vector3 | null = null;
      for (const h of ray.intersectObject(a.root, true)) {
        const m = (h.object as THREE.Mesh).material as THREE.Material;
        if (!h.object.visible || (m && m.transparent && m.opacity < 0.5)) continue;
        pt = h.point; break;
      }
      if (!pt) pt = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (!pt) return;
      // görüntü zıplamasın: merkez, ekran ortasındaki bakış çizgisi üzerinde, imlecin altındaki şeyin derinliğinde
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      const d = pt.clone().sub(camera.position).dot(dir);
      if (d > 0.5 && d < 400) { controls.target.copy(camera.position).addScaledVector(dir, d); controls.update(); }
    };
    controls.addEventListener("start", () => {
      showPivot(true);
      moving = true;
      if (api.current) api.current.userMoved = true;
      motionStart();
    });
    controls.addEventListener("end", () => {
      showPivot(false);
      moving = false;
      motionEnd();
      render();
    });

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      resizeLook(look, w, h, dpr);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // kullanıcı henüz kamerayı oynatmadıysa, ekran boyutuna göre yeniden kadrajla
      const a = api.current;
      if (a && a.root && a.framed && !a.userMoved && !walkRef.current) frame(a, a.root.children[1], "corner");
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    /* ---------- yürüme döngüsü (klavye + ekran düğmeleri) ---------- */
    const applyLook = () => {
      const w = ws.current;
      camera.rotation.set(w.pitch, w.yaw, 0);
      camera.fov = w.fov;
      camera.updateProjectionMatrix();
    };
    let last = 0;
    let heldOn = false;
    const tick = (now: number) => {
      raf.current = 0;
      const wk = walkRef.current;
      if (!wk || held.current.size === 0) {
        if (heldOn) {
          heldOn = false;
          motionRef.current?.end();
          render();
        }
        return;
      }
      if (!heldOn) {
        heldOn = true;
        motionRef.current?.start();
      }
      const dt = Math.min(0.1, (now - (last || now)) / 1000);
      last = now;
      const w = ws.current;
      const h = held.current;
      if (h.has("tl")) w.yaw += 1.6 * dt;
      if (h.has("tr")) w.yaw -= 1.6 * dt;
      let mv = 0;
      let st = 0;
      if (h.has("f")) mv += 1;
      if (h.has("b")) mv -= 1;
      if (h.has("l")) st -= 1;
      if (h.has("r")) st += 1;
      const vy = (h.has("u") ? 1 : 0) - (h.has("d") ? 1 : 0);
      if (ghostRef.current && (mv || st || vy)) {
        // serbest uçuş (noclip): bakılan yöne uç, duvar/zemin/tavan engel değil
        const sp = 3.2 * dt;
        const cp = Math.cos(w.pitch);
        w.x += (-Math.sin(w.yaw) * cp * mv + Math.cos(w.yaw) * st) * sp;
        w.z += (-Math.cos(w.yaw) * cp * mv - Math.sin(w.yaw) * st) * sp;
        w.y = Math.max(0.15, Math.min(60, w.y + (Math.sin(w.pitch) * mv + vy) * sp));
        camera.position.set(w.x, w.y, w.z);
        lamp.position.set(w.x, w.y, w.z);
      } else if (mv || st) {
        const sp = 1.7 * dt;
        const nx = w.x + (-Math.sin(w.yaw) * mv + Math.cos(w.yaw) * st) * sp;
        const nz = w.z + (-Math.cos(w.yaw) * mv - Math.sin(w.yaw) * st) * sp;
        const fl = fullRef.current.floors[wk.floor];
        if (!blocked(fl, nx, w.z)) w.x = nx;
        if (!blocked(fl, w.x, nz)) w.z = nz;
        camera.position.set(w.x, w.y, w.z);
        lamp.position.x = w.x;
        lamp.position.z = w.z;
      }
      adaptRef.current?.(now);
      applyLook();
      render();
      raf.current = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!raf.current) {
        last = 0;
        raf.current = requestAnimationFrame(tick);
      }
    };
    api.current = { renderer, scene, camera, controls, look, lamp, root: null, hl: null, render, framed: false, secPlane: new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6), bounds: new THREE.Box3(), kick, userMoved: false };
    resize();

    /* ---------- dokunma / fare: seçme + gezinme ---------- */
    const dom = renderer.domElement;
    const ptrs = new Map<number, { x: number; y: number }>();
    let tap: { x: number; y: number; t: number; ok: boolean } | null = null;
    let pinch = 0;
    const ray = new THREE.Raycaster();
    /** imleç → seçili katın taban düzleminde plan koordinatı */
    const groundPt = (cx: number, cy: number) => {
      const a = api.current;
      const hs = (a as unknown as { house?: THREE.Object3D } | null)?.house;
      if (!a || !hs) return null;
      const base = floorBases(fullRef.current)[fiRef.current] ?? 0;
      const wy = hs.localToWorld(new THREE.Vector3(0, base, 0)).y;
      const pt = planePt(cx, cy, new THREE.Plane(new THREE.Vector3(0, 1, 0), -wy));
      if (!pt) return null;
      const l = hs.worldToLocal(pt.clone());
      return { x: l.x, y: l.z };
    };
    /** dünya noktası → plan koordinatı (x, y) + kat tabanından yükseklik (h) */
    const localPt = (o: THREE.Object3D, w: THREE.Vector3) => {
      let g: THREE.Object3D | null = o;
      while (g && typeof g.userData.floor !== "number") g = g.parent;
      const l = g ? g.worldToLocal(w.clone()) : w.clone();
      const fl = g ? (g.userData.floor as number) : -1;
      const base = fl >= 0 ? floorBases(fullRef.current)[fl] ?? 0 : 0;
      return { x: l.x, y: l.z, h: l.y - base, g };
    };
    const doPick = (cx: number, cy: number, menu = false) => {
      let curH: THREE.Intersection | null = null;
      let curF = -1;
      const emit = (p: Pick3 | null) => (menu ? onMenuRef.current?.(p, curH ? localPt(curH.object, curH.point) : null, curF, cx, cy) : onPickRef.current(p));
      const a = api.current;
      if (!a?.root) return;
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
      const hits = ray.intersectObject(a.root, true);
      const floorOf = (o: THREE.Object3D | null) => {
        for (let p: THREE.Object3D | null = o; p; p = p.parent) if (typeof p.userData.floor === "number") return p.userData.floor as number;
        return -1;
      };
      for (const h of hits) {
        const o = h.object as THREE.Mesh;
        const mt = o.material as THREE.Material;
        if (mt && mt.transparent && !(menu && floorOf(o) >= 0)) continue; // cam (menüde pencere camı da sayılır)
        curH = h;
        curF = floorOf(o);
        if (secRef.current !== "none" && a.secPlane.distanceToPoint(h.point) < -0.001) continue; // kesitle gizlenen parça
        let pk: { pick?: string; id?: string; ids?: string[]; face?: string } | null = null;
        for (let p: THREE.Object3D | null = o; p; p = p.parent) {
          if (p.userData.pick) {
            pk = p.userData;
            break;
          }
        }
        const fl = floorOf(o);
        if (pk?.pick === "wall" && pk.ids && h.faceIndex != null) {
          emit({ k: "wall", id: pk.ids[h.faceIndex], face: (pk.face as "ext" | "int" | "side") ?? "ext", floor: fl });
        } else if (pk?.pick === "room" && pk.ids && h.faceIndex != null) {
          emit({ k: "room", id: pk.ids[h.faceIndex], floor: fl });
        } else if (pk?.pick === "item") emit({ k: "item", id: pk.id!, floor: fl });
        else if ((pk?.pick === "stair" || pk?.pick === "balcony" || pk?.pick === "porch" || pk?.pick === "awning") && fl >= 0) emit({ k: pk.pick, id: pk.id!, floor: fl });
        else if (pk?.pick === "env") emit({ k: "env", id: pk.id! });
        else if (pk?.pick === "roof") emit({ k: "roof" });
        else if (fl >= 0 && h.face && h.face.normal.y > 0.5) {
          const rm = roomAtPoint(fullRef.current.floors[fl], h.point.x, h.point.z);
          emit(rm ? { k: "room", id: rm.id, floor: fl } : menu ? { k: "area", floor: fl, x: h.point.x, y: h.point.z } : null);
        } else if (menu && fl < 0 && !pk && h.face && h.face.normal.y > 0.5 && h.point.y < 0.5) {
          emit({ k: "land", x: h.point.x, y: h.point.z }); // boş arsa / zemin: sağ tık menüsü (garaj ekle)
        } else emit(null);
        return;
      }
      emit(null);
    };
    /* eşyayı 3D'de tutup sürükleme: yatay düzlemde kayar, planla eş zamanlı */
    let idrag: { floor: number; id: string; plane: THREE.Plane; ox: number; oy: number; pid: number; started: boolean } | null = null;
    const planePt = (cx: number, cy: number, plane: THREE.Plane) => {
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
      const v = new THREE.Vector3();
      return ray.ray.intersectPlane(plane, v) ? v : null;
    };
    const tryItemDrag = (e: PointerEvent) => {
      const a = api.current;
      if (!a?.root || !onItemMoveRef.current || walkRef.current || e.button !== 0) return;
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      for (const h of ray.intersectObject(a.root, true)) {
        const o = h.object as THREE.Mesh;
        const mt = o.material as THREE.Material;
        if (mt && mt.transparent) continue;
        let pk: { pick?: string; id?: string } | null = null;
        let fl = -1;
        for (let p: THREE.Object3D | null = o; p; p = p.parent) {
          if (!pk && p.userData.pick) pk = p.userData;
          if (fl < 0 && typeof p.userData.floor === "number") fl = p.userData.floor;
        }
        if ((pk?.pick !== "item" && pk?.pick !== "stair") || !pk.id || fl < 0) return;
        const flr = fullRef.current.floors[fl];
        const it = pk.pick === "item" ? flr?.items.find((q) => q.id === pk!.id) : flr?.stairs.find((q) => q.id === pk!.id);
        if (!it) return;
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -h.point.y);
        idrag = { floor: fl, id: pk.id, plane, ox: it.x - h.point.x, oy: it.y - h.point.z, pid: e.pointerId, started: false };
        return;
      }
    };
    /* seçili odayı sol tuşla tutup sürükleme (oda taşıma modu) */
    let rdrag: { floor: number; id: string; plane: THREE.Plane; x0: number; z0: number; pid: number; started: boolean } | null = null;
    const tryRoomDrag = (e: PointerEvent) => {
      const a = api.current;
      const rd = roomDragRef.current;
      if (!a?.root || !rd || !onRoomMoveRef.current || walkRef.current || e.button !== 0) return;
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      for (const h of ray.intersectObject(a.root, true)) {
        const mt = (h.object as THREE.Mesh).material as THREE.Material;
        if (mt && mt.transparent) continue;
        const lp = localPt(h.object, h.point);
        if (lp.g?.userData.floor !== rd.floor) return;
        const rm = roomAtPoint(fullRef.current.floors[rd.floor], lp.x, lp.y);
        if (!rm || rm.id !== rd.id) return;
        rdrag = { floor: rd.floor, id: rd.id, plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -h.point.y), x0: h.point.x, z0: h.point.z, pid: e.pointerId, started: false };
        return;
      }
    };
    /* kapı/pencereyi sol tuşla tutup duvar boyunca kaydırma */
    let odrag: { floor: number; id: string; wall: string; g: THREE.Object3D | null; plane: THREE.Plane; off: number; pid: number; started: boolean } | null = null;
    const tryOpDrag = (e: PointerEvent) => {
      const a = api.current;
      if (!a?.root || !onOpMoveRef.current || walkRef.current || e.button !== 0) return;
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      for (const h of ray.intersectObject(a.root, true)) {
        let fl = -1;
        for (let p: THREE.Object3D | null = h.object; p; p = p.parent) if (fl < 0 && typeof p.userData.floor === "number") fl = p.userData.floor;
        const mt = (h.object as THREE.Mesh).material as THREE.Material;
        if (mt && mt.transparent && fl < 0) continue;
        if (fl < 0) return;
        const lp = localPt(h.object, h.point);
        const hit = opAt(fullRef.current.floors[fl], lp.x, lp.y, lp.h);
        if (!hit) return;
        const { s } = alongWall(hit.wall, lp.x, lp.y);
        odrag = { floor: fl, id: hit.op.id, wall: hit.wall.id, g: lp.g, plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -h.point.y), off: hit.op.pos - s, pid: e.pointerId, started: false };
        return;
      }
    };
    let rtap: { x: number; y: number; ok: boolean } | null = null;
    let hdrag: { kind: "move" | "rot"; plane: THREE.Plane; x0: number; z0: number; sx: number; sy: number; pid: number; started: boolean } | null = null;
    const tryHouseDrag = (e: PointerEvent) => {
      const a = api.current;
      if (!a?.root || !onHouseDragRef.current || walkRef.current || (e.button !== 0 && e.button !== 2)) return;
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      for (const h of ray.intersectObject(a.root, true)) {
        const mt = (h.object as THREE.Mesh).material as THREE.Material;
        if (mt && mt.transparent) continue;
        let fl = -1;
        for (let p: THREE.Object3D | null = h.object; p; p = p.parent) if (fl < 0 && typeof p.userData.floor === "number") fl = p.userData.floor;
        if (fl < 0) return; // zemine/arsaya basıldı: kamera dönsün
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -h.point.y);
        hdrag = { kind: e.button === 2 || e.shiftKey ? "rot" : "move", plane, x0: h.point.x, z0: h.point.z, sx: e.clientX, sy: e.clientY, pid: e.pointerId, started: false };
        return;
      }
    };
    const onDown = (e: PointerEvent) => {
      if (e.button === 1) e.preventDefault();
      idrag = null;
      hdrag = null;
      const drawing = !!drawOnRef.current;
      if (e.isPrimary && !drawing) tryHouseDrag(e);
      rdrag = null;
      if (e.isPrimary && !drawing) tryRoomDrag(e);
      if (e.isPrimary && !drawing && !rdrag) tryItemDrag(e);
      odrag = null;
      if (e.isPrimary && !idrag && !hdrag && !drawing) tryOpDrag(e);
      if (idrag || odrag || rdrag) a_ctl(false); // tutulan nesne varken kamera dönmesin
      else if (!hdrag && !drawing && !walkRef.current && e.isPrimary && e.pointerType === "mouse" && (e.button === 0 || e.button === 1)) pivotRef.current?.(e.clientX, e.clientY);
      rtap = e.button === 2 ? { x: e.clientX, y: e.clientY, ok: true } : null;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) tap = { x: e.clientX, y: e.clientY, t: performance.now(), ok: e.button === 0 || e.pointerType === "touch" };
      else if (tap) tap.ok = false;
      if (ptrs.size === 2) {
        const [p, q] = [...ptrs.values()];
        pinch = Math.hypot(p.x - q.x, p.y - q.y);
      }
      if (walkRef.current) {
        try {
          dom.setPointerCapture?.(e.pointerId);
        } catch {
          /* yoksay */
        }
      }
    };
    const onMove = (e: PointerEvent) => {
      if (drawOnRef.current && ptrs.size === 0) {
        const g = groundPt(e.clientX, e.clientY);
        if (g) onDrawRef.current?.(g.x, g.y, "move");
      }
      const prev = ptrs.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 6) tap.ok = false;
      if (rtap && Math.hypot(e.clientX - rtap.x, e.clientY - rtap.y) > 6) rtap.ok = false;
      if (odrag && e.pointerId === odrag.pid && ptrs.size === 1) {
        if (!odrag.started) {
          if (!tap || tap.ok) return;
          odrag.started = true;
          a_ctl(false);
          try { dom.setPointerCapture?.(e.pointerId); } catch { /* yoksay */ }
          onOpMoveRef.current?.(odrag.floor, odrag.id, 0, "start");
        }
        const pt = planePt(e.clientX, e.clientY, odrag.plane);
        const w = fullRef.current.floors[odrag.floor]?.walls.find((q) => q.id === odrag!.wall);
        const lq = pt && (odrag.g ? odrag.g.worldToLocal(pt.clone()) : pt);
        if (lq && w) onOpMoveRef.current?.(odrag.floor, odrag.id, alongWall(w, lq.x, lq.z).s + odrag.off, "move");
        return;
      }
      if (hdrag && e.pointerId === hdrag.pid && ptrs.size === 1) {
        if (!hdrag.started) {
          if (Math.hypot(e.clientX - hdrag.sx, e.clientY - hdrag.sy) < 6) return;
          hdrag.started = true;
          a_ctl(false);
          try { dom.setPointerCapture?.(e.pointerId); } catch { /* yoksay */ }
          onHouseDragRef.current?.(hdrag.kind, 0, 0, "start");
        }
        if (hdrag.kind === "rot") onHouseDragRef.current?.("rot", e.clientX - hdrag.sx, e.clientY - hdrag.sy, "move");
        else {
          const pt = planePt(e.clientX, e.clientY, hdrag.plane);
          if (pt) onHouseDragRef.current?.("move", pt.x - hdrag.x0, pt.z - hdrag.z0, "move");
        }
        return;
      }
      if (rdrag && e.pointerId === rdrag.pid && ptrs.size === 1) {
        if (!rdrag.started) {
          if (!tap || tap.ok) return;
          rdrag.started = true;
          a_ctl(false);
          try { dom.setPointerCapture?.(e.pointerId); } catch { /* yoksay */ }
          onRoomMoveRef.current?.(rdrag.floor, rdrag.id, 0, 0, "start");
        }
        const pt = planePt(e.clientX, e.clientY, rdrag.plane);
        if (pt) onRoomMoveRef.current?.(rdrag.floor, rdrag.id, pt.x - rdrag.x0, pt.z - rdrag.z0, "move");
        return;
      }
      if (idrag && e.pointerId === idrag.pid && ptrs.size === 1) {
        if (!idrag.started) {
          if (!tap || tap.ok) return; // 6 px geçilene kadar tıklama sayılır
          idrag.started = true;
          a_ctl(false);
          try { dom.setPointerCapture?.(e.pointerId); } catch { /* yoksay */ }
          onItemMoveRef.current?.(idrag.floor, idrag.id, 0, 0, "start");
        }
        const pt = planePt(e.clientX, e.clientY, idrag.plane);
        if (pt) onItemMoveRef.current?.(idrag.floor, idrag.id, pt.x + idrag.ox, pt.z + idrag.oy, "move");
        return;
      }
      if (!walkRef.current) return;
      const w = ws.current;
      if (ptrs.size === 1) {
        w.yaw -= dx * 0.005;
        w.pitch = Math.max(-1.45, Math.min(1.45, w.pitch - dy * 0.005));
      } else if (ptrs.size === 2) {
        const [p, q] = [...ptrs.values()];
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (pinch > 0 && d > 0) w.fov = Math.max(30, Math.min(100, w.fov * (pinch / d)));
        pinch = d;
      }
      applyLook();
      moving = true;
      render();
    };
    const a_ctl = (on: boolean) => { if (api.current) api.current.controls.enabled = on; };
    const onUp = (e: PointerEvent) => {
      if (hdrag && e.pointerId === hdrag.pid) {
        if (hdrag.started) {
          a_ctl(true);
          onHouseDragRef.current?.(hdrag.kind, 0, 0, "end");
          tap = null;
        }
        hdrag = null;
      }
      if (rdrag && e.pointerId === rdrag.pid) {
        a_ctl(true);
        if (rdrag.started) {
          onRoomMoveRef.current?.(rdrag.floor, rdrag.id, 0, 0, "end");
          tap = null;
        }
        rdrag = null;
      }
      if ((odrag && e.pointerId === odrag.pid) || (idrag && e.pointerId === idrag.pid)) a_ctl(true);
      if (odrag && e.pointerId === odrag.pid) {
        if (odrag.started) {
          a_ctl(true);
          onOpMoveRef.current?.(odrag.floor, odrag.id, 0, "end");
          tap = null;
        }
        odrag = null;
      }
      if (rtap && e.button === 2) {
        if (rtap.ok && drawOnRef.current) onDrawRef.current?.(0, 0, "end");
        else if (rtap.ok && !walkRef.current) doPick(e.clientX, e.clientY, true);
        rtap = null;
      }
      if (idrag && e.pointerId === idrag.pid) {
        if (idrag.started) {
          a_ctl(true);
          onItemMoveRef.current?.(idrag.floor, idrag.id, 0, 0, "end");
          tap = null; // sürükleme sonrası seçme yapma
        }
        idrag = null;
      }
      if (moving && walkRef.current) {
        moving = false;
        render();
      }
      if (tap && tap.ok && ptrs.size === 1 && performance.now() - tap.t < 600) {
        if (drawOnRef.current && e.button === 0) {
          const g = groundPt(e.clientX, e.clientY);
          if (g) onDrawRef.current?.(g.x, g.y, "click");
        } else doPick(e.clientX, e.clientY);
      }
      ptrs.delete(e.pointerId);
      if (ptrs.size === 0) tap = null;
    };
    const onWheel = (e: WheelEvent) => {
      if (!walkRef.current) return;
      e.preventDefault();
      const w = ws.current;
      w.fov = Math.max(30, Math.min(100, w.fov * (e.deltaY > 0 ? 1.06 : 0.94)));
      applyLook();
      render();
    };
    const noMenu = (e: Event) => e.preventDefault();
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointercancel", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });
    dom.addEventListener("contextmenu", noMenu);
    const noMid = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };
    dom.addEventListener("mousedown", noMid);
    dom.addEventListener("auxclick", noMid);

    const keyMap: Record<string, string> = { w: "f", arrowup: "f", s: "b", arrowdown: "b", a: "l", d: "r", " ": "u", c: "d", shift: "d", q: "tl", arrowleft: "tl", e: "tr", arrowright: "tr" };
    // serbest uçuş (yürüme modu kapalıyken): WASD ileri/sol/geri/sağ, Q/E aşağı/yukarı, Shift hızlı
    const fly = new Set<string>();
    let flyRaf = 0, flyLast = 0, flyFast = false;
    const FLY: Record<string, [number, number, number]> = { w: [1, 0, 0], s: [-1, 0, 0], a: [0, -1, 0], d: [0, 1, 0], e: [0, 0, 1], q: [0, 0, -1] };
    const flyTick = (t: number) => {
      flyRaf = 0;
      if (!fly.size || walkRef.current) { if (flyLast) { flyLast = 0; motionEnd(); render(); } return; }
      if (!flyLast) motionStart();
      const dt = Math.min(0.1, (t - (flyLast || t)) / 1000);
      flyLast = t;
      const fwd = new THREE.Vector3();
      camera.getWorldDirection(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
      fwd.normalize();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      let f = 0, r = 0, u = 0;
      fly.forEach((k) => { const v = FLY[k]; if (v) { f += v[0]; r += v[1]; u += v[2]; } });
      const sp = Math.min(40, Math.max(4, camera.position.distanceTo(controls.target) * 0.7)) * (flyFast ? 3 : 1) * dt;
      const mv = fwd.multiplyScalar(f * sp).add(right.multiplyScalar(r * sp)).add(new THREE.Vector3(0, u * sp, 0));
      camera.position.add(mv);
      controls.target.add(mv);
      if (camera.position.y < 0.3) { const dy = 0.3 - camera.position.y; camera.position.y += dy; controls.target.y += dy; }
      controls.update();
      if (api.current) api.current.userMoved = true;
      render();
      flyRaf = requestAnimationFrame(flyTick);
    };
    const flyDown = (e: KeyboardEvent) => {
      if (walkRef.current || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
      if (!el.clientWidth || !el.offsetParent) return; // görünmeyen 3D'de değil
      const k = e.key.toLowerCase();
      flyFast = e.shiftKey;
      if (!FLY[k]) return;
      e.preventDefault();
      fly.add(k);
      if (!flyRaf) flyRaf = requestAnimationFrame(flyTick);
    };
    const flyUp = (e: KeyboardEvent) => { fly.delete(e.key.toLowerCase()); flyFast = e.shiftKey; };
    const flyClear = () => fly.clear();
    window.addEventListener("keydown", flyDown);
    window.addEventListener("keyup", flyUp);
    window.addEventListener("blur", flyClear);
    const onKeyDown = (e: KeyboardEvent) => {
      if (!walkRef.current) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
      const k = keyMap[e.key.toLowerCase()];
      if (!k) return;
      e.preventDefault();
      held.current.add(k);
      kick();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = keyMap[e.key.toLowerCase()];
      if (k) held.current.delete(k);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    return () => {
      ro.disconnect();
      controls.dispose();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointercancel", onUp);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("contextmenu", noMenu);
      dom.removeEventListener("mousedown", noMid);
      dom.removeEventListener("auxclick", noMid);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("keydown", flyDown);
      window.removeEventListener("keyup", flyUp);
      window.removeEventListener("blur", flyClear);
      cancelAnimationFrame(flyRaf);
      cancelAnimationFrame(raf.current);
      clearTimeout(refineT);
      if (api.current?.root) disposeTree(api.current.root);
      disposeLook(look);
      renderer.dispose();
      renderer.domElement.remove();
      api.current = null;
    };
  }, []);

  /* ---------- dokunmatik: tek parmak döndür / kaydır ---------- */
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    a.controls.touches = { ONE: pan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
  }, [pan]);

  /* ---------- seçili nesneyi vurgula ---------- */
  function drawHl() {
    const a = api.current;
    if (!a) return;
    if (a.hl) {
      a.scene.remove(a.hl);
      a.hl.traverse((o) => (o as THREE.LineSegments).geometry?.dispose());
      a.hl = null;
    }
    const sel2 = selRef.current;
    if (!sel2 || !a.root) return;
    const f = fullRef.current;
    const mat = new THREE.LineBasicMaterial({ color: "#ff8a1f", depthTest: false, transparent: true });
    const bases = floorBases(f);
    const g = new THREE.Group();
    const outline = (geo: THREE.BufferGeometry, x: number, y: number, z: number, ry: number) => {
      const ls = new THREE.LineSegments(new THREE.EdgesGeometry(geo), mat);
      ls.position.set(x, y, z);
      ls.rotation.y = ry;
      ls.renderOrder = 999;
      g.add(ls);
    };
    if (sel2.k === "wall") {
      const fl = f.floors[sel2.floor];
      const w = fl?.walls.find((q) => q.id === sel2.id);
      if (w) {
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
        outline(new THREE.BoxGeometry(L, w.h ?? fl.height, w.t + 0.03), (w.a.x + w.b.x) / 2, bases[sel2.floor] + (w.h ?? fl.height) / 2, (w.a.y + w.b.y) / 2, -Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x));
      }
    } else if (sel2.k === "item") {
      const it = f.floors[sel2.floor]?.items.find((q) => q.id === sel2.id);
      if (it) outline(new THREE.BoxGeometry(it.w + 0.04, it.h + 0.04, it.d + 0.04), it.x, bases[sel2.floor] + it.elev + it.h / 2, it.y, (-it.rot * Math.PI) / 180);
    } else if (sel2.k === "env") {
      const o = f.env.objs.find((q) => q.id === sel2.id);
      if (o) outline(new THREE.BoxGeometry(o.w, o.h, o.d), o.x, o.h / 2, o.y, (-o.rot * Math.PI) / 180);
    } else if (sel2.k === "op") {
      const fl = f.floors[sel2.floor];
      const o = fl?.openings.find((q) => q.id === sel2.id);
      const w = o && fl.walls.find((q) => q.id === o.wall);
      if (o && w) {
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
        outline(new THREE.BoxGeometry(o.w, o.h, w.t + 0.08), w.a.x + ((w.b.x - w.a.x) * o.pos) / L, bases[sel2.floor] + o.sill + o.h / 2, w.a.y + ((w.b.y - w.a.y) * o.pos) / L, -Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x));
      }
    } else if (sel2.k === "stair" || sel2.k === "balcony" || sel2.k === "porch" || sel2.k === "awning") {
      let obj: THREE.Object3D | null = null;
      a.root.traverse((q) => { if (!obj && q.userData.pick === sel2.k && q.userData.id === sel2.id) obj = q; });
      if (obj) {
        const bx = new THREE.Box3().setFromObject(obj);
        const c = bx.getCenter(new THREE.Vector3()), sz = bx.getSize(new THREE.Vector3());
        outline(new THREE.BoxGeometry(sz.x + 0.04, sz.y + 0.04, sz.z + 0.04), c.x, c.y, c.z, 0);
      }
    }
    if (g.children.length) {
      a.scene.add(g);
      a.hl = g;
    }
  }

  /* ---------- çizim önizlemesi (duvar zinciri / oda şablonu) ---------- */
  const prevObj = useRef<THREE.Group | null>(null);
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    if (prevObj.current) {
      a.scene.remove(prevObj.current);
      disposeTree(prevObj.current);
      prevObj.current = null;
    }
    const hs = (a as unknown as { house?: THREE.Object3D }).house;
    if (drawOn && drawPrev && drawPrev.length && hs) {
      const g = new THREE.Group();
      const base = floorBases(fullRef.current)[fi] ?? 0;
      const W = (p: { x: number; y: number }, h = 0.04) => hs.localToWorld(new THREE.Vector3(p.x, base + h, p.y));
      const mat = new THREE.MeshBasicMaterial({ color: "#e07a1f", transparent: true, opacity: 0.85, depthTest: false });
      for (let i = 0; i + 1 < drawPrev.length; i++) {
        const A = W(drawPrev[i]), B = W(drawPrev[i + 1]);
        const L = A.distanceTo(B);
        if (L < 1e-3) continue;
        const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.06, 0.2), mat);
        m.position.copy(A.clone().add(B).multiplyScalar(0.5));
        m.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x);
        m.renderOrder = 999;
        g.add(m);
      }
      const dotM = new THREE.MeshBasicMaterial({ color: "#c0392b", depthTest: false });
      for (const p of drawPrev) {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), dotM);
        d.position.copy(W(p, 0.1));
        d.renderOrder = 1000;
        g.add(d);
      }
      a.scene.add(g);
      prevObj.current = g;
    }
    a.render();
  }, [drawOn, drawPrev, fi]);

  /* ---------- sahneyi (yeniden) kur ---------- */
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const ac = a as unknown as { envCache?: { key: string; env: THREE.Group } | null };
    if (a.root) {
      a.scene.remove(a.root);
      if (ac.envCache) a.root.remove(ac.envCache.env); // çevre (ağaç, yol, komşu) değişmediyse yeniden kurulmaz, korunur
      disposeTree(a.root);
    }
    const f = fullRef.current;
    const t0 = performance.now();
    setSecPlane(a.secPlane, v3.sec, secPosRef.current, secFlipRef.current);
    const ek = terrainFn(f) ? "" : JSON.stringify(f.env.objs);
    const reuse = ek && ac.envCache?.key === ek ? ac.envCache.env : undefined;
    const { house, ground, env, cutPlane } = buildHouse(f, fi, v3, a.secPlane, reuse);
    if (ac.envCache && ac.envCache.env !== env) disposeTree(ac.envCache.env);
    ac.envCache = ek ? { key: ek, env } : null;
    setLookClip(a.look, v3.sec !== "none" ? [a.secPlane] : v3.cut ? [cutPlane] : []);
    (window as unknown as { __v3ms?: number }).__v3ms = Math.round(performance.now() - t0);
    const root = new THREE.Group();
    root.add(ground, house, env);
    a.scene.add(root);
    a.root = root;
    (a as unknown as { house?: THREE.Object3D }).house = house;
    // ev boşsa kamera arsanın tamamına baksın (yollar, komşular dahil)
    if (!f.floors.some((fl) => fl.walls.length > 0) && f.plot.points.length) {
      const pb = new THREE.Box3();
      f.plot.points.forEach((p) => pb.expandByPoint(new THREE.Vector3(p.x, 0, p.y)));
      pb.expandByVector(new THREE.Vector3(14, 0, 14));
      house.userData.plotBox = pb;
    }
    // kadraj ve gölge alanı: ev + çevre + arsa
    const box = new THREE.Box3().setFromObject(house);
    a.houseBox = box.clone();
    const eb = new THREE.Box3().setFromObject(env);
    if (!eb.isEmpty()) box.union(eb);
    f.plot.points.forEach((p) => box.expandByPoint(new THREE.Vector3(p.x, 0, p.y)));
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(0, 1, 0), new THREE.Vector3(10, 2, 10));
    a.bounds = box;
    const k = camKey ?? `${v3.floors}|${v3.cut}|${v3.sec}|${v3.floors === "all" && v3.sec === "none" ? "" : fi}`; // tüm katlar görünürken kat değişimi kamerayı oynatmasın
    if (!a.framed) {
      frame(a, house, "corner");
      a.framed = true;
    } else if (k !== viewKey.current && !walkRef.current) frame(a, house, "keep");
    viewKey.current = k;
    applySun(a, f, !!walkRef.current);
    drawHl();
    a.render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fi, v3]);

  useEffect(() => {
    placeRef.current();
  });

  /* ---------- kesit düzlemi: kaydırınca yeniden kurmadan güncelle ---------- */
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    setSecPlane(a.secPlane, v3.sec, secPos, secFlip);
    a.renderer.shadowMap.needsUpdate = true;
    a.render();
  }, [secPos, secFlip, v3.sec]);

  /* ---------- dışarıdan kamera komutu (ör. kata tepeden bak) ---------- */
  useEffect(() => {
    const a = api.current;
    if (!a || !cmd || !a.root || walkRef.current) return;
    const hs = (a as unknown as { house?: THREE.Object3D }).house;
    if (cmd.focus && hs) {
      const t = hs.localToWorld(new THREE.Vector3(cmd.focus.x, cmd.focus.h, cmd.focus.y));
      const fov = (a.camera.fov * Math.PI) / 180;
      const dist = (Math.max(2.5, cmd.focus.r) / Math.sin(fov / 2)) * (a.camera.aspect < 1 ? 1.3 : 0.9);
      const dir = new THREE.Vector3(0.35, 1.0, 0.75).normalize();
      a.controls.target.copy(t);
      a.camera.position.copy(t).addScaledVector(dir, dist);
      a.camera.near = 0.05;
      a.camera.updateProjectionMatrix();
      a.controls.update();
    } else frame(a, a.root.children[1], cmd.preset);
    a.userMoved = true;
    a.render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd?.n]);

  /* ---------- güneş ---------- */
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    applySun(a, full, !!walkRef.current);
    a.render();
  }, [full.env.sun]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      localStorage.setItem("kte_q", hq ? "high" : "low");
    } catch {
      /* yok say */
    }
    api.current?.render();
  }, [hq]);

  useEffect(() => {
    drawHl();
    api.current?.render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  /* ---------- odaya gir / çık ---------- */
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    if (walk) {
      const bases = floorBases(fullRef.current);
      ws.current = { yaw: walk.yaw, pitch: 0, x: walk.x, z: walk.y, y: (bases[walk.floor] ?? 0) + 1.6, fov: 70 };
      a.controls.enabled = false;
      a.camera.near = 0.05;
      a.camera.position.set(ws.current.x, ws.current.y, ws.current.z);
      a.camera.rotation.set(0, ws.current.yaw, 0);
      a.camera.fov = 70;
      a.camera.updateProjectionMatrix();
      const fl = fullRef.current.floors[walk.floor];
      a.lamp.position.set(walk.x, (bases[walk.floor] ?? 0) + (fl?.height ?? 2.8) - 0.4, walk.y);
    } else {
      a.controls.enabled = true;
      a.camera.fov = 45;
      held.current.clear();
      if (a.root) frame(a, a.root.children[1] as THREE.Group, "corner");
    }
    applySun(a, fullRef.current, !!walk);
    a.render();
  }, [walk]); // eslint-disable-line react-hooks/exhaustive-deps

  /* tur animasyonu: kamera yol boyunca süzülür; alttaki çubukla durdur / ileri / geri alınır */
  useEffect(() => {
    const tour = tourRef.current;
    const a = api.current;
    if (!touring || !tour || !a) return;
    const bases = floorBases(fullRef.current);
    let id = 0;
    let last = 0;
    motionRef.current?.start();
    const show = (t: number) => {
      const q = tour.sample(t);
      const w = ws.current;
      w.x = q.x; w.z = q.y; w.y = q.z; w.yaw = q.yaw; w.pitch = q.pitch; w.fov = 70;
      a.camera.position.set(q.x, q.z, q.y);
      a.camera.rotation.set(q.pitch, q.yaw, 0);
      const fl = fullRef.current.floors[q.floor];
      a.lamp.position.set(q.x, (bases[q.floor] ?? 0) + (fl?.height ?? 2.8) - 0.4, q.y);
      a.render();
      if (tourTxt.current) tourTxt.current.textContent = `${Math.floor(t)}/${Math.round(tour.dur)} sn · ${q.floor + 1}. kat`;
      if (tourSeek.current && !tourScrub.current) tourSeek.current.value = String(t);
    };
    tourShow.current = show;
    const step = (now: number) => {
      const dt = last ? Math.min(0.5, (now - last) / 1000) : 0;
      last = now;
      if (tourPlay.current && !tourScrub.current) {
        tourT.current = Math.min(tour.dur, tourT.current + dt);
        if (tourT.current >= tour.dur) { tourPlay.current = false; setTourPlaying(false); }
        tourDirty.current = true;
      }
      if (tourDirty.current) { tourDirty.current = false; adaptRef.current?.(now); show(tourT.current); }
      id = requestAnimationFrame(step);
    };
    tourDirty.current = true;
    id = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(id); tourShow.current = null; motionRef.current?.end(); };
  }, [touring]); // eslint-disable-line react-hooks/exhaustive-deps

  /** çubuktan: saniyeye git */
  function tourGo(t: number) {
    const d = tourRef.current?.dur ?? 0;
    tourT.current = Math.max(0, Math.min(d, t));
    tourDirty.current = true;
  }
  function tourToggle() {
    const d = tourRef.current?.dur ?? 0;
    if (!tourPlay.current && tourT.current >= d - 0.05) tourT.current = 0; // bittiyse baştan
    tourPlay.current = !tourPlay.current;
    setTourPlaying(tourPlay.current);
    tourDirty.current = true;
  }

  function startTour() {
    const f = fullRef.current;
    const t = buildTour(f, floorBases(f));
    if (!t) { alert("Tur için önce oda ve kapı ekleyin."); return; }
    tourRef.current = t;
    tourT.current = 0;
    tourPlay.current = true;
    setTourPlaying(true);
    const q = t.sample(0);
    setTourWalk({ x: q.x, y: q.y, floor: q.floor, yaw: q.yaw });
  }

  function go(p: Preset) {
    const a = api.current;
    if (!a?.root || walkRef.current) return;
    a.userMoved = true;
    frame(a, a.root.children[1] as THREE.Group, p);
    a.render();
  }

  function openPhoto() {
    const a = api.current;
    if (!a) return;
    const c = a.camera;
    const el = host.current;
    setPhoto({ cam: { pos: c.position.clone(), quat: c.quaternion.clone(), fov: c.fov }, inside: walk ? { floor: walk.floor } : null, aspect: el ? el.clientWidth / Math.max(1, el.clientHeight) : 16 / 9 });
  }

  function snapshot() {
    const a = api.current;
    if (!a) return;
    a.render();
    const url = a.renderer.domElement.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = url;
    link.download = (name || "ev").replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-") + (walk ? "-ic-mekan" : "-3d") + ".png";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        /* yoksay */
      }
      held.current.add(k);
      api.current?.kick();
    },
    onPointerUp: () => held.current.delete(k),
    onPointerCancel: () => held.current.delete(k),
    onLostPointerCapture: () => held.current.delete(k),
  });

  return (
    <div className="v3" ref={host}>
      <div className="dim3" ref={dimBox} />
      <div className="v3bar">
        {touring ? (
          <>
            <button className="exit" onClick={() => setTourWalk(null)}>⏹ Turu bitir</button>
            <span className="tourtxt" ref={tourTxt}>🎬 Tur başlıyor…</span>
          </>
        ) : walk ? (
          <>
            <button className="exit" onClick={onExit}>⬅ Uçuşu bitir</button>
            <button onClick={snapshot}>📷<span className="lg"> Resim indir</span></button>
            <button className="ph" onClick={openPhoto}>📸<span className="lg"> Gerçekçi fotoğraf</span><span className="sm"> Foto</span></button>
          </>
        ) : (
          <>
            <button onClick={() => go("corner")}>Köşe</button>
            <button onClick={() => go("front")}>Ön</button>
            <button onClick={() => go("side")}>Yan</button>
            <button onClick={() => go("top")}>Üst</button>
            {onFly && <button className="flybtn" onClick={onFly}>🕊<span className="lg"> Serbest uçuş</span><span className="sm"> Uç</span></button>}
            {onHouseMenu && <button className={"hmbtn" + (hmOn ? " on" : "")} onClick={onHouseMenu}>🏠<span className="lg"> Evin yerini değiştir</span><span className="sm"> Taşı</span></button>}
            <button onClick={snapshot}>📷<span className="lg"> Resim indir</span></button>
            <button className="ph" onClick={openPhoto}>📸<span className="lg"> Gerçekçi fotoğraf</span><span className="sm"> Foto</span></button>
            <button className="tur3d" onClick={startTour}>🚶<span className="lg"> 3D tur</span><span className="sm"> Tur</span></button>
          </>
        )}
        {!touring && <button className={"hq" + (hq ? " on" : "")} onClick={() => setHq((v) => !v)} title="Gerçekçi gölgelendirme (yavaş cihazda kapat)">
          {hq ? <>✨<span className="lg"> Yüksek kalite</span></> : <>⚡<span className="lg"> Hızlı</span></>}
        </button>}
      </div>
      {photo && <Photo full={full} fi={fi} cam={photo.cam} inside={photo.inside} aspect={photo.aspect} name={name} onClose={() => setPhoto(null)} />}
      <div
        ref={handle}
        className="h3handle"
        style={{ display: "none" }}
        title="Tutup yukarı / aşağı çek: duvar yüksekliği"
        onPointerDown={(e) => {
          const t = wallTop();
          const a = api.current;
          if (!t || !a) return;
          e.preventDefault();
          e.stopPropagation();
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          a.controls.enabled = false;
          const y0 = e.clientY;
          const h0 = t.h;
          const pxPerM = Math.max(8, (t.bot.y - t.top.y) / Math.max(0.3, h0));
          onWallHRef.current?.(t.floor, t.id, h0, "start");
          const mv = (ev: PointerEvent) => {
            const nh = Math.max(0.3, Math.min(8, Math.round((h0 + (y0 - ev.clientY) / pxPerM) * 20) / 20));
            onWallHRef.current?.(t.floor, t.id, nh, "move");
          };
          const up = () => {
            window.removeEventListener("pointermove", mv);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", up);
            a.controls.enabled = true;
          };
          window.addEventListener("pointermove", mv);
          window.addEventListener("pointerup", up);
          window.addEventListener("pointercancel", up);
        }}
      >↕</div>
      {touring && tourRef.current && (
        <div className="tourbar">
          <button onClick={() => tourGo(0)} aria-label="Başa sar">⏮</button>
          <button onClick={() => tourGo(tourT.current - 5)} aria-label="5 sn geri">⏪</button>
          <button className="pp" onClick={tourToggle} aria-label={tourPlaying ? "Durdur" : "Oynat"}>{tourPlaying ? "⏸" : "▶"}</button>
          <button onClick={() => tourGo(tourT.current + 5)} aria-label="5 sn ileri">⏩</button>
          <input
            ref={tourSeek}
            type="range"
            min={0}
            max={tourRef.current.dur}
            step={0.1}
            defaultValue={0}
            aria-label="Tur ilerleme çubuğu"
            onPointerDown={() => { tourScrub.current = true; }}
            onPointerUp={() => { tourScrub.current = false; }}
            onPointerCancel={() => { tourScrub.current = false; }}
            onBlur={() => { tourScrub.current = false; }}
            onInput={(e) => tourGo(parseFloat((e.target as HTMLInputElement).value))}
          />
        </div>
      )}
      <div className="compass" aria-label="Kuzey yönü">
        <div ref={compass} className="needle">
          <span>K</span>
        </div>
      </div>
      {walk && !touring && (
        <>
          <div className="pad padl">
            <button className="up" {...hold("f")} aria-label="İleri">▲</button>
            <button className="lf" {...hold("l")} aria-label="Sola kay">◀</button>
            <button className="rt" {...hold("r")} aria-label="Sağa kay">▶</button>
            <button className="dn" {...hold("b")} aria-label="Geri">▼</button>
          </div>
          <div className="pad padr">
            {ghost && <button {...hold("u")} aria-label="Yüksel">⤒</button>}
            {ghost && <button {...hold("d")} aria-label="Alçal">⤓</button>}
            <button {...hold("tl")} aria-label="Sola dön">⟲</button>
            <button {...hold("tr")} aria-label="Sağa dön">⟳</button>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- yardımcılar ---------- */
function blocked(fl: FullData["floors"][number] | undefined, x: number, y: number) {
  if (!fl) return false;
  const R = 0.22;
  for (const w of fl.walls) {
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const L = Math.hypot(dx, dy);
    if (L < 1e-6) continue;
    const t = Math.max(0, Math.min(L, ((x - w.a.x) * dx + (y - w.a.y) * dy) / L));
    const px = w.a.x + (dx / L) * t;
    const py = w.a.y + (dy / L) * t;
    if (Math.hypot(x - px, y - py) >= w.t / 2 + R) continue;
    // kapı açıklığından geçilebilir
    const door = fl.openings.some((o) => o.wall === w.id && o.kind === "door" && Math.abs(o.pos - t) < o.w / 2 - 0.05);
    if (!door) return true;
  }
  return false;
}

function applySun(a: Api, f: FullData, inside = false) {
  applyLookSun(a.look, f.env.sun, a.bounds);
  a.renderer.shadowMap.needsUpdate = true;
  if (a.root) setNight(a.root, inside ? 0 : a.look.night);
  a.lamp.intensity = inside ? 5 + 14 * a.look.night : 0;
  a.renderer.toneMappingExposure = inside ? 1.12 : 0.9;
}

function frame(a: { camera: THREE.PerspectiveCamera; controls: OrbitControls }, house: THREE.Object3D, p: Preset) {
  const box = house.userData.plotBox ? (house.userData.plotBox as THREE.Box3).clone() : new THREE.Box3().setFromObject(house);
  if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(0, 1, 0), new THREE.Vector3(10, 2, 10));
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const r = Math.max(3, size.length() / 2);
  const fov = (a.camera.fov * Math.PI) / 180;
  const fit = (r / Math.sin(fov / 2) / Math.min(1, Math.max(0.55, a.camera.aspect))) * (a.camera.aspect < 1 ? 1.0 : 0.95);
  const dir =
    p === "keep"
      ? a.camera.position.clone().sub(a.controls.target)
      : p === "front"
        ? new THREE.Vector3(0, 0.25, 1)
        : p === "side"
          ? new THREE.Vector3(1, 0.25, 0)
          : p === "top"
            ? new THREE.Vector3(0, 1, 0.02)
            : new THREE.Vector3(0.9, 0.52, 1);
  dir.normalize();
  a.controls.target.copy(c);
  a.camera.position.copy(c).addScaledVector(dir, fit);
  a.camera.near = Math.max(0.05, fit / 200);
  a.camera.updateProjectionMatrix();
  a.controls.update();
}
