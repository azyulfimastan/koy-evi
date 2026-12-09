import { STEEL_DOORS, WOOD_DOORS } from "./openingStyles";
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { EnvObj, FullData, Finish, Floor, Item, Opening, Stair } from "./types";
import { productPhotoUrl } from "./catalog";
import { FLOOR_DEFAULT, ROUGH, TEX_SIZE, getNormal, getTex } from "./textures";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { inRegion, rasterize, regionAt, wallGeom, outsideMask } from "./rooms";
export { outsideMask };
import { roofInfo, roofParts, type RoofInfo } from "./roof";
import { balconyRect } from "./balcony";
import { GAR, carSlots, customGarageOpen, customGarageRoof, garageKindOf, isCustomGarage, isHobi, roofOfName, type GarageRoof } from "./outb";
import { fenceKeyOf, gateKeyOf, gateOpen, isGate, zoneKeyOf } from "./land";
import { terrainFn } from "./terrain";
import type { Balcony } from "./types";
import { LAND, stairBox, stairLocal, stairRise, stairSteps, TREAD } from "./stairs";
import { buildStages, floorCols, reached } from "./stages";
import { defaultBuild } from "./types";
import { porchColXs, porchStepX } from "./porch";

/** 3B görünüm ayarları */
export type V3 = {
  floors: "all" | "upto" | "only";
  roof: boolean;
  items: boolean;
  /** kesit: yok / yatay (kat planı) / doğu–batı (x) / kuzey–güney (z) */
  sec: "none" | "h" | "x" | "z";
  /** eski sabit kesit (yalnızca iç kullanım) */
  cut?: boolean;
  /** inşaat aşaması (buildStages dizini); yoksa bitmiş ev */
  stage?: number;
};

/** Kesit düzlemini ayarla: düzlemin "korunan" tarafı görünür kalır */
export function setSecPlane(pl: THREE.Plane, sec: V3["sec"], pos: number, flip: boolean) {
  if (sec === "h") pl.set(new THREE.Vector3(0, -1, 0), pos);
  else if (sec === "x") pl.set(new THREE.Vector3(flip ? 1 : -1, 0, 0), flip ? -pos : pos);
  else if (sec === "z") pl.set(new THREE.Vector3(0, 0, flip ? 1 : -1), flip ? -pos : pos);
  else pl.set(new THREE.Vector3(0, -1, 0), 1e6);
  return pl;
}

/**
 * Evdeki her parçayı kesit düzlemiyle kırp ve kesilen yüzlere koyu dolgu (arka yüz) ekle.
 * Malzemeler kopyalanır; ortak önbellek bozulmaz. Düzlem nesnesi değişince yeniden kurmaya gerek yok.
 */
export function applySection(house: THREE.Object3D, plane: THREE.Plane) {
  const cap = new THREE.MeshBasicMaterial({ color: CUT_CAP, side: THREE.BackSide, clippingPlanes: [plane] });
  const clones = new Map<THREE.Material, THREE.Material>();
  const meshes: THREE.Mesh[] = [];
  house.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !m.userData.isCap) meshes.push(m);
  });
  for (const m of meshes) {
    const src = m.material as THREE.Material;
    if (Array.isArray(src)) continue;
    let c = clones.get(src);
    if (!c) {
      c = src.clone();
      c.clippingPlanes = [plane];
      if (!c.transparent) c.side = THREE.FrontSide;
      clones.set(src, c);
    }
    m.material = c;
    if (!c.transparent) {
      const capMesh = new THREE.Mesh(m.geometry, cap);
      capMesh.userData.isCap = true;
      capMesh.raycast = () => {}; // dolgu seçilemez
      m.add(capMesh);
    }
  }
}

export const CUT_H = 1.25; // kesit görünümde duvarların kesildiği yükseklik (m)
const SLAB = 0.2; // döşeme kalınlığı (m)
const CUT_CAP = "#6d6155";

/** Her katın döşeme üst kotu (m) */
export function floorBases(f: FullData) {
  let e = Math.max(0, f.build?.plinth ?? 0); // kaide: ev zeminden bu kadar yüksekte başlar
  return f.floors.map((fl) => {
    const b = e;
    e += fl.height;
    return b;
  });
}

const ni = (q: THREE.BufferGeometry) => (q.index ? q.toNonIndexed() : q);

/** Plan (x, y) + yükseklik h → three (X, Y, Z) */
const V = (x: number, h: number, y: number) => new THREE.Vector3(x, h, y);

type Mats = ReturnType<typeof makeMats>;
function makeMats(clip: THREE.Plane[], fin: Finish) {
  const std = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, clippingPlanes: clip, ...extra });
  const side = clip.length ? THREE.DoubleSide : THREE.FrontSide;
  const ns = (k: string, v = 1) => ({ normalMap: getNormal(k), normalScale: new THREE.Vector2(v, v) });
  const baseTex = fin.baseTex ?? "stone";
  const altCache: Record<string, THREE.MeshStandardMaterial> = {};
  return {
    /** tek duvarın farklı dış kaplaması (ör. ahşap vurgu bölümü) */
    extAlt: (tex: string) => (altCache[tex] ??= std("#ffffff", { vertexColors: true, map: getTex(tex), ...ns(tex), roughness: ROUGH[tex] ?? 0.92, side })),
    wallExt: std("#ffffff", { vertexColors: true, map: getTex(fin.extTex), ...ns(fin.extTex), roughness: ROUGH[fin.extTex] ?? 0.92, side }),
    wallInt: std("#ffffff", { vertexColors: true, map: getTex(fin.intTex), ...ns(fin.intTex, 0.6), roughness: ROUGH[fin.intTex] ?? 0.92, side }),
    wallSide: std("#ffffff", { vertexColors: true, side }),
    frame: std(fin.frameColor, { roughness: 0.45 }),
    slab: std("#ebe6dd", { roughness: 0.95 }),
    concrete: std("#a3a19b", { roughness: 0.97 }),
    soil: new THREE.MeshStandardMaterial({ color: "#5a4230", roughness: 1 }),
    floorTop: std("#cdb894"),
    cap: new THREE.MeshStandardMaterial({ color: CUT_CAP, roughness: 1 }),
    glass: new THREE.MeshStandardMaterial({ color: "#a9c6d6", roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clip, envMapIntensity: 2.2 }),
    door: std(fin.doorColor, { roughness: 0.55, map: getTex("wood"), ...ns("wood", 0.5) }),
    doorPanel: std("#" + new THREE.Color(fin.doorColor).multiplyScalar(0.82).getHexString(), { roughness: 0.55, map: getTex("wood") }),
    stair: std("#c9b79c"),
    white: std("#f7f7f4", { roughness: 0.35 }),
    dark: std("#3a3a3a"),
    metal: std("#c4c8cc", { metalness: 0.85, roughness: 0.3 }),
    steel: std("#3a3d42", { metalness: 0.55, roughness: 0.38 }),
    steelLine: std("#25272b", { metalness: 0.4, roughness: 0.5 }),
    sill: std("#ece8e0", { roughness: 0.4, map: getTex("marble"), ...ns("marble", 0.4) }),
    plinth: std(fin.baseColor ?? "#a39b8e", { roughness: ROUGH[baseTex] ?? 0.9, map: getTex(baseTex), ...ns(baseTex, 1) }),
    band: std("#f1ede5", { roughness: 0.7 }),
    pave: std("#cbc5b8", { roughness: 0.85, map: getTex("fayans"), ...ns("fayans", 1.2) }),
    gutter: std("#8d9196", { metalness: 0.6, roughness: 0.45 }),
    brick: std("#b8664a", { map: getTex("brick"), ...ns("brick", 1) }),
    infill: new THREE.MeshStandardMaterial({ color: fin.extColor, roughness: 0.9, side: THREE.DoubleSide, map: getTex(fin.extTex), ...ns(fin.extTex) }),
    clip,
    fin,
  };
}

/** Yerel (duvar) koordinatında kutu → dünya; üst/alt yüzlere dünya dokusu */
function lbox(M: THREE.Matrix4, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, uvSize = 0) {
  const b = new THREE.BoxGeometry(Math.max(0.002, Math.abs(x1 - x0)), Math.max(0.002, Math.abs(y1 - y0)), Math.max(0.002, Math.abs(z1 - z0)));
  b.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  b.applyMatrix4(M);
  if (uvSize > 0) {
    const P = b.attributes.position;
    const Nn = b.attributes.normal;
    const uv = b.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      const [u, v] = worldUV(P.getX(i), P.getY(i), P.getZ(i), Nn.getX(i), Nn.getY(i), Nn.getZ(i), uvSize);
      uv.setXY(i, u, v);
    }
  }
  return b;
}

/** İki nokta arasında silindir (boru) */
function pipe(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 10) {
  const L = a.distanceTo(b);
  const c = new THREE.CylinderGeometry(r, r, L, seg);
  c.translate(0, L / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  c.applyQuaternion(q);
  c.translate(a.x, a.y, a.z);
  return c;
}

/* ---------------- açıklık şekli ---------------- */
function openingPath(p: THREE.Path, a: number, b: number, bottom: number, top: number, shape: Opening["shape"], fromBottom: boolean) {
  const w = b - a;
  const cx = (a + b) / 2;
  if (shape === "round") {
    const r = Math.min(w, top - bottom) / 2;
    const cy = (bottom + top) / 2;
    p.moveTo(cx + r, cy);
    p.absarc(cx, cy, r, 0, Math.PI * 2, false);
    return;
  }
  const arch = shape === "arch" && top - bottom > w / 2;
  if (fromBottom) {
    // dış kontura gömülü kapı (zemine değen) – soldan sağa
    p.lineTo(a, bottom);
    if (arch) {
      p.lineTo(a, top - w / 2);
      p.absarc(cx, top - w / 2, w / 2, Math.PI, 0, true);
    } else {
      p.lineTo(a, top);
      p.lineTo(b, top);
    }
    p.lineTo(b, bottom);
    return;
  }
  p.moveTo(a, bottom);
  p.lineTo(b, bottom);
  if (arch) {
    p.lineTo(b, top - w / 2);
    p.absarc(cx, top - w / 2, w / 2, 0, Math.PI, false);
  } else {
    p.lineTo(b, top);
    p.lineTo(a, top);
  }
  p.lineTo(a, bottom);
}

/** Açıklığın kendi şekli (cam / kapı kanadı için) */
function openingShape(a: number, b: number, bottom: number, top: number, shape: Opening["shape"]) {
  const s = new THREE.Shape();
  openingPath(s, a, b, bottom, top, shape, false);
  return s;
}

/** Dışarıdan erişilebilen hücreler (bina dışı) */
export function outsideFn(fl: Floor) {
  const r = rasterize(fl.walls);
  if (!r) return () => true;
  const out = outsideMask(r);
  return (x: number, y: number) => {
    const i = Math.floor((x - r.x0) / r.cell);
    const j = Math.floor((y - r.y0) / r.cell);
    if (i < 0 || j < 0 || i >= r.w || j >= r.h) return true;
    return out[j * r.w + i] === 1;
  };
}

type Bucket = { pos: number[]; nor: number[]; uv: number[]; col: number[]; ids: string[] };
const mkB = (): Bucket => ({ pos: [], nor: [], uv: [], col: [], ids: [] });
function bucketGeo(b: Bucket) {
  if (!b.pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3));
  return g;
}
/** Dünya koordinatından doku koordinatı (metre / dokuboyu) */
function worldUV(x: number, y: number, z: number, nx: number, ny: number, nz: number, size: number): [number, number] {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ay >= ax && ay >= az) return [x / size, z / size];
  if (ax >= az) return [z / size, y / size];
  return [x / size, y / size];
}

/* ---------------- duvarlar ---------------- */
const same = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 0.002;
/** Her duvar ucunun 3B uzatması: birleşimde ilk duvar t/2 uzar, diğerleri onun t/2'si kadar kısalır */
function wallExt(walls: Floor["walls"]) {
  const m = new Map<string, [number, number]>();
  walls.forEach((w) => m.set(w.id, [0, 0]));
  walls.forEach((w, i) => {
    (["a", "b"] as const).forEach((end, k) => {
      const p = w[end];
      const others = walls.filter((o, j) => j !== i && (same(o.a, p) || same(o.b, p)));
      if (!others.length) return;
      const firstIdx = Math.min(i, ...others.map((o) => walls.indexOf(o)));
      const ext = m.get(w.id)!;
      if (firstIdx === i) ext[k] = w.t / 2;
      else ext[k] = -walls[firstIdx].t / 2;
    });
  });
  return m;
}

import { cornerWindows } from "@/lib/cornerwin";
function buildWalls(fl: Floor, base: number, m: Mats, cut: boolean, g: THREE.Group, level = 0, fit = true) {
  const exts = wallExt(fl.walls);
  const corners = cornerWindows(fl);
  const FH = fl.height;
  const isOut = outsideFn(fl);
  const bExt = mkB();
  const bInt = mkB();
  const bSide = mkB();
  const altExt = new Map<string, Bucket>();
  const fin = m.fin;
  const sizeExt = TEX_SIZE[fin.extTex] ?? 1;
  const sizeInt = TEX_SIZE[fin.intTex] ?? 1;
  const glassGeoms: THREE.BufferGeometry[] = [];
  const doorGeoms: THREE.BufferGeometry[] = [];
  const steelGeoms: THREE.BufferGeometry[] = [];
  const shDark: THREE.BufferGeometry[] = [];
  const shWood: THREE.BufferGeometry[] = [];
  const shGray: THREE.BufferGeometry[] = [];
  const steelLineGeoms: THREE.BufferGeometry[] = [];
  const capGeoms: THREE.BufferGeometry[] = [];
  const frameGeoms: THREE.BufferGeometry[] = [];
  const sillGeoms: THREE.BufferGeometry[] = [];
  const plinthGeoms: THREE.BufferGeometry[] = [];
  const bandGeoms: THREE.BufferGeometry[] = [];
  const paveGeoms: THREE.BufferGeometry[] = [];
  const panelGeoms: THREE.BufferGeometry[] = [];
  const metalGeoms: THREE.BufferGeometry[] = [];
  let wi = 0;
  for (const w of fl.walls) {
    wi++;
    const H = Math.max(0.3, Math.min(8, w.h ?? FH));
    const { L, u, n } = wallGeom(w, undefined);
    const [ea, eb] = exts.get(w.id) ?? [0, 0];
    if (L < 0.01 || L + ea + eb < 0.01) continue;
    const ops = fl.openings
      .filter((o) => o.wall === w.id)
      .map((o) => {
        const a = Math.max(-ea + 0.01, o.pos - o.w / 2);
        const b = Math.min(L + eb - 0.01, o.pos + o.w / 2);
        const bottom = Math.max(0, Math.min(H - 0.1, o.sill));
        const top = Math.min(H - 0.05, bottom + o.h);
        const cf = corners.get(o.id);
        let ga: number | undefined, gb: number | undefined;
        let a2 = a, b2 = b;
        if (cf?.a !== undefined) { a2 = -ea + 0.003; ga = -cf.a / 2 + 0.07; }
        if (cf?.b !== undefined) { b2 = L + eb - 0.003; gb = L + cf.b / 2 - 0.07; }
        return { o, a: a2, b: b2, bottom, top, ga, gb };
      })
      .filter((q) => q.b - q.a > 0.05 && q.top - q.bottom > 0.05)
      .sort((p, q) => p.a - q.a);
    const floorOps = ops.filter((q) => q.bottom < 0.005 && q.o.shape !== "round");
    const holeOps = ops.filter((q) => !(q.bottom < 0.005 && q.o.shape !== "round"));

    const sh = new THREE.Shape();
    sh.moveTo(-ea, 0);
    let x = -ea;
    for (const q of floorOps) {
      if (q.a <= x + 0.005) continue; // üst üste binen kapılar
      openingPath(sh, q.a, q.b, 0, q.top, q.o.shape, true);
      x = q.b;
    }
    sh.lineTo(L + eb, 0);
    sh.lineTo(L + eb, H);
    sh.lineTo(-ea, H);
    sh.lineTo(-ea, 0);
    for (const q of holeOps) {
      const h = new THREE.Path();
      openingPath(h, q.a, q.b, q.bottom, q.top, q.o.shape, false);
      sh.holes.push(h);
    }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: w.t, bevelEnabled: false, curveSegments: 16 });
    geo.translate(0, 0, -w.t / 2);
    const M = new THREE.Matrix4().makeBasis(V(u.x, 0, u.y), V(0, 1, 0), V(n.x, 0, n.y)).setPosition(w.a.x, base, w.a.y);
    geo.applyMatrix4(M);
    const mx = (w.a.x + w.b.x) / 2;
    const my = (w.a.y + w.b.y) / 2;
    const dd = w.t / 2 + 0.25;
    const outN = isOut(mx + n.x * dd, my + n.y * dd);
    const outM = isOut(mx - n.x * dd, my - n.y * dd);
    const zOut = outN && !outM ? 1 : outM && !outN ? -1 : 0; // dış yüz yerel +z mi -z mi
    const T2 = w.t / 2;
    // yüzleri dış / iç / kenar olarak ayır, renk ve doku koordinatı ver
    {
      const g2 = ni(geo);
      const P = g2.attributes.position;
      const Nn = g2.attributes.normal;
      const cExt = new THREE.Color(w.ext ?? fin.extColor);
      const cInt = new THREE.Color(w.int ?? fin.intColor);
      for (let i = 0; i + 2 < P.count; i += 3) {
        const nd = Nn.getX(i) * n.x + Nn.getZ(i) * n.y;
        let b = bSide;
        let col = cExt;
        let size = sizeExt;
        if (Math.abs(nd) > 0.5) {
          const faceOut = nd > 0 ? outN : outM;
          b = faceOut ? bExt : bInt;
          col = faceOut ? cExt : cInt;
          size = faceOut ? sizeExt : sizeInt;
          if (faceOut && w.extTex && w.extTex !== fin.extTex) {
            if (!altExt.has(w.extTex)) altExt.set(w.extTex, mkB());
            b = altExt.get(w.extTex)!;
            size = TEX_SIZE[w.extTex] ?? 1;
          }
        }
        b.ids.push(w.id);
        for (let k = 0; k < 3; k++) {
          const x = P.getX(i + k);
          const y = P.getY(i + k);
          const z = P.getZ(i + k);
          const nx = Nn.getX(i + k);
          const ny = Nn.getY(i + k);
          const nz = Nn.getZ(i + k);
          b.pos.push(x, y, z);
          b.nor.push(nx, ny, nz);
          b.uv.push(...worldUV(x, y, z, nx, ny, nz, size));
          b.col.push(col.r, col.g, col.b);
        }
      }
      geo.dispose();
      g2.dispose();
    }

    for (const q of ops) {
      if (q.o.kind === "window") {
        const A = q.ga ?? q.a, B = q.gb ?? q.b; // köşe camda cam, duvarın köşe ucunu aşıp köşeye kadar uzanır
        const cA = q.ga !== undefined, cB = q.gb !== undefined;
        // pencere dış yüze yakın oturur: içeride derin bir pervaz boşluğu kalır
        const rz = zOut ? zOut * (T2 - 0.07) : 0;
        const gg = new THREE.ShapeGeometry(openingShape(A, B, q.bottom, q.top, q.o.shape), 16);
        gg.translate(0, 0, rz);
        gg.applyMatrix4(M);
        glassGeoms.push(gg);
        const fw = Math.min(0.07, (B - A) / 6, (q.top - q.bottom) / 6);
        if (cA || cB) {
          // köşe cam: üst/alt çıta + yalnız köşe olmayan uçta dikey çıta
          frameGeoms.push(lbox(M, A, B, q.bottom, q.bottom + fw, rz - 0.045, rz + 0.045));
          frameGeoms.push(lbox(M, A, B, q.top - fw, q.top, rz - 0.045, rz + 0.045));
          if (!cA) frameGeoms.push(lbox(M, A, A + fw, q.bottom, q.top, rz - 0.045, rz + 0.045));
          if (!cB) frameGeoms.push(lbox(M, B - fw, B, q.bottom, q.top, rz - 0.045, rz + 0.045));
          // köşede ince silikon derzi
          const ce = cA ? A : B;
          frameGeoms.push(lbox(M, ce - 0.012, ce + 0.012, q.bottom + fw, q.top - fw, rz - 0.03, rz + 0.03));
        } else {
        const fr = openingShape(A, B, q.bottom, q.top, q.o.shape);
        const inner = new THREE.Path();
        openingPath(inner, A + fw, B - fw, q.bottom + fw, q.top - fw, q.o.shape, false);
        fr.holes.push(inner);
        const fg = new THREE.ExtrudeGeometry(fr, { depth: 0.09, bevelEnabled: false, curveSegments: 16 });
        fg.translate(0, 0, -0.045 + rz);
        fg.applyMatrix4(M);
        frameGeoms.push(ni(fg));
        }
        if (q.o.shape === "rect" && !(cA || cB)) {
          const wd = B - A;
          const ht = q.top - q.bottom;
          const ws = q.o.style;
          const modern = ws === "modern" || ws === "cross" || ws === "grid";
          const transom = !modern && ht > 1.15 ? q.top - Math.min(0.42, ht * 0.3) : 0;
          if (zOut && ws === "roller") {
            // monoblok kepenk: kutu pencere boşluğunun üst kısmında, yan raylar, yarıya yakın inik gri lameller
            const zf = zOut * (T2 + 0.015), zb = zOut * (T2 - 0.03);
            const bh = 0.2;
            shDark.push(lbox(M, A, B, q.top - bh, q.top, zb, zOut * (T2 + 0.07)));
            for (const xx of [A + 0.02, B - 0.02]) shDark.push(lbox(M, xx - 0.025, xx + 0.025, q.bottom, q.top - bh, zb, zf + zOut * 0.035));
            const down = Math.min(ht * 0.4, 0.6);
            for (let yy = q.top - bh - 0.03; yy > q.top - bh - down; yy -= 0.05) shGray.push(lbox(M, A + 0.04, B - 0.04, yy - 0.022, yy + 0.02, zf, zf + zOut * 0.02));
          }
          if (zOut && ws === "panjur") {
            // iki yanda açık ahşap panjur kanatları (yatay lameller)
            const pw = wd / 2;
            for (const [x0, x1] of [[A - pw - 0.02, A - 0.02], [B + 0.02, B + pw + 0.02]]) {
              const z0 = zOut * (T2 + 0.01), z1 = zOut * (T2 + 0.05);
              for (const [a0, a1, b0, b1] of [[x0, x1, q.bottom, q.bottom + 0.06], [x0, x1, q.top - 0.06, q.top], [x0, x0 + 0.05, q.bottom, q.top], [x1 - 0.05, x1, q.bottom, q.top]]) shWood.push(lbox(M, a0, a1, b0, b1, z0, z1));
              for (let yy = q.bottom + 0.1; yy < q.top - 0.08; yy += 0.07) shWood.push(lbox(M, x0 + 0.05, x1 - 0.05, yy - 0.018, yy + 0.018, zOut * (T2 + 0.02), zOut * (T2 + 0.04)));
            }
          }
          if (ws === "cross" || ws === "grid") {
            // bölme kayıtları (cam önünde ince çıtalar)
            const xsM = ws === "cross" ? [(A + B) / 2] : [A + wd / 3, A + (2 * wd) / 3];
            for (const xm of xsM) frameGeoms.push(lbox(M, xm - 0.018, xm + 0.018, q.bottom + fw, q.top - fw, rz - 0.03, rz + 0.03));
            const ym = (q.bottom + q.top) / 2;
            frameGeoms.push(lbox(M, A + fw, B - fw, ym - 0.018, ym + 0.018, rz - 0.03, rz + 0.03));
          }
          if (wd > 0.7 && !modern) frameGeoms.push(lbox(M, (A + B) / 2 - fw * 0.45, (A + B) / 2 + fw * 0.45, q.bottom + fw, transom || q.top - fw, rz - 0.035, rz + 0.035));
          if (transom) frameGeoms.push(lbox(M, A + fw, B - fw, transom - fw * 0.45, transom + fw * 0.45, rz - 0.035, rz + 0.035));
          // kanat çerçeveleri (ince iç kasa)
          const sash = 0.035;
          const cols = wd > 0.7 && !modern ? [[A + fw, (A + B) / 2 - fw * 0.45], [(A + B) / 2 + fw * 0.45, B - fw]] : [[A + fw, B - fw]];
          for (const [x0, x1] of cols) {
            const y0 = q.bottom + fw;
            const y1 = (transom || q.top) - (transom ? fw * 0.45 : fw);
            for (const [a0, a1, b0, b1] of [[x0, x1, y0, y0 + sash], [x0, x1, y1 - sash, y1], [x0, x0 + sash, y0, y1], [x1 - sash, x1, y0, y1]]) frameGeoms.push(lbox(M, a0, a1, b0, b1, rz - 0.025, rz + 0.025));
          }
          if (zOut) {
            // dış denizlik (öne taşar) ve iç denizlik
            sillGeoms.push(lbox(M, A - 0.06, B + 0.06, q.bottom - 0.05, q.bottom, rz, zOut * (T2 + 0.07)));
            if (q.bottom > 0.3) sillGeoms.push(lbox(M, A - 0.04, B + 0.04, q.bottom - 0.03, q.bottom + 0.004, rz, -zOut * (T2 + 0.035)));
          }
        }
      } else if (q.o.style && !WOOD_DOORS.includes(q.o.style)) {
        // çelik / cam / sürgülü cam kapı
        const st = q.o.style;
        const zs = zOut || 1; // dış yön
        const wd = q.b - q.a, top = q.top, bot = q.bottom;
        const kasa = 0.06;
        // kasa (her türde, antrasit çelik ya da doğrama rengi)
        const isSteel = STEEL_DOORS.includes(st);
        const kb = isSteel ? steelGeoms : frameGeoms;
        kb.push(lbox(M, q.a, q.a + kasa, bot, top, -T2 * 0.6, T2 * 0.6));
        kb.push(lbox(M, q.b - kasa, q.b, bot, top, -T2 * 0.6, T2 * 0.6));
        kb.push(lbox(M, q.a, q.b, top - kasa, top, -T2 * 0.6, T2 * 0.6));
        const zc = zs * (T2 - 0.08);
        if (isSteel) {
          (st === "steelwood" ? doorGeoms : steelGeoms).push(lbox(M, q.a + kasa, q.b - kasa, bot + 0.01, top - kasa, zc - 0.035, zc + 0.035));
          if (st === "steel2") {
            // klasik daire kapısı: iki kabartma panel (çerçeveli) + kapı dürbünü
            const x0 = q.a + kasa + 0.12, x1 = q.b - kasa - 0.12, h = top - kasa - bot;
            for (const [y0, y1] of [[bot + 0.15, bot + h * 0.45], [bot + h * 0.52, top - kasa - 0.15]]) {
              for (const [a0, a1, b0, b1] of [[x0, x1, y0, y0 + 0.04], [x0, x1, y1 - 0.04, y1], [x0, x0 + 0.04, y0, y1], [x1 - 0.04, x1, y0, y1]]) for (const sz of [1, -1]) steelLineGeoms.push(lbox(M, a0, a1, b0, b1, zc + sz * 0.035, zc + sz * 0.05));
              for (const sz of [1, -1]) steelGeoms.push(lbox(M, x0 + 0.08, x1 - 0.08, y0 + 0.08, y1 - 0.08, zc + sz * 0.035, zc + sz * 0.045));
            }
            const cx = (q.a + q.b) / 2;
            metalGeoms.push(lbox(M, cx - 0.015, cx + 0.015, bot + 1.5, bot + 1.53, zc + zs * 0.035, zc + zs * 0.05));
          } else {
            // yatay oluklar (dış yüz)
            const n = st === "steelwood" ? 9 : 5;
            for (let i = 1; i < n; i++) {
              const y = bot + ((top - kasa - bot) * i) / n;
              (st === "steelwood" ? panelGeoms : steelLineGeoms).push(lbox(M, q.a + kasa + 0.08, q.b - kasa - 0.08, y - 0.006, y + 0.006, zc + zs * 0.035, zc + zs * 0.042));
            }
          }
          const hx = q.o.hinge ? q.a + kasa + 0.12 : q.b - kasa - 0.12;
          metalGeoms.push(lbox(M, hx - 0.018, hx + 0.018, bot + 0.6, bot + 1.6, zc + zs * 0.07, zc + zs * 0.095));
          for (const yy of [bot + 0.7, bot + 1.5]) metalGeoms.push(lbox(M, hx - 0.012, hx + 0.012, yy - 0.012, yy + 0.012, zc + zs * 0.035, zc + zs * 0.075));
          metalGeoms.push(lbox(M, hx - 0.03, hx + 0.03, bot + 1.0, bot + 1.12, zc - zs * 0.045, zc - zs * 0.035));
        } else {
          // cam kapı: kanat çerçevesi + cam; sürgülü: iki kanat, biri önde
          const leaves = st === "slide" ? 2 : wd > 1.3 ? 2 : 1;
          const lw = (wd - 2 * kasa) / leaves;
          for (let i = 0; i < leaves; i++) {
            let x0 = q.a + kasa + i * lw, x1 = x0 + lw;
            let z = zc;
            if (st === "slide") { z = zc + (i === 0 ? 0.04 : -0.04) * zs; if (i === 0) { x1 += 0.04; } else { x0 -= 0.04; } }
            const f = 0.055, y0 = bot + 0.01, y1 = top - kasa;
            for (const [a0, a1, b0, b1] of [[x0, x1, y0, y0 + f * 1.6], [x0, x1, y1 - f, y1], [x0, x0 + f, y0, y1], [x1 - f, x1, y0, y1]]) frameGeoms.push(lbox(M, a0, a1, b0, b1, z - 0.025, z + 0.025));
            const gg = new THREE.PlaneGeometry(x1 - x0 - 2 * f, y1 - y0 - f * 2.6);
            gg.translate((x0 + x1) / 2, (y0 + f * 1.6 + y1 - f) / 2, z);
            gg.applyMatrix4(M);
            glassGeoms.push(gg);
            const hx = st === "slide" ? (i === 0 ? x1 - 0.1 : x0 + 0.1) : i === 0 && leaves === 2 ? x1 - 0.1 : q.o.hinge ? x0 + 0.1 : x1 - 0.1;
            for (const sz of [1, -1]) metalGeoms.push(lbox(M, hx - 0.012, hx + 0.012, bot + 0.8, bot + 1.3, z + sz * 0.03, z + sz * 0.05));
          }
        }
      } else {
        const zc = (q.o.flip ? -1 : 1) * (T2 - 0.06);
        const dg = new THREE.ExtrudeGeometry(openingShape(q.a + 0.01, q.b - 0.01, q.bottom, q.top - 0.01, q.o.shape), { depth: 0.045, bevelEnabled: false, curveSegments: 16 });
        dg.translate(0, 0, zc - 0.0225);
        dg.applyMatrix4(M);
        doorGeoms.push(ni(dg));
        if (q.o.shape === "rect" && q.top - q.bottom > 1.7) {
          // kapı kanadı panelleri ve kol
          const px0 = q.a + 0.13;
          const px1 = q.b - 0.13;
          const hgt = q.top - q.bottom;
          const st = q.o.style ?? "wood";
          if (st === "wood") {
            for (const [y0, y1] of [[q.bottom + 0.15, q.bottom + hgt * 0.42], [q.bottom + hgt * 0.5, q.top - 0.15]])
              for (const sz of [1, -1]) panelGeoms.push(lbox(M, px0, px1, y0, y1, zc + sz * 0.0225, zc + sz * 0.034));
          } else if (st === "amerikan") {
            // Amerikan kapı: 3 sıra × 2 kabartma panel
            const xm = (px0 + px1) / 2, ys = [[q.bottom + 0.15, q.bottom + hgt * 0.36], [q.bottom + hgt * 0.41, q.bottom + hgt * 0.62], [q.bottom + hgt * 0.67, q.top - 0.15]];
            for (const [y0, y1] of ys)
              for (const [x0, x1] of [[px0, xm - 0.05], [xm + 0.05, px1]])
                for (const sz of [1, -1]) panelGeoms.push(lbox(M, x0, x1, y0, y1, zc + sz * 0.0225, zc + sz * 0.034));
          } else if (st === "glass1" || st === "glass2") {
            // camlı iç kapı: dikey şerit ya da üst yarı 4 cam
            const boxes = st === "glass1" ? [[(px0 + px1) / 2 - 0.08, (px0 + px1) / 2 + 0.08, q.bottom + 0.3, q.top - 0.3]] : [[px0, (px0 + px1) / 2 - 0.03, q.bottom + hgt * 0.52, q.bottom + hgt * 0.72], [(px0 + px1) / 2 + 0.03, px1, q.bottom + hgt * 0.52, q.bottom + hgt * 0.72], [px0, (px0 + px1) / 2 - 0.03, q.bottom + hgt * 0.76, q.top - 0.15], [(px0 + px1) / 2 + 0.03, px1, q.bottom + hgt * 0.76, q.top - 0.15]];
            for (const [x0, x1, y0, y1] of boxes)
              for (const sz of [1, -1]) {
                const gg = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
                if (sz < 0) gg.rotateY(Math.PI);
                gg.translate((x0 + x1) / 2, (y0 + y1) / 2, zc + sz * 0.024);
                gg.applyMatrix4(M);
                glassGeoms.push(gg);
                for (const [a0, a1, b0, b1] of [[x0 - 0.02, x1 + 0.02, y0 - 0.02, y0], [x0 - 0.02, x1 + 0.02, y1, y1 + 0.02], [x0 - 0.02, x0, y0, y1], [x1, x1 + 0.02, y0, y1]]) panelGeoms.push(lbox(M, a0, a1, b0, b1, zc + sz * 0.0225, zc + sz * 0.032));
              }
            if (st === "glass2") for (const sz of [1, -1]) panelGeoms.push(lbox(M, px0, px1, q.bottom + 0.15, q.bottom + hgt * 0.45, zc + sz * 0.0225, zc + sz * 0.034));
          }
          const hx = q.o.hinge ? q.a + 0.09 : q.b - 0.09;
          const dir = q.o.hinge ? 1 : -1;
          for (const sz of [1, -1]) {
            metalGeoms.push(lbox(M, hx - 0.025, hx + 0.025, q.bottom + 0.96, q.bottom + 1.1, zc + sz * 0.0225, zc + sz * 0.03));
            metalGeoms.push(lbox(M, Math.min(hx, hx + dir * 0.13), Math.max(hx, hx + dir * 0.13), q.bottom + 1.03, q.bottom + 1.055, zc + sz * 0.05, zc + sz * 0.075));
            metalGeoms.push(lbox(M, hx - 0.012, hx + 0.012, q.bottom + 1.03, q.bottom + 1.055, zc + sz * 0.03, zc + sz * 0.06));
          }
          // pervaz (iki yüzde) ve kasa
          if (q.bottom < 0.005) {
            const pw = 0.075;
            for (const sz of [1, -1]) {
              const z0 = sz * T2;
              const z1 = sz * (T2 + 0.018);
              panelGeoms.push(lbox(M, q.a - pw, q.a, 0, q.top + pw, z0, z1));
              panelGeoms.push(lbox(M, q.b, q.b + pw, 0, q.top + pw, z0, z1));
              panelGeoms.push(lbox(M, q.a - pw, q.b + pw, q.top, q.top + pw, z0, z1));
            }
            panelGeoms.push(lbox(M, q.a, q.a + 0.02, 0, q.top, -T2, T2));
            panelGeoms.push(lbox(M, q.b - 0.02, q.b, 0, q.top, -T2, T2));
            panelGeoms.push(lbox(M, q.a, q.b, q.top - 0.02, q.top, -T2, T2));
          }
        }
      }
    }
    // dış cephe detayları
    if (zOut && !cut) {
      const xs = -(T2 + 0.035);
      const xe = L + T2 + 0.035;
      const gaps = floorOps.map((q) => [q.a - (q.o.shape === "rect" ? 0.08 : 0.01), q.b + (q.o.shape === "rect" ? 0.08 : 0.01)] as [number, number]).sort((p, q) => p[0] - q[0]);
      const spans: [number, number][] = [];
      let x0 = xs;
      for (const [ga, gb] of gaps) {
        if (ga > x0) spans.push([x0, ga]);
        x0 = Math.max(x0, gb);
      }
      if (x0 < xe) spans.push([x0, xe]);
      if (level === 0) {
        // subasman (taş taban) ve çevre kaldırımı
        for (const [a0, a1] of spans) plinthGeoms.push(lbox(M, a0, a1, 0, 0.5, zOut * (T2 - 0.01), zOut * (T2 + 0.035), 1.2));
        const hz = 0.022 + (wi % 5) * 0.0012;
        paveGeoms.push(lbox(M, -(T2 + 0.9), L + T2 + 0.9, -0.03, hz, zOut * (T2 - 0.02), zOut * (T2 + 0.9), 0.6));
        // giriş kapısından bahçeye taş yol
        for (const q of floorOps) paveGeoms.push(lbox(M, q.a - 0.2, q.b + 0.2, -0.03, hz + 0.002, zOut * (T2 + 0.5), zOut * (T2 + 3.6), 0.6));
      } else {
        // kat silmesi (iki kat arasındaki kuşak)
        for (const [a0, a1] of spans) bandGeoms.push(lbox(M, a0, a1, -0.22, 0.06, zOut * (T2 - 0.01), zOut * (T2 + 0.04)));
      }
    }
    if (cut) {
      const cg = new THREE.BoxGeometry(L + ea + eb, 0.015, w.t);
      cg.translate((L + eb - ea) / 2, CUT_H, 0);
      cg.applyMatrix4(M);
      capGeoms.push(ni(cg));
    }
  }
  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, shadow = true) => {
    if (!geos.length) return null;
    const merged = mergeGeometries(geos.map(ni));
    geos.forEach((q) => q.dispose());
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    g.add(mesh);
    return mesh;
  };
  for (const [b, mat, face] of [[bExt, m.wallExt, "ext"], [bInt, m.wallInt, "int"], [bSide, m.wallSide, "side"]] as [Bucket, THREE.Material, string][]) {
    const bg = bucketGeo(b);
    if (!bg) continue;
    const mesh = new THREE.Mesh(bg, mat);
    mesh.userData = { pick: "wall", face, ids: b.ids };
    mesh.castShadow = !cut;
    mesh.receiveShadow = !cut;
    g.add(mesh);
  }
  for (const [tex, b] of altExt) {
    const bg = bucketGeo(b);
    if (!bg) continue;
    const mesh = new THREE.Mesh(bg, m.extAlt(tex));
    mesh.userData = { pick: "wall", face: "ext", ids: b.ids };
    mesh.castShadow = !cut;
    mesh.receiveShadow = !cut;
    g.add(mesh);
  }
  if (fit) {
    const gm = add(glassGeoms, m.glass, false);
    if (gm) gm.userData.glass = true;
    add(doorGeoms, m.door, !cut);
    add(frameGeoms, m.frame, !cut);
    add(sillGeoms, m.sill, !cut);
    add(panelGeoms, m.doorPanel, !cut);
    add(metalGeoms, m.metal, false);
    add(steelGeoms, m.steel, !cut);
    add(shDark, balMats().dark, !cut);
    add(shWood, balMats().wood, !cut);
    add(shGray, balMats().roller, !cut);
    add(steelLineGeoms, m.steelLine, false);
  }
  add(capGeoms, m.cap, false);
  add(plinthGeoms, m.plinth, true);
  add(bandGeoms, m.band, true);
  add(paveGeoms, m.pave, true);
}

/* ---------------- döşeme ---------------- */
function buildSlab(fl: Floor, below: Floor | null, base: number, m: Mats, g: THREE.Group, matOverride?: THREE.Material, T = SLAB) {
  const r = rasterize(fl.walls);
  if (!r) return;
  const { w: W, h: H, cell, blocked } = r;
  const out = outsideMask(r);
  const inside = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) inside[k] = out[k] || blocked[k] ? 0 : 1;
  // alt kattan gelen merdiven boşluğu
  if (below) {
    for (const st of below.stairs.filter((q) => !q.ext)) {
      const { W: sw, D: sd } = stairBox(st, below.height);
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          const k = j * W + i;
          if (!inside[k] || blocked[k]) continue;
          const lp = stairLocal(st, { x: r.x0 + (i + 0.5) * cell, y: r.y0 + (j + 0.5) * cell });
          if (Math.abs(lp.x) <= sw / 2 && Math.abs(lp.y) <= sd / 2) inside[k] = 0;
        }
    }
  }
  // satır koşularını dikdörtgenlere birleştir
  const rects: { i0: number; i1: number; j0: number; j1: number }[] = [];
  let open = new Map<string, { i0: number; i1: number; j0: number; j1: number }>();
  for (let j = 0; j <= H; j++) {
    const runs: [number, number][] = [];
    if (j < H) {
      let i = 0;
      while (i < W) {
        if (inside[j * W + i]) {
          const s = i;
          while (i < W && inside[j * W + i]) i++;
          runs.push([s, i]);
        } else i++;
      }
    }
    const next = new Map<string, { i0: number; i1: number; j0: number; j1: number }>();
    for (const [a, b] of runs) {
      const key = a + ":" + b;
      const prev = open.get(key);
      if (prev) {
        prev.j1 = j + 1;
        next.set(key, prev);
        open.delete(key);
      } else next.set(key, { i0: a, i1: b, j0: j, j1: j + 1 });
    }
    open.forEach((v) => rects.push(v));
    open = next;
  }
  if (!rects.length) return;
  const geos = rects.map((rc) => {
    const x0 = r.x0 + rc.i0 * cell;
    const x1 = r.x0 + rc.i1 * cell;
    const y0 = r.y0 + rc.j0 * cell;
    const y1 = r.y0 + rc.j1 * cell;
    const bg = new THREE.BoxGeometry(x1 - x0, T, y1 - y0);
    bg.translate((x0 + x1) / 2, base - T / 2, (y0 + y1) / 2);
    return ni(bg);
  });
  const merged = mergeGeometries(geos.map(ni));
  geos.forEach((q2) => q2.dispose());
  if (!merged) return;
  const mesh = new THREE.Mesh(merged, matOverride ?? (base > 0.01 ? m.slab : m.floorTop));
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  g.add(mesh);
}

/* ---------------- yapı: direk ve temel ---------------- */
function buildCols(f: FullData, fi: number, base: number, m: Mats, g: THREE.Group) {
  const b = f.build ?? defaultBuild();
  const H = f.floors[fi].height;
  const cs = floorCols(f, fi);
  if (!cs.length) return;
  const geos = cs.map((c) => {
    const bg = new THREE.BoxGeometry(b.colSize, H, b.colSize);
    bg.translate(c.x, base + H / 2, c.y);
    return ni(bg);
  });
  const merged = mergeGeometries(geos);
  geos.forEach((q) => q.dispose());
  if (!merged) return;
  const mesh = new THREE.Mesh(merged, m.concrete);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
}

/** Temel: "dig" = hendek (koyu toprak), "found" = beton (zeminin altında) */
function buildFoundation(f: FullData, fi: number, mode: "dig" | "found", m: Mats, g: THREE.Group) {
  const b = f.build ?? defaultBuild();
  const fl = f.floors[fi];
  if (b.foundation === "none" || !fl.walls.length) return;
  const geos: THREE.BufferGeometry[] = [];
  if (b.foundation === "raft") {
    const xs = fl.walls.flatMap((w) => [w.a.x, w.b.x]);
    const ys = fl.walls.flatMap((w) => [w.a.y, w.b.y]);
    const x0 = Math.min(...xs) - 0.45;
    const x1 = Math.max(...xs) + 0.45;
    const y0 = Math.min(...ys) - 0.45;
    const y1 = Math.max(...ys) + 0.45;
    const h = mode === "dig" ? 0.02 : 0.4;
    const bg = new THREE.BoxGeometry(x1 - x0 + (mode === "dig" ? 0.6 : 0), h, y1 - y0 + (mode === "dig" ? 0.6 : 0));
    bg.translate((x0 + x1) / 2, mode === "dig" ? 0.012 : -0.2, (y0 + y1) / 2);
    geos.push(ni(bg));
  } else {
    for (const w of fl.walls) {
      const dx = w.b.x - w.a.x;
      const dy = w.b.y - w.a.y;
      const L = Math.hypot(dx, dy);
      if (L < 0.05) continue;
      const fw = b.fWidth + (mode === "dig" ? 0.6 : 0);
      const bg = new THREE.BoxGeometry(L + fw, mode === "dig" ? 0.02 : b.fDepth, fw);
      bg.rotateY(-Math.atan2(dy, dx));
      bg.translate((w.a.x + w.b.x) / 2, mode === "dig" ? 0.012 : -b.fDepth / 2, (w.a.y + w.b.y) / 2);
      geos.push(ni(bg));
    }
  }
  const merged = geos.length ? mergeGeometries(geos) : null;
  geos.forEach((q) => q.dispose());
  if (!merged) return;
  const mesh = new THREE.Mesh(merged, mode === "dig" ? m.soil : m.concrete);
  mesh.receiveShadow = true;
  g.add(mesh);
}

/** Kaide: ev zeminden yükseltilmişse duvarların altında zeminden döşemeye kadar beton / taş blok */
function buildPlinth(f: FullData, fi: number, m: Mats, g: THREE.Group) {
  const b = f.build ?? defaultBuild();
  const fl = f.floors[fi];
  if (!(b.plinth > 0.01) || !fl || !fl.walls.length) return;
  const mat = b.plinthTex === "stone" ? m.plinth : m.concrete;
  const geos: THREE.BufferGeometry[] = [];
  for (const w of fl.walls) {
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const L = Math.hypot(dx, dy);
    if (L < 0.05) continue;
    const bg = new THREE.BoxGeometry(L + w.t, b.plinth + 0.3, w.t + 0.04);
    bg.rotateY(-Math.atan2(dy, dx));
    bg.translate((w.a.x + w.b.x) / 2, (b.plinth - 0.3) / 2, (w.a.y + w.b.y) / 2);
    geos.push(ni(bg));
  }
  const merged = geos.length ? mergeGeometries(geos) : null;
  geos.forEach((q) => q.dispose());
  if (merged) {
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  // kaidenin içi: döşemenin altından zemine kadar dolgu (iç mekân boşluk kalmasın)
  const bs = floorBases(f)[fi];
  const T = bs - (b.slabT ?? 0.2);
  if (T > 0.02) buildSlab(fl, null, bs - (b.slabT ?? 0.2), m, g, m.concrete, T);
}

/* ---------------- oda zemin kaplamaları ---------------- */
function buildRoomFloors(fl: Floor, below: Floor | null, base: number, clip: THREE.Plane[], g: THREE.Group) {
  const rs = fl.rooms.filter((rm) => rm.floor && rm.floor !== "none");
  if (!rs.length) return;
  const r = rasterize(fl.walls);
  if (!r) return;
  const byTex = new Map<string, THREE.BufferGeometry[]>();
  const idsByTex = new Map<string, string[]>();
  for (const rm of rs) {
    const reg = regionAt(r, rm.seed);
    if (!reg || reg.open) continue;
    const { w: W, h: H, cell } = reg;
    const mask = reg.mask;
    if (below)
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          if (!mask[j * W + i]) continue;
          for (const st of below.stairs.filter((q) => !q.ext)) {
            const { W: sw, D: sd } = stairBox(st, below.height);
            const lp = stairLocal(st, { x: reg.x0 + (i + 0.5) * cell, y: reg.y0 + (j + 0.5) * cell });
            if (Math.abs(lp.x) <= sw / 2 && Math.abs(lp.y) <= sd / 2) mask[j * W + i] = 0;
          }
        }
    const col = new THREE.Color(rm.floorColor ?? FLOOR_DEFAULT[rm.floor!] ?? "#cccccc");
    const size = TEX_SIZE[rm.floor!] ?? 1;
    const key = rm.floor!;
    // satır koşularını dikdörtgenlere birleştir
    let open = new Map<string, { i0: number; i1: number; j0: number; j1: number }>();
    const rects: { i0: number; i1: number; j0: number; j1: number }[] = [];
    for (let j = 0; j <= H; j++) {
      const runs: [number, number][] = [];
      if (j < H) {
        let i = 0;
        while (i < W) {
          if (mask[j * W + i]) {
            const st = i;
            while (i < W && mask[j * W + i]) i++;
            runs.push([st, i]);
          } else i++;
        }
      }
      const next = new Map<string, { i0: number; i1: number; j0: number; j1: number }>();
      for (const [a, b] of runs) {
        const k = a + ":" + b;
        const pv = open.get(k);
        if (pv) {
          pv.j1 = j + 1;
          next.set(k, pv);
          open.delete(k);
        } else next.set(k, { i0: a, i1: b, j0: j, j1: j + 1 });
      }
      open.forEach((v) => rects.push(v));
      open = next;
    }
    for (const rc of rects) {
      const x0 = reg.x0 + rc.i0 * cell;
      const x1 = reg.x0 + rc.i1 * cell;
      const y0 = reg.y0 + rc.j0 * cell;
      const y1 = reg.y0 + rc.j1 * cell;
      // yalnızca üst yüz: iki üçgen
      const pos = [x0, 0, y0, x0, 0, y1, x1, 0, y1, x0, 0, y0, x1, 0, y1, x1, 0, y0];
      const uv: number[] = [];
      const colr: number[] = [];
      for (let k = 0; k < 6; k++) {
        uv.push(pos[k * 3] / size, pos[k * 3 + 2] / size);
        colr.push(col.r, col.g, col.b);
      }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      bg.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      bg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      bg.setAttribute("color", new THREE.Float32BufferAttribute(colr, 3));
      if (!byTex.has(key)) {
        byTex.set(key, []);
        idsByTex.set(key, []);
      }
      byTex.get(key)!.push(bg);
      idsByTex.get(key)!.push(rm.id, rm.id);
    }
  }
  byTex.forEach((geos, key) => {
    const merged = mergeGeometries(geos);
    geos.forEach((q) => q.dispose());
    if (!merged) return;
    const mt = new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, map: getTex(key), normalMap: getNormal(key), roughness: ROUGH[key] ?? 0.85, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(merged, mt);
    mesh.position.y = base + 0.004;
    mesh.userData = { pick: "room", ids: idsByTex.get(key) };
    mesh.receiveShadow = true;
    g.add(mesh);
  });
}

/* ---------------- merdiven ---------------- */
let _balM: Record<string, THREE.Material> | null = null;
function balMats() {
  if (_balM) return _balM as Record<"fascia" | "tile" | "plaster" | "cap" | "dark" | "steel" | "wood" | "roller", THREE.Material>;
  const wood = new THREE.MeshStandardMaterial({ color: "#8a5a36", roughness: 0.7, map: getTex("wood") ?? null });
  _balM = {
    fascia: new THREE.MeshStandardMaterial({ color: "#f2f0ea", roughness: 0.8 }),
    tile: new THREE.MeshStandardMaterial({ color: "#b9ada0", roughness: 0.6 }),
    plaster: new THREE.MeshStandardMaterial({ color: "#ece6da", roughness: 0.9 }),
    cap: new THREE.MeshStandardMaterial({ color: "#d9d4ca", roughness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: "#33363b", roughness: 0.45, metalness: 0.5 }),
    steel: new THREE.MeshStandardMaterial({ color: "#b9bec4", roughness: 0.3, metalness: 0.85 }),
    wood,
    roller: new THREE.MeshStandardMaterial({ color: "#8d9196", roughness: 0.55, metalness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: "#cfe3ea", transparent: true, opacity: 0.28, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }),
  };
  for (const k in _balM) _balM[k].userData.shared = true;
  return _balM as Record<"fascia" | "tile" | "plaster" | "cap" | "dark" | "steel" | "wood" | "roller", THREE.Material>;
}
/** giriş verandası: yükseltilmiş döşeme, basamaklar, sütunlar + çatı, X korkuluk, oturma takımı */
function buildPorches(fl: Floor, base: number, f: FullData, m: Mats, g: THREE.Group) {
  const bm = balMats() as Record<string, THREE.Material>;
  const white = (bm.porchWhite ??= Object.assign(new THREE.MeshStandardMaterial({ color: "#f3f1ec", roughness: 0.6 }), { userData: { shared: true } }));
  const deckM = (bm.deck ??= Object.assign(new THREE.MeshStandardMaterial({ color: "#9a948a", roughness: 0.8, map: getTex("tiles") ?? null }), { userData: { shared: true } }));
  const cushion = (bm.cushion ??= Object.assign(new THREE.MeshStandardMaterial({ color: "#d9d2c4", roughness: 0.95 }), { userData: { shared: true } }));
  for (const p of fl.porches ?? []) {
    const w = fl.walls.find((q) => q.id === p.wall);
    if (!w) continue;
    const r = balconyRect(w, { ...p, rail: "bars", railH: 1, slabT: 0.15 } as Balcony);
    const grp = new THREE.Group();
    grp.userData = { pick: "porch", id: p.id };
    grp.position.set(r.c.x, 0, r.c.y);
    grp.rotation.y = -Math.atan2(r.u.y, r.u.x);
    const s = p.side;
    const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material, rotY = 0) => {
      const me = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      me.position.set(x, y, s * z);
      me.rotation.y = rotY;
      me.castShadow = true;
      me.receiveShadow = true;
      grp.add(me);
      return me;
    };
    const H = Math.max(0.15, base); // döşeme üstü
    const z0 = r.o0, z1 = r.o0 + p.d, zc = (z0 + z1) / 2;
    // kaide (taş/tuğla) + döşeme
    add(p.w, H - 0.05, p.d, 0, (H - 0.05) / 2, zc, m.plinth);
    add(p.w + 0.06, 0.06, p.d + 0.03, 0, H - 0.03, zc + 0.015, deckM);
    // basamaklar: döşeme son basamak sayılır; alçak (≤22 cm) verandada basamak yok
    const n = H <= 0.22 ? 0 : Math.max(2, Math.round(H / 0.17));
    const sw = Math.min(2.2, p.w * 0.4);
    const stepX = porchStepX(fl, p);
    const stepM = p.concrete ? m.concrete : m.plinth;
    for (let k = 1; k < n; k++) {
      const topY = H - (k * H) / n;
      const zk = z1 + 0.15 + (k - 1) * 0.3;
      add(sw, topY, 0.3, stepX, topY / 2, zk, stepM);
      add(sw + 0.04, 0.04, 0.32, stepX, topY - 0.02, zk, deckM);
    }
    // sütunlar + çatı
    const top = base + (fl.height ?? 2.8);
    if (p.cols > 0) {
      const xs = porchColXs(fl, p);
      for (const x of xs) {
        const ch = top - H - 0.3;
        add(0.28, 0.12, 0.28, x, H + 0.06, z1 - 0.2, white);
        add(0.22, ch, 0.22, x, H + ch / 2, z1 - 0.2, white);
        add(0.3, 0.1, 0.3, x, H + ch + 0.05, z1 - 0.2, white);
      }
      // kiriş + saçaklı çatı (düz ya da duvardan dışa eğimli)
      add(p.w + 0.1, 0.25, 0.3, 0, top - 0.17, z1 - 0.2, white);
      const rc = (bm["roofc" + f.roof.color] ??= Object.assign(new THREE.MeshStandardMaterial({ color: f.roof.color, roughness: 0.7 }), { userData: { shared: true } }));
      if (p.roof === "shed") {
        const run = p.d + 0.5, rise = Math.min(0.9, run * 0.3);
        const len = Math.hypot(run, rise);
        const me = add(p.w + 0.6, 0.12, len, 0, top + 0.02 + rise / 2, zc + 0.15, rc);
        me.rotation.x = s * Math.atan2(rise, run);
      } else add(p.w + 0.6, 0.2, p.d + 0.5, 0, top + 0.02, zc + 0.15, rc);
      // kemerler: iki sütun arası yarım daire açıklık (kiriş altında)
      if (p.arch && xs.length > 1) {
        const yb = top - 0.3;
        for (let i = 0; i + 1 < xs.length; i++) {
          const bw = xs[i + 1] - xs[i] - 0.22;
          if (bw < 0.6) continue;
          const r = Math.min(bw / 2, Math.max(0.3, yb - H - 2.0));
          const sh = new THREE.Shape();
          sh.moveTo(-bw / 2, 0);
          sh.lineTo(-bw / 2, r);
          sh.lineTo(bw / 2, r);
          sh.lineTo(bw / 2, 0);
          sh.absellipse(0, 0, bw / 2, r, 0, Math.PI, false, 0);
          const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false, curveSegments: 20 });
          const me = new THREE.Mesh(geo, white);
          me.position.set((xs[i] + xs[i + 1]) / 2, yb - r, s * (z1 - 0.2) - 0.1);
          me.castShadow = true;
          grp.add(me);
        }
      }
    }
    // korkuluk (basamak boşluğu açık)
    if (p.rail !== "none") {
      const RH = 0.9;
      const gap0 = stepX - sw / 2, gap1 = stepX + sw / 2;
      const runs: [number, number, number, number][] = [];
      const fz = z1 - 0.06;
      if (gap0 > -p.w / 2 + 0.1) runs.push([-p.w / 2 + 0.06, fz, gap0, fz]);
      if (gap1 < p.w / 2 - 0.1) runs.push([gap1, fz, p.w / 2 - 0.06, fz]);
      runs.push([-p.w / 2 + 0.06, z0 + 0.05, -p.w / 2 + 0.06, fz], [p.w / 2 - 0.06, z0 + 0.05, p.w / 2 - 0.06, fz]);
      for (const [xa, za, xb, zb] of runs) {
        const len = Math.hypot(xb - xa, zb - za);
        if (len < 0.2) continue;
        const ax = Math.abs(xb - xa) > 1e-3;
        const cx = (xa + xb) / 2, cz = (za + zb) / 2;
        const box = (th: number, h: number, y: number, l = len) => add(ax ? l : th, h, ax ? th : l, cx, y, cz, white);
        box(0.07, 0.06, H + RH);
        box(0.06, 0.05, H + 0.1);
        const nPost = Math.max(2, Math.ceil(len / 1.3) + 1);
        for (let k = 0; k < nPost; k++) { const t = k / (nPost - 1); add(0.08, RH, 0.08, xa + (xb - xa) * t, H + RH / 2, za + (zb - za) * t, white); }
        if (p.rail === "x") {
          for (let k = 0; k < nPost - 1; k++) {
            const t0 = k / (nPost - 1), t1 = (k + 1) / (nPost - 1);
            const ux = xa + (xb - xa) * t0, uz = za + (zb - za) * t0, vx = xa + (xb - xa) * t1, vz = za + (zb - za) * t1;
            const seg = Math.hypot(vx - ux, vz - uz), hh = RH - 0.15;
            const diag = Math.hypot(seg, hh), ang = Math.atan2(hh, seg);
            for (const sg of [1, -1]) {
              const me = new THREE.Mesh(new THREE.BoxGeometry(diag, 0.04, 0.04), white);
              me.position.set((ux + vx) / 2, H + 0.13 + hh / 2, s * (uz + vz) / 2);
              me.rotation.set(0, ax ? 0 : -s * Math.PI / 2, sg * ang, "YXZ");
              me.castShadow = true;
              grp.add(me);
            }
          }
        } else {
          const nb = Math.max(2, Math.round(len / 0.12));
          for (let k = 0; k <= nb; k++) { const t = k / nb; add(0.03, RH - 0.15, 0.03, xa + (xb - xa) * t, H + 0.13 + (RH - 0.15) / 2, za + (zb - za) * t, white); }
        }
      }
    }
    // oturma takımı: kapının ve basamağın yanındaki boş bölgede (kapıyı kapatmaz)
    if (p.seat && p.d >= 1.6) {
      const dir = stepX <= 0 ? 1 : -1;
      const zw = p.w / 2 - 1.05; // kapı payından kenara kalan genişlik
      if (zw >= 0.7) {
        const cx = dir * (0.9 + zw / 2 - 0.05);
        const zz = z0 + 0.55;
        const wood = bm.wood;
        if (zw >= 1.7) {
          add(1.6, 0.42, 0.7, cx, H + 0.21, zz, wood);
          add(1.5, 0.12, 0.6, cx, H + 0.48, zz + 0.02, cushion);
          add(1.6, 0.45, 0.12, cx, H + 0.65, zz - 0.3, wood);
        } else {
          add(0.7, 0.42, 0.7, cx, H + 0.21, zz, wood);
          add(0.6, 0.1, 0.6, cx, H + 0.47, zz + 0.02, cushion);
          add(0.7, 0.45, 0.12, cx, H + 0.65, zz - 0.3, wood);
        }
        const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.45, 18), wood);
        tb.position.set(cx, H + 0.225, s * (zz + 0.85));
        tb.castShadow = true;
        grp.add(tb);
      }
    }
    // dekoratif oturma: kapının bir yanında koltuk + renkli yastıklar + sehpa + puflar, öbür yanında masa + sandalyeler
    if (p.deco && p.d >= 1.6) {
      const wood = bm.wood;
      const cm = (c: string) => (bm["cush" + c] ??= Object.assign(new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }), { userData: { shared: true } }));
      const cyl = (r: number, h: number, x: number, y: number, z: number, mat: THREE.Material) => { const me = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), mat); me.position.set(x, y, s * z); me.castShadow = true; grp.add(me); };
      const half = p.w / 2, gap = 1.3;
      const zW = z0 + 0.45, zM = z0 + Math.min(p.d - 0.5, 1.35);
      // sol: koltuk
      const L0 = -half + 0.3, L1 = -gap;
      if (L1 - L0 >= 1.6) {
        const sw2 = Math.min(2.2, L1 - L0 - 0.2), cx = (L0 + L1) / 2;
        add(sw2, 0.4, 0.75, cx, H + 0.2, zW, wood);
        add(sw2 - 0.1, 0.14, 0.65, cx, H + 0.47, zW + 0.03, cushion);
        add(sw2, 0.42, 0.12, cx, H + 0.66, zW - 0.33, wood);
        const cc = ["#c96b4a", "#5b7c99", "#e2c07a", "#7d9a6a"];
        const nc = Math.max(2, Math.floor(sw2 / 0.55));
        for (let k = 0; k < nc; k++) { const me = add(0.4, 0.38, 0.12, cx - sw2 / 2 + 0.3 + (k * (sw2 - 0.6)) / Math.max(1, nc - 1), H + 0.73, zW - 0.2, cm(cc[k % cc.length])); me.rotation.x = s * -0.25; }
        if (p.d >= 2) cyl(0.32, 0.42, cx, H + 0.21, zM + 0.1, wood);
        for (const dx of [-0.75, 0.75]) if (p.d >= 2) cyl(0.24, 0.4, cx + dx, H + 0.2, zM + 0.25, cm(dx < 0 ? "#e2c07a" : "#5b7c99"));
      }
      // sağ: masa + 4 sandalye
      const R0 = gap, R1 = half - 0.3;
      if (R1 - R0 >= 1.8) {
        const cx = (R0 + R1) / 2, zc2 = z0 + p.d / 2;
        add(1.2, 0.05, 0.8, cx, H + 0.75, zc2, wood);
        for (const [dx, dz] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.3], [0.5, 0.3]]) add(0.05, 0.72, 0.05, cx + dx, H + 0.36, zc2 + dz, wood);
        for (const [dx, dz, bz] of [[-0.3, -0.6, -0.2], [0.3, -0.6, -0.2], [-0.3, 0.6, 0.2], [0.3, 0.6, 0.2]]) {
          add(0.44, 0.05, 0.42, cx + dx, H + 0.45, zc2 + dz, wood);
          add(0.44, 0.42, 0.05, cx + dx, H + 0.68, zc2 + dz + bz, wood);
          add(0.4, 0.06, 0.38, cx + dx, H + 0.5, zc2 + dz, cm("#c96b4a"));
          for (const [lx, lz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) add(0.04, 0.45, 0.04, cx + dx + lx, H + 0.225, zc2 + dz + lz, wood);
        }
      }
    }
    g.add(grp);
  }
}

/** kahve alanı: duvara bağlı açılır-kapanır tente (manivelalı) + sofra takımı */
function buildAwnings(fl: Floor, base: number, m: Mats, g: THREE.Group) {
  const bm = balMats() as Record<string, THREE.Material>;
  const mat = (key: string, color: string, rough = 0.7) => (bm[key] ??= Object.assign(new THREE.MeshStandardMaterial({ color, roughness: rough }), { userData: { shared: true } }));
  const dark = mat("awnDark", "#2c2e31", 0.5), wood = mat("awnWood", "#9b7447", 0.8), chairM = mat("awnChair", "#7c766b", 0.9), stone = mat("awnStone", "#b9b4a8", 0.9);
  const rug = mat("awnRug", "#d8cfbd", 1), pot = mat("awnPot", "#4a4d50", 0.8), leaf = mat("awnLeaf", "#4d7a3a", 0.9);
  for (const a of fl.awnings ?? []) {
    const w = fl.walls.find((q) => q.id === a.wall);
    if (!w) continue;
    const r = balconyRect(w, { ...a, rail: "bars", railH: 1, slabT: 0.15 } as Balcony);
    const grp = new THREE.Group();
    grp.userData = { pick: "awning", id: a.id };
    grp.position.set(r.c.x, 0, r.c.y);
    grp.rotation.y = -Math.atan2(r.u.y, r.u.x);
    const s = a.side;
    const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mt: THREE.Material, rx = 0) => {
      const me = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mt);
      me.position.set(x, y, s * z);
      me.rotation.x = rx;
      me.castShadow = true;
      me.receiveShadow = true;
      grp.add(me);
      return me;
    };
    const cyl = (rad: number, h: number, x: number, y: number, z: number, mt: THREE.Material, axis: "x" | "y" = "y") => {
      const me = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 20), mt);
      me.position.set(x, y, s * z);
      if (axis === "x") me.rotation.z = Math.PI / 2;
      me.castShadow = true;
      grp.add(me);
      return me;
    };
    const z0 = r.o0, z1 = r.o0 + a.d, zc = (z0 + z1) / 2;
    const fabric = mat("awnFab" + a.color, a.color, 0.85);
    // taş döşeme
    add(a.w, 0.06, a.d, 0, 0.03, zc, stone);
    // tente: duvarda yuvarlak mil (kapalıyken kumaş sarılı), açıkken eğimli kumaş + yan kollar + ön tutma çubuğu
    const ym = base + 2.5, rr = 0.07;
    if (!a.open) {
      cyl(0.13, a.w - 0.1, 0, ym, z0 + 0.14, fabric, "x");
      add(a.w - 0.1, 0.05, 0.3, 0, ym + 0.14, z0 + 0.15, dark);
    } else {
      const drop = Math.min(0.75, a.d * 0.28), run = a.d - 0.12, len = Math.hypot(run, drop), ang = s * Math.atan2(drop, run);
      cyl(rr, a.w, 0, ym, z0 + 0.1, dark, "x");
      add(a.w, 0.018, len, 0, ym - drop / 2 + 0.01, z0 + 0.1 + run / 2, fabric, ang);
      // dalgalı alt kenar: küçük yarım daireler yerine ince şerit + sarkan ön pervaz
      add(a.w, 0.2, 0.02, 0, ym - drop - 0.1, z1 - 0.02, fabric);
      for (const sx of [-1, 1]) add(0.04, 0.04, len, sx * (a.w / 2 - 0.08), ym - drop / 2 - 0.03, z0 + 0.1 + run / 2, dark, ang);
      add(a.w, 0.05, 0.05, 0, ym - drop - 0.04, z1 - 0.04, dark);
    }
    // manivela: soldan duvara bağlı sarkan çubuk + kol
    const cx = -a.w / 2 - 0.12;
    cyl(0.04, 0.12, cx + 0.06, ym, z0 + 0.1, dark, "x");
    cyl(0.012, ym - 1.15, cx, (ym + 1.15) / 2, z0 + 0.1, dark);
    add(0.025, 0.025, 0.28, cx, 1.15, z0 + 0.24, dark);
    cyl(0.03, 0.05, cx, 1.15, z0 + 0.4, dark);
    // sofra takımı
    if (a.table) {
      const tz = zc + 0.1;
      add(Math.min(a.w - 0.4, 3.2), 0.012, Math.min(a.d - 0.4, 2.4), 0, 0.065, tz, rug);
      const tw = Math.min(1.8, a.w - 1.2), td = 0.9;
      add(tw, 0.05, td, 0, 0.77, tz, wood);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(0.06, 0.72, 0.06, dx * (tw / 2 - 0.1), 0.42, tz + dz * (td / 2 - 0.1), dark);
      const n = tw > 1.5 ? 2 : 1;
      for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
        const x = n === 1 ? 0 : (i === 0 ? -1 : 1) * tw * 0.25, z = tz + side * (td / 2 + 0.28);
        add(0.45, 0.05, 0.45, x, 0.5, z, chairM);
        add(0.45, 0.42, 0.05, x, 0.74, z + side * 0.21, chairM);
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(0.04, 0.46, 0.04, x + dx * 0.19, 0.28, z + dz * 0.19, dark);
      }
      // iki ucu: sandalye
      for (const side of [-1, 1]) { const x = side * (tw / 2 + 0.3);
        add(0.45, 0.05, 0.45, x, 0.5, tz, chairM);
        add(0.05, 0.42, 0.45, x + side * 0.21, 0.74, tz, chairM);
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(0.04, 0.46, 0.04, x + dx * 0.19, 0.28, tz + dz * 0.19, dark);
      }
    }
    // saksılar: duvar dibinde sağ köşe
    cyl(0.26, 0.5, a.w / 2 - 0.35, 0.31, z0 + 0.35, pot);
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), leaf);
    bush.position.set(a.w / 2 - 0.35, 0.75, s * (z0 + 0.35));
    bush.castShadow = true;
    grp.add(bush);
    g.add(grp);
  }
}

function buildBalconies(fl: Floor, base: number, m: Mats, g: THREE.Group) {
  for (const b of fl.balconies ?? []) {
    const w = fl.walls.find((q) => q.id === b.wall);
    if (!w) continue;
    const r = balconyRect(w, b);
    const grp = new THREE.Group(); grp.userData = { pick: "balcony", id: b.id };
    grp.position.set(r.c.x, base, r.c.y);
    grp.rotation.y = -Math.atan2(r.u.y, r.u.x);
    const s = b.side;
    const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const me = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      me.position.set(x, y, s * z);
      me.castShadow = true;
      me.receiveShadow = true;
      grp.add(me);
    };
    const z0 = r.o0, z1 = r.o0 + b.d;
    const bm = balMats();
    // döşeme: beton + beyaz alın bandı ve damlalık
    add(b.w, b.slabT, b.d, 0, -b.slabT / 2, (z0 + z1) / 2, m.concrete);
    add(b.w + 0.02, b.slabT + 0.02, 0.03, 0, -b.slabT / 2, z1 + 0.005, bm.fascia);
    add(0.03, b.slabT + 0.02, b.d, -b.w / 2 - 0.005, -b.slabT / 2, (z0 + z1) / 2, bm.fascia);
    add(0.03, b.slabT + 0.02, b.d, b.w / 2 + 0.005, -b.slabT / 2, (z0 + z1) / 2, bm.fascia);
    add(b.w - 0.04, 0.012, b.d - 0.02, 0, 0.006, (z0 + z1) / 2, bm.tile);
    // dış uçta zemine inen direkler (altı sundurma gibi örtülü kalır)
    if (b.posts && base > b.slabT + 0.05) {
      const ph = base - b.slabT, pz = z1 - 0.14;
      for (let k = 0; k < b.posts; k++) {
        const px = b.posts === 1 ? 0 : -b.w / 2 + 0.14 + ((b.w - 0.28) * k) / (b.posts - 1);
        add(0.14, ph, 0.14, px, -b.slabT - ph / 2, pz, bm.dark);
        add(0.24, 0.05, 0.24, px, -base + 0.025, pz, m.concrete);
      }
    }
    const H = b.railH;
    const rail = b.rail ?? "concglass";
    // korkuluk: ön ve iki yan
    const runs: [number, number, number, number][] = [
      [-b.w / 2, z1 - 0.06, b.w / 2, z1 - 0.06],
      [-b.w / 2 + 0.06, z0, -b.w / 2 + 0.06, z1 - 0.06],
      [b.w / 2 - 0.06, z0, b.w / 2 - 0.06, z1 - 0.06],
    ];
    for (const [xa, za, xb, zb] of runs) {
      const len = Math.hypot(xb - xa, zb - za);
      const cx = (xa + xb) / 2, cz = (za + zb) / 2;
      const ax = Math.abs(xb - xa) > 0.001;
      const box = (thick: number, h: number, y: number, mat: THREE.Material, l = len) => add(ax ? l : thick, h, ax ? thick : l, cx, y, cz, mat);
      if (rail === "solid") {
        box(0.12, H, H / 2, bm.plaster);
        box(0.16, 0.04, H + 0.02, bm.cap);
      } else if (rail === "concglass") {
        const ch = 0.45;
        box(0.12, ch, ch / 2, bm.plaster);
        box(0.16, 0.035, ch + 0.017, bm.cap);
        box(0.015, H - ch - 0.04, ch + 0.035 + (H - ch - 0.04) / 2, m.glass);
        box(0.035, 0.03, H + 0.01, bm.dark);
      } else if (rail === "glass") {
        box(0.07, 0.06, 0.03, bm.dark);
        box(0.015, H - 0.05, 0.06 + (H - 0.05) / 2, m.glass);
        box(0.045, 0.035, H + 0.02, bm.steel);
      } else if (rail === "hbar") {
        const np = Math.max(2, Math.ceil(len / 1.4) + 1);
        for (let k = 0; k < np; k++) { const t = k / (np - 1); add(0.05, H, 0.05, xa + (xb - xa) * t, H / 2, za + (zb - za) * t, bm.dark); }
        for (const yy of [0.18, 0.4, 0.62, 0.84]) box(0.03, 0.03, yy * H, bm.dark);
        box(0.07, 0.04, H, bm.dark);
      } else if (rail === "wood") {
        const n = Math.max(2, Math.round(len / 0.11));
        for (let k = 0; k <= n; k++) { const t = k / n; add(ax ? 0.07 : 0.03, H - 0.05, ax ? 0.03 : 0.07, xa + (xb - xa) * t, (H - 0.05) / 2 + 0.02, za + (zb - za) * t, bm.wood); }
        box(0.06, 0.05, H, bm.dark);
        box(0.04, 0.04, 0.02, bm.dark);
      } else {
        // klasik demir: seyrek ince antrasit parmaklık
        const n = Math.max(2, Math.round(len / 0.14));
        for (let k = 0; k <= n; k++) { const t = k / n; add(0.02, H - 0.12, 0.02, xa + (xb - xa) * t, (H - 0.12) / 2 + 0.08, za + (zb - za) * t, bm.dark); }
        box(0.05, 0.04, H, bm.dark);
        box(0.03, 0.025, 0.08, bm.dark);
      }
    }
    g.add(grp);
  }
}

function holeRail(st: Stair, Hb: number, base: number, g: THREE.Group) {
  const { W, D } = stairBox(st, Hb);
  const bm = balMats();
  const hg = new THREE.Group();
  const RH = 0.95;
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const me = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    me.position.set(x, y, z);
    me.castShadow = true;
    hg.add(me);
  };
  // yanlar (x = ±W/2) ve başlangıç ucu (y = +D/2); çıkış ucu (y = −D/2) açık
  for (const [x0, z0, x1, z1] of [[-W / 2, -D / 2, -W / 2, D / 2], [W / 2, -D / 2, W / 2, D / 2], [-W / 2, D / 2, W / 2, D / 2]]) {
    const len = Math.hypot(x1 - x0, z1 - z0), ax = Math.abs(x1 - x0) > 1e-3;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    add(ax ? len : 0.015, RH - 0.1, ax ? 0.015 : len, cx, (RH - 0.1) / 2 + 0.05, cz, (balMats() as Record<string, THREE.Material>).glass ?? bm.fascia);
    add(ax ? len + 0.05 : 0.05, 0.04, ax ? 0.05 : len + 0.05, cx, RH, cz, bm.dark);
    add(0.05, RH, 0.05, x0, RH / 2, z0, bm.dark);
    add(0.05, RH, 0.05, x1, RH / 2, z1, bm.dark);
  }
  hg.scale.x = st.mirror ? -1 : 1;
  hg.rotation.y = (-st.rot * Math.PI) / 180;
  hg.position.set(st.x, base, st.y);
  g.add(hg);
}

function buildStair(st: Stair, H: number, base: number, m: Mats, g: THREE.Group) {
  const { treads, tread: TREAD } = stairSteps(H, st);
  const { W, D } = stairBox(st, H);
  const w = st.w;
  const sg = new THREE.Group();
  sg.userData = { pick: "stair", id: st.id };
  const geos: THREE.BufferGeometry[] = [];
  // yerel kutu: x [x0,x1], plan-y [y0,y1], yükseklik [0, top]
  const box = (x0: number, x1: number, y0: number, y1: number, top: number, bottom = 0) => {
    const b = new THREE.BoxGeometry(Math.abs(x1 - x0), top - bottom, Math.abs(y1 - y0));
    b.translate((x0 + x1) / 2, (top + bottom) / 2, (y0 + y1) / 2);
    geos.push(ni(b));
  };
  if (st.kind === "straight") {
    const r = H / (treads + 1);
    for (let i = 0; i < treads; i++) box(-W / 2, W / 2, D / 2 - (i + 1) * TREAD, D / 2 - i * TREAD, (i + 1) * r);
    if (st.ext) {
      // sahanlık (katı beton blok) ve iki yanda korkuluk
      box(-W / 2, W / 2, -D / 2, -D / 2 + LAND, H);
      const RH = 0.95;
      const Ls = D - LAND;
      for (const sx of [-1, 1]) {
        const x = sx * (W / 2 - 0.03);
        const len = Math.hypot(Ls, H);
        const rail = new THREE.BoxGeometry(0.05, 0.05, len);
        rail.rotateX(Math.atan2(H, Ls));
        rail.translate(x, H / 2 + RH, D / 2 - Ls / 2);
        geos.push(ni(rail));
        const flat = new THREE.BoxGeometry(0.05, 0.05, LAND);
        flat.translate(x, H + RH, -D / 2 + LAND / 2);
        geos.push(ni(flat));
        for (let i = 0; i < treads; i += 2) {
          const post = new THREE.BoxGeometry(0.04, RH, 0.04);
          post.translate(x, (i + 1) * r + RH / 2, D / 2 - (i + 0.5) * TREAD);
          geos.push(ni(post));
        }
        for (const yy of [-D / 2 + 0.04, -D / 2 + LAND - 0.04]) {
          const post = new THREE.BoxGeometry(0.04, RH, 0.04);
          post.translate(x, H + RH / 2, yy);
          geos.push(ni(post));
        }
      }
    }
  } else if (st.kind === "spiral") {
    const R = W / 2;
    const r = H / (treads + 1);
    const pole = new THREE.CylinderGeometry(0.07, 0.07, H, 12);
    pole.translate(0, H / 2, 0);
    geos.push(ni(pole));
    for (let i = 0; i < treads; i++) {
      const a0 = (i / treads) * Math.PI * 2;
      const a1 = ((i + 1.15) / treads) * Math.PI * 2;
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(R * Math.cos(a0), R * Math.sin(a0));
      s.absarc(0, 0, R, a0, a1, false);
      s.lineTo(0, 0);
      const e = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 6 });
      e.rotateX(Math.PI / 2);
      e.translate(0, (i + 1) * r, 0);
      geos.push(ni(e));
    }
  } else {
    const k1 = Math.ceil(treads / 2);
    const k2 = treads - k1;
    const r = H / (treads + 2);
    const x0 = -W / 2;
    const y0 = -D / 2;
    for (let i = 0; i < k1; i++) box(x0, x0 + w, D / 2 - (i + 1) * TREAD, D / 2 - i * TREAD, (i + 1) * r);
    if (st.kind === "L") {
      box(x0, x0 + w, y0, y0 + w, (k1 + 1) * r);
      for (let j = 0; j < k2; j++) box(x0 + w + j * TREAD, x0 + w + (j + 1) * TREAD, y0, y0 + w, (k1 + 2 + j) * r);
    } else {
      box(x0, W / 2, y0, y0 + w, (k1 + 1) * r);
      for (let j = 0; j < k2; j++) box(W / 2 - w, W / 2, y0 + w + j * TREAD, y0 + w + (j + 1) * TREAD, (k1 + 2 + j) * r);
    }
  }
  if (!geos.length) return;
  const merged = mergeGeometries(geos.map(ni));
  geos.forEach((q) => q.dispose());
  if (!merged) return;
  const mesh = new THREE.Mesh(merged, m.stair);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  sg.add(mesh);
  sg.scale.x = st.mirror ? -1 : 1;
  sg.rotation.y = (-st.rot * Math.PI) / 180;
  sg.position.set(st.x, base, st.y);
  g.add(sg);
}

/* ---------------- eşya ---------------- */
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function colorMat(color: string, clip: THREE.Plane[]) {
  const key = color + (clip.length ? ":c" : "");
  let mt = matCache.get(key);
  if (!mt) {
    mt = new THREE.MeshStandardMaterial({ color, roughness: 0.8, clippingPlanes: clip });
    matCache.set(key, mt);
  } else mt.clippingPlanes = clip;
  return mt;
}


/* ---- halı dokusu: tuvalde çizilen işlemeli, dokuma görünümlü halı (renk + ölçüye göre önbellekte) ---- */
const rugTexCache = new Map<string, { map: THREE.Texture; bump: THREE.Texture } | null>();
function rugTextures(color: string, w: number, d: number): { map: THREE.Texture; bump: THREE.Texture } | null {
  if (typeof document === "undefined") return null;
  const key = `${color}|${w.toFixed(1)}|${d.toFixed(1)}`;
  if (rugTexCache.has(key)) return rugTexCache.get(key)!;
  const ppm = Math.min(230, 1000 / Math.max(w, d));
  const W = Math.max(64, Math.round(w * ppm)), H = Math.max(64, Math.round(d * ppm));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const bv = document.createElement("canvas"); bv.width = W; bv.height = H;
  const c = cv.getContext("2d"), b = bv.getContext("2d");
  if (!c || !b) { rugTexCache.set(key, null); return null; }
  let seed = 7; for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const base = new THREE.Color(color), hsl = { h: 0, s: 0, l: 0 }; base.getHSL(hsl);
  const hex = (h: number, sat: number, l: number) => "#" + new THREE.Color().setHSL(((h % 1) + 1) % 1, Math.min(1, Math.max(0, sat)), Math.min(1, Math.max(0, l))).getHexString();
  const field = hex(hsl.h, Math.max(0.45, hsl.s), Math.min(0.42, Math.max(0.3, hsl.l)));
  const dark = hex(hsl.h, Math.max(0.45, hsl.s), 0.17);
  const mid = hex(hsl.h, Math.max(0.4, hsl.s) * 0.9, 0.5);
  const light = hex(hsl.h, 0.45, 0.76);
  const cream = "#efe3c6", gold = "#d6aa4f";
  const accent = hex(hsl.h + 0.5, 0.5, 0.36);
  const accent2 = hex(hsl.h + 0.08, 0.6, 0.45);
  const m = Math.min(W, H);
  const bw = Math.max(10, Math.min(0.2 * ppm * 1.4, m * 0.15));  // ana bordür kalınlığı
  const line = Math.max(2, bw * 0.12);
  // 1) bordürler (dıştan içe)
  const rect = (x: number, y: number, ww: number, hh: number, col: string) => { c.fillStyle = col; c.fillRect(x, y, ww, hh); };
  rect(0, 0, W, H, dark);
  let o = line * 0.8;
  rect(o, o, W - 2 * o, H - 2 * o, gold); o += line * 0.7;
  rect(o, o, W - 2 * o, H - 2 * o, dark); o += line;
  const bx = o; // ana bordür başlangıcı
  rect(bx, bx, W - 2 * bx, H - 2 * bx, accent);
  const fx = bx + bw; // alan başlangıcı (bordür sonrası)
  rect(fx - line * 1.4, fx - line * 1.4, W - 2 * (fx - line * 1.4), H - 2 * (fx - line * 1.4), cream);
  rect(fx - line * 0.6, fx - line * 0.6, W - 2 * (fx - line * 0.6), H - 2 * (fx - line * 0.6), dark);
  rect(fx, fx, W - 2 * fx, H - 2 * fx, field);
  const FW = W - 2 * fx, FH = H - 2 * fx;
  // 2) bordür motifleri: değişen baklava + çiçek
  const step = bw * 1.0;
  const diamond = (cx: number, cy: number, rx: number, ry: number, col: string) => { c.fillStyle = col; c.beginPath(); c.moveTo(cx, cy - ry); c.lineTo(cx + rx, cy); c.lineTo(cx, cy + ry); c.lineTo(cx - rx, cy); c.closePath(); c.fill(); };
  const motif = (cx: number, cy: number, i: number) => {
    const r = bw * 0.36;
    diamond(cx, cy, r, r, i % 2 ? cream : light);
    diamond(cx, cy, r * 0.55, r * 0.55, i % 2 ? accent2 : dark);
    c.fillStyle = gold; c.beginPath(); c.arc(cx, cy, Math.max(1, r * 0.16), 0, Math.PI * 2); c.fill();
  };
  const x0b = bx + bw / 2, x1b = W - bx - bw / 2;
  const nX = Math.max(2, Math.round((x1b - x0b) / step)), nY = Math.max(2, Math.round((H - 2 * bx - bw) / step));
  for (let i = 0; i <= nX; i++) { const x = x0b + ((x1b - x0b) * i) / nX; motif(x, bx + bw / 2, i); motif(x, H - bx - bw / 2, i); }
  for (let j = 1; j < nY; j++) { const y = bx + bw / 2 + ((H - 2 * bx - bw) * j) / nY; motif(bx + bw / 2, y, j); motif(W - bx - bw / 2, y, j); }
  // 3) alan: ince kafes (küçük baklavalar) – iç kısım çok kalabalık olmasın
  c.save(); c.beginPath(); c.rect(fx, fx, FW, FH); c.clip();
  if (FW > 60 && FH > 60) {
    const gs = Math.max(14, Math.min(FW, FH) / 7);
    for (let yy = -gs, r = 0; yy < FH + gs; yy += gs / 2, r++) for (let xx = (r % 2 ? gs / 2 : 0) - gs; xx < FW + gs; xx += gs) {
      const cx = fx + xx, cy = fx + yy;
      diamond(cx, cy, gs * 0.2, gs * 0.2, hex(hsl.h, 0.45, 0.4));
      diamond(cx, cy, gs * 0.08, gs * 0.08, light);
    }
    // köşe üçgenleri
    const q = Math.min(FW, FH) * 0.34;
    c.fillStyle = dark;
    for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const ox = fx + sx * FW, oy = fx + sy * FH, dx = sx ? -1 : 1, dy = sy ? -1 : 1;
      c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + dx * q * 1.25, oy); c.lineTo(ox, oy + dy * q * 1.25); c.closePath(); c.fill();
      c.fillStyle = gold; c.beginPath(); c.moveTo(ox + dx * q * 0.05, oy + dy * q * 0.05); c.lineTo(ox + dx * q * 0.9, oy + dy * q * 0.05); c.lineTo(ox + dx * q * 0.05, oy + dy * q * 0.9); c.closePath(); c.lineWidth = Math.max(1, line * 0.5); c.strokeStyle = gold; c.stroke();
      c.fillStyle = dark;
    }
    // merkez madalyon: iç içe baklavalar + çiçek
    const mx = fx + FW / 2, my = fx + FH / 2, a = FW * 0.42, bb = FH * 0.44;
    const cols = [dark, gold, light, accent, cream, field, accent2, dark, cream];
    for (let k = 0; k < cols.length; k++) { const t = 1 - k * 0.105; diamond(mx, my, a * t, bb * t, cols[k]); }
    // uç sarkıtları
    const pr = Math.min(a, bb) * 0.14;
    diamond(mx, my - bb * 1.06, pr * 0.8, pr, gold); diamond(mx, my + bb * 1.06, pr * 0.8, pr, gold);
    diamond(mx - a * 1.06, my, pr, pr * 0.8, gold); diamond(mx + a * 1.06, my, pr, pr * 0.8, gold);
    // merkez çiçek: 8 yapraklı
    const fr = Math.min(a, bb) * 0.2;
    for (let k = 0; k < 8; k++) {
      const ang = (k * Math.PI) / 4; c.save(); c.translate(mx, my); c.rotate(ang);
      c.fillStyle = k % 2 ? gold : cream; c.beginPath(); c.ellipse(0, -fr * 0.62, fr * 0.2, fr * 0.5, 0, 0, Math.PI * 2); c.fill(); c.restore();
    }
    c.fillStyle = dark; c.beginPath(); c.arc(mx, my, fr * 0.22, 0, Math.PI * 2); c.fill();
  } else {
    diamond(fx + FW / 2, fx + FH / 2, FW * 0.34, FH * 0.38, light);
  }
  c.restore();
  // 4) dokuma ipliği: ince çizgiler + benekler + yıpranma
  c.globalAlpha = 0.09; c.fillStyle = "#000";
  for (let y = 0; y < H; y += 2) c.fillRect(0, y, W, 1);
  c.globalAlpha = 0.06;
  for (let x = 0; x < W; x += 2) c.fillRect(x, 0, 1, H);
  const dots = Math.min(26000, Math.round((W * H) / 10));
  for (let i = 0; i < dots; i++) { c.globalAlpha = 0.05 + rnd() * 0.07; c.fillStyle = rnd() < 0.5 ? "#000" : "#fff"; c.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1); }
  for (let i = 0; i < 5; i++) {
    const gx = rnd() * W, gy = rnd() * H, gr = m * (0.25 + rnd() * 0.35);
    const g = c.createRadialGradient(gx, gy, 0, gx, gy, gr); const lighter = rnd() < 0.5;
    g.addColorStop(0, lighter ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.12)"); g.addColorStop(1, "rgba(0,0,0,0)");
    c.globalAlpha = 1; c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  c.globalAlpha = 1;
  // kenar kararması (yüzey kıvrımı hissi)
  const vg = c.createLinearGradient(0, 0, 0, H); vg.addColorStop(0, "rgba(0,0,0,0.12)"); vg.addColorStop(0.08, "rgba(0,0,0,0)"); vg.addColorStop(0.92, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.12)");
  c.fillStyle = vg; c.fillRect(0, 0, W, H);
  // kabartma haritası: dokuma ızgarası + desen sınırları
  b.fillStyle = "#808080"; b.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 2) for (let x = (y / 2) % 2 ? 0 : 2; x < W; x += 4) { b.fillStyle = "#a0a0a0"; b.fillRect(x, y, 2, 2); }
  b.globalAlpha = 0.5; b.drawImage(cv, 0, 0); b.globalAlpha = 1;
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bv); bump.anisotropy = 4;
  const res = { map, bump };
  rugTexCache.set(key, res);
  return res;
}
const rugMatCache = new Map<string, THREE.MeshStandardMaterial>();
function rugMat(color: string, w: number, d: number, clip: THREE.Plane[]): THREE.MeshStandardMaterial | null {
  const t = rugTextures(color, w, d); if (!t) return null;
  const key = `${color}|${w.toFixed(1)}|${d.toFixed(1)}${clip.length ? ":c" : ""}`;
  let mt = rugMatCache.get(key);
  if (!mt) { mt = new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 1.1, roughness: 1, metalness: 0, clippingPlanes: clip }); rugMatCache.set(key, mt); }
  else mt.clippingPlanes = clip;
  return mt;
}

const photoCache = new Map<string, Promise<THREE.Texture | null>>();
function photoTex(url: string): Promise<THREE.Texture | null> {
  let p = photoCache.get(url);
  if (!p) {
    p = new Promise((res) => {
      new THREE.TextureLoader().load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, () => res(null));
    });
    photoCache.set(url, p);
  }
  return p;
}
function buildItem(it: Item, base: number, m: Mats, g: THREE.Group) {
  const ig = new THREE.Group();
  const { w, d, h } = it;
  const main = colorMat(it.color, m.clip);
  const shade = (c: string, k: number) => colorMat("#" + new THREE.Color(c).multiplyScalar(k).getHexString(), m.clip);
  const wood = colorMat("#8a6a4a", m.clip);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    ig.add(mesh);
    return mesh;
  };
  // yerel kutu: x [-w/2,w/2], plan-y (z) [-d/2,d/2], arka taraf = -d/2; r: kenar yuvarlatma
  const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, mat: THREE.Material = main, r = 0.012) => {
    const sx = Math.max(0.004, x1 - x0);
    const sy = Math.max(0.004, y1 - y0);
    const sz = Math.max(0.004, z1 - z0);
    const rr = Math.min(r, sx / 2 - 0.001, sy / 2 - 0.001, sz / 2 - 0.001);
    const b = rr > 0.003 ? new RoundedBoxGeometry(sx, sy, sz, 2, rr) : new THREE.BoxGeometry(sx, sy, sz);
    b.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return add(b, mat);
  };
  const cyl = (rx: number, y0: number, y1: number, mat: THREE.Material, x = 0, z = 0, rz = rx, seg = 28, rTop = rx) => {
    const c = new THREE.CylinderGeometry(rTop, rx, Math.max(0.002, y1 - y0), seg);
    c.scale(1, 1, rz / rx);
    c.translate(x, (y0 + y1) / 2, z);
    return add(c, mat);
  };
  const legs = (x: number, z: number, y1: number, r: number, mat: THREE.Material) => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(r, 0, y1, mat, sx * x, sz * z, r, 10);
  };
  const handle = (x: number, y: number, z: number, vertical: boolean, len = 0.12) => {
    if (vertical) box(x - 0.008, x + 0.008, z, z + 0.025, y - len / 2, y + len / 2, m.metal, 0.006);
    else box(x - len / 2, x + len / 2, z, z + 0.025, y - 0.008, y + 0.008, m.metal, 0.006);
  };
  /** önden kapaklı dolap gövdesi */
  const cabinet = (y0: number, y1: number, doors: number, body: THREE.Material, front: THREE.Material, drawers = false) => {
    box(-W2, W2, -D2, D2 - 0.02, y0, y1, body, 0.01);
    const gap = 0.006;
    const dw = (w - gap * (doors + 1)) / doors;
    for (let i = 0; i < doors; i++) {
      const x0 = -W2 + gap + i * (dw + gap);
      box(x0, x0 + dw, D2 - 0.02, D2, y0 + gap, y1 - gap, front, 0.006);
      if (drawers) handle(x0 + dw / 2, y1 - 0.06, D2, false, Math.min(0.16, dw * 0.5));
      else handle(i % 2 === 0 && doors > 1 ? x0 + dw - 0.05 : x0 + 0.05, y1 - Math.min(0.12, (y1 - y0) * 0.25), D2, true, Math.min(0.14, (y1 - y0) * 0.3));
    }
  };
  const W2 = w / 2;
  const D2 = d / 2;
  const isTable = /masa|sehpa|ada/i.test(it.name) || it.key.startsWith("table") || it.key === "desk" || it.key === "kdesk" || it.key.startsWith("coffee");
  const fabric = (c: string) => colorMat(c, m.clip);
  switch (it.shape) {
    case "round": {
      if (it.key === "ochair") {
        cyl(W2 * 0.85, 0.42, 0.5, main, 0, 0, D2 * 0.85);
        box(-W2 * 0.7, W2 * 0.7, -D2 * 0.85, -D2 * 0.68, 0.52, h, main, 0.04);
        cyl(0.03, 0.08, 0.42, m.metal);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          box(Math.cos(a) * W2 * 0.4 - 0.02, Math.cos(a) * W2 * 0.4 + 0.02, Math.sin(a) * W2 * 0.4 - 0.02, Math.sin(a) * W2 * 0.4 + 0.02, 0.02, 0.07, m.dark, 0.01);
        }
        cyl(W2 * 0.75, 0.05, 0.09, m.dark, 0, 0, D2 * 0.75, 5);
      } else if (it.key === "plant") {
        cyl(W2 * 0.75, 0, h * 0.32, colorMat("#b5653f", m.clip), 0, 0, D2 * 0.75, 20, W2 * 0.95);
        cyl(W2 * 0.85, h * 0.3, h * 0.33, colorMat("#3b2a1d", m.clip), 0, 0, D2 * 0.85, 20);
        const leaf = colorMat(it.color, m.clip);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const s = new THREE.SphereGeometry(1, 14, 10);
          s.scale(W2 * 0.6, h * 0.22, D2 * 0.6);
          s.translate(Math.cos(a) * W2 * 0.45, h * (0.5 + (i % 3) * 0.12), Math.sin(a) * D2 * 0.45);
          add(s, leaf);
        }
        const s = new THREE.SphereGeometry(1, 14, 10);
        s.scale(W2 * 0.7, h * 0.25, D2 * 0.7);
        s.translate(0, h * 0.78, 0);
        add(s, leaf);
      } else if (it.key === "stool") {
        cyl(W2, h - 0.05, h, main, 0, 0, D2);
        cyl(0.025, 0.04, h - 0.05, m.metal);
        cyl(W2 * 0.8, 0, 0.03, m.metal, 0, 0, D2 * 0.8);
        cyl(W2 * 0.75, 0.25, 0.27, m.metal, 0, 0, D2 * 0.75, 20);
      } else if (it.key === "pouf" || it.key === "bin") {
        cyl(W2, 0, h, main, 0, 0, D2, 28, W2 * 0.96);
        cyl(W2 * 0.96, h - 0.01, h + 0.01, shade(it.color, 0.9), 0, 0, D2 * 0.96);
      } else if (isTable || it.key === "tableR") {
        cyl(W2, h - 0.035, h, main, 0, 0, D2, 40);
        cyl(0.05, 0.03, h - 0.035, main);
        cyl(Math.min(W2, 0.28), 0, 0.03, main, 0, 0, Math.min(D2, 0.28));
      } else cyl(W2, 0, h, main, 0, 0, D2);
      break;
    }
    case "rug": {
      // dokuma desenli halı: ince kalın gövde + işlemeli doku (tuval), uçlarda püskül
      const rh = Math.max(0.012, h);
      const cream = colorMat("#efe4cd", m.clip);
      const tm = rugMat(it.color, w, d, m.clip);
      box(-W2 + 0.002, W2 - 0.002, -D2 + 0.002, D2 - 0.002, 0, rh, shade(it.color, 0.5), 0.004);
      if (tm) {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.004, d - 0.004), tm);
        pl.rotation.x = -Math.PI / 2; pl.position.y = rh + 0.0008; pl.receiveShadow = true; ig.add(pl);
      } else {
        box(-W2 + 0.07, W2 - 0.07, -D2 + 0.07, D2 - 0.07, 0.001, rh + 0.0015, cream, 0.004);
        box(-W2 + 0.1, W2 - 0.1, -D2 + 0.1, D2 - 0.1, 0.002, rh + 0.003, main, 0.004);
      }
      // püskül: kısa kenarlarda, hafif düzensiz boy
      const nF = Math.max(6, Math.round(Math.min(w, d) / 0.045));
      const long = w >= d;
      for (let i = 0; i < nF; i++) {
        const t = -0.5 + (i + 0.5) / nF;
        const L = 0.05 + ((i * 7919) % 13) * 0.003;
        if (long) { const z = t * d; box(-W2 - L, -W2 + 0.003, z - 0.007, z + 0.007, 0, 0.005, cream, 0.001); box(W2 - 0.003, W2 + L, z - 0.007, z + 0.007, 0, 0.005, cream, 0.001); }
        else { const x = t * w; box(x - 0.007, x + 0.007, -D2 - L, -D2 + 0.003, 0, 0.005, cream, 0.001); box(x - 0.007, x + 0.007, D2 - 0.003, D2 + L, 0, 0.005, cream, 0.001); }
      }
      break;
    }
    case "bed": {
      const bunk = h > 1.2;
      const levels = bunk ? [0.25, 1.25] : [0];
      const frame = colorMat("#8b6b4c", m.clip);
      for (const y of levels) {
        box(-W2, W2, -D2, D2, y + 0.1, y + 0.3, frame, 0.02);
        box(-W2 + 0.03, W2 - 0.03, -D2 + 0.04, D2 - 0.03, y + 0.3, y + 0.5, m.white, 0.05);
        // yorgan: yanlardan sarkar
        box(-W2 - 0.005, W2 + 0.005, -D2 + d * 0.3, D2 + 0.005, y + 0.34, y + 0.535, main, 0.06);
        box(-W2 + 0.02, W2 - 0.02, -D2 + d * 0.3, -D2 + d * 0.38, y + 0.5, y + 0.56, shade(it.color, 1.12), 0.04);
        const n = w > 1.2 ? 2 : 1;
        const pw = (w - 0.12 * (n + 1)) / n;
        for (let i = 0; i < n; i++) box(-W2 + 0.12 + i * (pw + 0.12), -W2 + 0.12 + i * (pw + 0.12) + pw, -D2 + 0.08, -D2 + 0.48, y + 0.5, y + 0.64, m.white, 0.06);
      }
      if (!bunk) legs(W2 - 0.06, D2 - 0.06, 0.1, 0.025, frame);
      box(-W2 - 0.02, W2 + 0.02, -D2 - 0.07, -D2, 0, bunk ? h : 1.05, frame, 0.03);
      if (!bunk) box(-W2 + 0.05, W2 - 0.05, -D2 - 0.0, -D2 + 0.04, 0.55, 0.98, shade(it.color, 0.9), 0.03);
      else for (const sx of [-1, 1]) box(sx * W2 - 0.03, sx * W2 + 0.03, D2 - 0.06, D2, 0, h, frame);
      break;
    }
    case "sofa": {
      const arm = Math.min(0.2, w * 0.16);
      const seatH = 0.44;
      const back = d * 0.26;
      const fab = main;
      legs(W2 - 0.08, D2 - 0.08, 0.08, 0.02, colorMat("#3b2f25", m.clip));
      box(-W2, W2, -D2, D2, 0.08, 0.3, fab, 0.03);
      box(-W2, -W2 + arm, -D2, D2, 0.08, Math.min(h, 0.64), fab, 0.07);
      box(W2 - arm, W2, -D2, D2, 0.08, Math.min(h, 0.64), fab, 0.07);
      box(-W2 + arm - 0.02, W2 - arm + 0.02, -D2, -D2 + back * 0.6, 0.08, h - 0.02, fab, 0.06);
      const inner = w - 2 * arm;
      const n = Math.max(1, Math.round(inner / 0.7));
      const cw = inner / n;
      const cush = shade(it.color, 1.08);
      for (let i = 0; i < n; i++) {
        const x0 = -W2 + arm + i * cw + 0.008;
        box(x0, x0 + cw - 0.016, -D2 + back * 0.55, D2 - 0.03, 0.3, seatH, cush, 0.06);
        box(x0, x0 + cw - 0.016, -D2 + back * 0.5, -D2 + back + 0.08, seatH - 0.02, h - 0.06, cush, 0.08);
      }
      if (it.key === "sofaL") box(W2 - arm - 0.8, W2 - arm, -D2 + back, D2 - 0.03, 0.3, seatH + 0.01, cush, 0.06);
      break;
    }
    case "chair": {
      const legM = colorMat("#" + new THREE.Color(it.color).multiplyScalar(0.8).getHexString(), m.clip);
      legs(W2 - 0.04, D2 - 0.04, 0.43, 0.018, legM);
      box(-W2, W2, -D2, D2, 0.43, 0.475, main, 0.02);
      for (const sx of [-1, 1]) box(sx * (W2 - 0.04) - 0.018, sx * (W2 - 0.04) + 0.018, -D2 + 0.02, -D2 + 0.055, 0.47, h, legM, 0.01);
      box(-W2 + 0.03, W2 - 0.03, -D2 + 0.02, -D2 + 0.05, h - 0.2, h - 0.03, main, 0.015);
      box(-W2 + 0.06, W2 - 0.06, -D2 + 0.025, -D2 + 0.045, 0.55, h - 0.24, main, 0.01);
      break;
    }
    case "cooker": {
      box(-W2, W2, -D2, D2, 0, h - 0.03, m.white, 0.01);
      box(-W2, W2, -D2, D2, h - 0.03, h, colorMat("#1d1d1f", m.clip), 0.008);
      for (const [bx, bz, r] of [[-0.14, -0.12, 0.07], [0.14, -0.12, 0.055], [-0.14, 0.13, 0.055], [0.14, 0.13, 0.07]]) {
        cyl(r, h, h + 0.012, m.metal, bx * (w / 0.6), bz * (d / 0.6), r, 20);
        cyl(r * 0.55, h + 0.012, h + 0.02, m.dark, bx * (w / 0.6), bz * (d / 0.6), r * 0.55, 16);
      }
      box(-W2 + 0.05, W2 - 0.05, D2, D2 + 0.012, 0.12, h - 0.2, colorMat("#202124", m.clip), 0.008);
      box(-W2 + 0.07, W2 - 0.07, D2 + 0.012, D2 + 0.02, h - 0.24, h - 0.22, m.metal, 0.005);
      for (let i = 0; i < 4; i++) cyl(0.018, 0, 0.025, m.dark, -W2 + 0.12 + i * ((w - 0.24) / 3), D2 + 0.012, 0.018, 12).rotation.set(Math.PI / 2, 0, 0);
      break;
    }
    case "sink": {
      const tall = h > 0.6;
      if (tall) cabinet(0.1, h - 0.04, w > 0.9 ? 2 : 1, main, shade(it.color, 0.96));
      if (tall) box(-W2 + 0.02, W2 - 0.02, -D2, D2 - 0.06, 0, 0.1, shade(it.color, 0.7), 0.004);
      const top = it.key === "sinkK" ? colorMat("#5f5c58", m.clip) : m.white;
      box(-W2, W2, -D2, D2 + 0.015, h - 0.04, h, top, 0.012);
      const n = w > 1.0 && it.key === "sinkK" ? 2 : 1;
      const bw = Math.min(0.48, (w - 0.15 * (n + 1)) / n);
      for (let i = 0; i < n; i++) {
        const cx = n === 2 ? (i ? 1 : -1) * (bw / 2 + 0.06) + (it.key === "sinkK" ? -W2 * 0.15 : 0) : 0;
        box(cx - bw / 2, cx + bw / 2, -D2 + 0.12, D2 - 0.08, h - 0.005, h + 0.002, m.metal, 0.03);
      }
      const fx = 0;
      cyl(0.02, h, h + 0.22, m.metal, fx, -D2 + 0.07, 0.02, 12);
      box(fx - 0.015, fx + 0.015, -D2 + 0.06, -D2 + 0.24, h + 0.2, h + 0.23, m.metal, 0.01);
      if (it.key === "vanity" || it.key === "basin") box(-W2 + 0.05, W2 - 0.05, -D2 - 0.01, -D2 + 0.0, h + 0.3, h + 0.95, colorMat("#d9e6ec", m.clip), 0.01).material = new THREE.MeshStandardMaterial({ color: "#dfe8ee", metalness: 1, roughness: 0.05, clippingPlanes: m.clip });
      break;
    }
    case "toilet": {
      box(-W2, W2, -D2, -D2 + d * 0.26, 0.4, h, m.white, 0.04);
      const c = new THREE.CylinderGeometry(W2 * 0.95, W2 * 0.7, 0.4, 24);
      c.scale(1, 1, (d * 0.68) / w);
      c.translate(0, 0.2, -D2 + d * 0.26 + d * 0.32);
      add(c, m.white);
      const lid = new THREE.CylinderGeometry(W2 * 0.98, W2 * 0.98, 0.04, 24);
      lid.scale(1, 1, (d * 0.7) / w);
      lid.translate(0, 0.42, -D2 + d * 0.26 + d * 0.32);
      add(lid, m.white);
      box(-0.04, 0.04, -D2 + 0.06, -D2 + 0.12, h, h + 0.015, m.metal, 0.006);
      break;
    }
    case "tub": {
      box(-W2, W2, -D2, D2, 0, h, m.white, 0.05);
      box(-W2 + 0.07, W2 - 0.07, -D2 + 0.07, D2 - 0.07, h - 0.012, h + 0.001, colorMat("#cfe6ee", m.clip), 0.04);
      cyl(0.02, h, h + 0.18, m.metal, 0, -D2 + 0.04, 0.02, 12);
      box(-0.015, 0.015, -D2 + 0.03, -D2 + 0.16, h + 0.16, h + 0.19, m.metal, 0.008);
      break;
    }
    case "shower": {
      box(-W2, W2, -D2, D2, 0, Math.max(0.05, h), m.white, 0.02);
      cyl(0.04, h, h + 0.004, m.metal, 0, 0, 0.04, 16);
      box(-W2, W2, D2 - 0.01, D2, h, 2.0, m.glass, 0);
      box(W2 - 0.01, W2, -D2, D2, h, 2.0, m.glass, 0);
      box(-W2, W2, D2 - 0.02, D2, 1.98, 2.0, m.metal, 0);
      box(W2 - 0.02, W2, -D2, D2, 1.98, 2.0, m.metal, 0);
      cyl(0.012, 0.8, 2.0, m.metal, 0, -D2 + 0.03, 0.012, 10);
      cyl(0.09, 1.98, 2.0, m.metal, 0, -D2 + 0.12, 0.09, 20);
      break;
    }
    case "stove": {
      const body = colorMat("#2f2c29", m.clip);
      const fire = w >= 0.8;
      if (fire) {
        box(-W2, W2, -D2, D2, 0, h, colorMat("#d7cfc2", m.clip), 0.02);
        box(-W2 - 0.04, W2 + 0.04, -D2, D2 + 0.06, h - 0.08, h, colorMat("#efe9df", m.clip), 0.015);
        box(-W2 + 0.2, W2 - 0.2, D2 - 0.02, D2 + 0.004, 0.15, h - 0.3, colorMat("#1c1a18", m.clip), 0.01);
        box(-W2 + 0.28, W2 - 0.28, D2 - 0.03, D2 - 0.01, 0.17, 0.45, new THREE.MeshStandardMaterial({ color: "#ff8a2a", emissive: "#ff6a1a", emissiveIntensity: 1.4, clippingPlanes: m.clip }), 0.01);
      } else {
        box(-W2, W2, -D2, D2, 0.12, h, body, 0.03);
        legs(W2 - 0.05, D2 - 0.05, 0.12, 0.02, body);
        box(-W2 + 0.08, W2 - 0.08, D2, D2 + 0.012, h * 0.3, h * 0.72, colorMat("#1a1817", m.clip), 0.01);
        box(-W2 + 0.11, W2 - 0.11, D2 + 0.012, D2 + 0.014, h * 0.34, h * 0.68, new THREE.MeshStandardMaterial({ color: "#ff9a3a", emissive: "#ff6a1a", emissiveIntensity: 1.2, clippingPlanes: m.clip }), 0);
        box(-W2 - 0.01, W2 + 0.01, -D2 - 0.01, D2 + 0.01, h - 0.03, h, colorMat("#45413d", m.clip), 0.01);
        cyl(0.065, h, h + 1.3, body, 0, -D2 + 0.12, 0.065, 16);
      }
      break;
    }
    case "wardrobe": {
      const n = w > 1.4 ? 3 : 2;
      box(-W2 + 0.02, W2 - 0.02, -D2, D2 - 0.03, 0, 0.08, shade(it.color, 0.7), 0.005);
      cabinet(0.08, h, n, main, shade(it.color, 1.05));
      box(-W2 - 0.01, W2 + 0.01, -D2, D2 + 0.01, h - 0.03, h, main, 0.008);
      break;
    }
    default: {
      const k = it.key;
      if (isTable) {
        const top = Math.min(0.04, h * 0.1);
        box(-W2, W2, -D2, D2, h - top, h, main, 0.012);
        const lx = W2 - 0.06;
        const lz = D2 - 0.06;
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(sx * lx - 0.025, sx * lx + 0.025, sz * lz - 0.025, sz * lz + 0.025, 0, h - top, shade(it.color, 0.9), 0.008);
        if (h > 0.6) {
          box(-lx, lx, -lz - 0.01, -lz + 0.01, h - top - 0.08, h - top, shade(it.color, 0.9), 0.004);
          box(-lx, lx, lz - 0.01, lz + 0.01, h - top - 0.08, h - top, shade(it.color, 0.9), 0.004);
        }
      } else if (k === "shelf") {
        const side = 0.025;
        box(-W2, -W2 + side, -D2, D2, 0, h, main, 0.006);
        box(W2 - side, W2, -D2, D2, 0, h, main, 0.006);
        box(-W2, W2, -D2, -D2 + 0.012, 0, h, shade(it.color, 0.8), 0.003);
        const nS = Math.max(3, Math.round(h / 0.38));
        const cols = ["#8a3b2e", "#2f4b6e", "#c9a64a", "#3f6b4a", "#e2ddd2", "#6d4a7a", "#b5653f"];
        for (let i = 0; i <= nS; i++) {
          const y = (i * (h - 0.02)) / nS;
          box(-W2 + side, W2 - side, -D2, D2, y, y + 0.022, main, 0.004);
          if (i < nS) {
            let x = -W2 + side + 0.02;
            let c = i * 3;
            while (x < W2 - side - 0.06) {
              const bw = 0.025 + ((c * 37) % 7) * 0.006;
              const bh = (h / nS) * (0.55 + ((c * 13) % 5) * 0.07);
              box(x, x + bw, -D2 + 0.03, D2 - 0.03, y + 0.022, y + 0.022 + bh, colorMat(cols[c % cols.length], m.clip), 0.003);
              x += bw + 0.004;
              c++;
            }
          }
        }
      } else if (k === "fridge") {
        box(-W2, W2, -D2, D2 - 0.03, 0, h, main, 0.03);
        box(-W2 + 0.005, W2 - 0.005, D2 - 0.03, D2, h * 0.62 + 0.004, h - 0.005, main, 0.02);
        box(-W2 + 0.005, W2 - 0.005, D2 - 0.03, D2, 0.005, h * 0.62 - 0.004, main, 0.02);
        box(W2 - 0.08, W2 - 0.06, D2, D2 + 0.03, h * 0.66, h * 0.86, m.metal, 0.008);
        box(W2 - 0.08, W2 - 0.06, D2, D2 + 0.03, h * 0.38, h * 0.58, m.metal, 0.008);
      } else if (k === "tv") {
        cabinet(0.06, h, Math.max(2, Math.round(w / 0.6)), main, shade(it.color, 1.08), true);
        legs(W2 - 0.05, D2 - 0.05, 0.06, 0.015, m.dark);
        const tw = Math.min(1.4, w * 0.75);
        box(-tw / 2, tw / 2, -0.03, 0.0, h + 0.12, h + 0.12 + tw * 0.56, colorMat("#141518", m.clip), 0.01);
        box(-tw / 2 + 0.015, tw / 2 - 0.015, 0.0, 0.003, h + 0.135, h + 0.105 + tw * 0.56, new THREE.MeshStandardMaterial({ color: "#1c2733", roughness: 0.1, metalness: 0.4, clippingPlanes: m.clip }), 0);
        box(-0.12, 0.12, -0.08, 0.06, h, h + 0.015, m.dark, 0.006);
        box(-0.02, 0.02, -0.03, 0.0, h + 0.015, h + 0.12, m.dark, 0.005);
      } else if (k === "mirror" || k === "wmirror") {
        box(-W2, W2, -D2, D2, 0, h, colorMat("#c9b08a", m.clip), 0.01);
        box(-W2 + 0.03, W2 - 0.03, D2, D2 + 0.004, 0.03, h - 0.03, new THREE.MeshStandardMaterial({ color: "#e7eef2", metalness: 1, roughness: 0.04, clippingPlanes: m.clip }), 0);
      } else if (k === "rad" || k === "heater") {
        if (k === "rad") {
          const n = Math.max(4, Math.round(w / 0.06));
          for (let i = 0; i < n; i++) {
            const x = -W2 + (i + 0.5) * (w / n);
            box(x - w / n / 2 + 0.004, x + w / n / 2 - 0.004, -D2, D2, 0.12, h, m.white, 0.015);
          }
        } else {
          cyl(W2, 0, h, m.white, 0, 0, D2, 24);
          cyl(0.015, -0.15, 0, m.metal, -0.06, 0, 0.015, 8);
          cyl(0.015, -0.15, 0, m.metal, 0.06, 0, 0.015, 8);
        }
      } else if (k === "hood") {
        box(-W2, W2, -D2, D2, 0, h, m.metal, 0.01);
        box(-0.13, 0.13, -D2, -D2 + 0.22, h, h + 0.6, m.metal, 0.01);
      } else if (k === "piano") {
        box(-W2, W2, -D2, -D2 + d * 0.55, 0, h, colorMat("#17130f", m.clip), 0.01);
        box(-W2, W2, -D2, D2 - 0.06, 0.66, 0.72, colorMat("#17130f", m.clip), 0.01);
        box(-W2 + 0.06, W2 - 0.06, -D2 + d * 0.55, D2 - 0.1, 0.72, 0.745, m.white, 0.004);
        legs(W2 - 0.05, D2 - 0.1, 0.66, 0.025, colorMat("#17130f", m.clip));
      } else if (k === "bench") {
        box(-W2, W2, -D2, D2, h - 0.05, h, main, 0.015);
        for (const sx of [-1, 1]) box(sx * (W2 - 0.08) - 0.025, sx * (W2 - 0.08) + 0.025, -D2 + 0.03, D2 - 0.03, 0, h - 0.05, shade(it.color, 0.85), 0.006);
      } else if (k === "coat") {
        cyl(0.02, 0, h, wood, 0, 0, 0.02, 10);
        cyl(0.18, 0, 0.03, wood, 0, 0, 0.18, 16);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          add(pipe(new THREE.Vector3(0, h - 0.15, 0), new THREE.Vector3(Math.cos(a) * 0.14, h - 0.05, Math.sin(a) * 0.14), 0.012, 8), wood);
        }
      } else if (h >= 0.35 && h <= 2.4 && d >= 0.25) {
        // genel dolap / tezgâh / komodin
        const counter = k.startsWith("counter") || k === "island";
        const drawers = k === "night" || k === "dresser" || k === "buffet" || k === "shoe" || k === "kdesk";
        const plinth = h > 0.6 ? 0.08 : 0.04;
        box(-W2 + 0.02, W2 - 0.02, -D2, D2 - 0.06, 0, plinth, shade(it.color, 0.6), 0.004);
        const topT = counter ? 0.035 : 0;
        const ndoor = Math.max(1, Math.round(w / (drawers ? 0.5 : 0.45)));
        if (drawers && h < 1.3) {
          const rows = Math.max(2, Math.round((h - plinth) / 0.22));
          box(-W2, W2, -D2, D2 - 0.02, plinth, h, main, 0.008);
          const rh = (h - plinth - 0.006) / rows;
          for (let r = 0; r < rows; r++) {
            const y0 = plinth + 0.006 + r * rh;
            box(-W2 + 0.006, W2 - 0.006, D2 - 0.02, D2, y0, y0 + rh - 0.006, shade(it.color, 1.05), 0.005);
            handle(0, y0 + rh / 2, D2, false, Math.min(0.2, w * 0.35));
          }
        } else cabinet(plinth, h - topT, ndoor, main, shade(it.color, 1.04));
        if (counter) box(-W2 - 0.005, W2 + 0.005, -D2, D2 + 0.025, h - topT, h, colorMat("#6f6a63", m.clip), 0.008);
      } else box(-W2, W2, -D2, D2, 0, h, main, 0.012);
    }
  }
  // gerçek ürün fotoğrafı: önden kaplama (yüklenene kadar görünmez; yüklenemezse eşya düz renkli kalır)
  const photo = productPhotoUrl(it.key);
  if (photo && typeof document !== "undefined") {
    const front = it.key === "fridge" ? D2 + 0.031 : it.key === "cooker" ? D2 + 0.022 : D2 + 0.004;
    const mat = new THREE.MeshStandardMaterial({ transparent: true, alphaTest: 0.08, roughness: 0.55, metalness: 0.05, clippingPlanes: m.clip, visible: false });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    pl.position.set(0, h / 2, front);
    ig.add(pl);
    photoTex(photo).then((t) => { if (!t) return; mat.map = t; mat.visible = true; mat.needsUpdate = true; }).catch(() => undefined);
  }
  ig.userData = { pick: "item", id: it.id };
  ig.rotation.y = (-it.rot * Math.PI) / 180;
  ig.position.set(it.x, base + (it.elev || 0), it.y);
  g.add(ig);
}

/* ---------------- çatı ---------------- */
function buildRoof(f: FullData, base: number, m: Mats, g: THREE.Group) {
  for (const ri of roofParts(f)) {
    if (!ri.rot) { buildRoofOne(f, ri, base, m, g); continue; }
    // döndürülmüş ev: çatı duvarlara hizalı çerçevede kurulur, sonra dönüş merkezi etrafında evin açısına çevrilir
    const outer = new THREE.Group();
    outer.position.set(ri.px!, 0, ri.py!);
    outer.rotation.y = -ri.rot;
    const inner = new THREE.Group();
    inner.position.set(-ri.px!, 0, -ri.py!);
    outer.add(inner);
    buildRoofOne(f, ri, base, m, inner);
    g.add(outer);
  }
}

function buildRoofOne(f: FullData, ri: RoofInfo, base: number, m: Mats, g: THREE.Group) {
  const rf = f.roof;
  const o = rf.overhang;
  const tan = Math.tan((rf.pitch * Math.PI) / 180);
  const alongX = ri.ridgeAlongX;
  // s: mahya yönü, t: dik yön
  const s0 = alongX ? ri.x0 : ri.y0;
  const s1 = alongX ? ri.x1 : ri.y1;
  const t0 = alongX ? ri.y0 : ri.x0;
  const t1 = alongX ? ri.y1 : ri.x1;
  const P = (s: number, t: number, hh: number) => (alongX ? V(s, hh, t) : V(t, hh, s));
  const H = ri.ridgeHeight;
  const eave = base - o * tan;
  const top = base + H;
  const tc = (t0 + t1) / 2;
  const pos: THREE.Vector3[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a, b, c);
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const inf: THREE.Vector3[] = [];
  const itri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => inf.push(a, b, c);
  const sw0 = s0 + o;
  const sw1 = s1 - o;
  const tw0 = t0 + o;
  const tw1 = t1 - o;

  if (rf.kind === "flat") {
    const b = new THREE.BoxGeometry(ri.x1 - ri.x0, 0.25, ri.y1 - ri.y0);
    b.translate((ri.x0 + ri.x1) / 2, base + 0.125, (ri.y0 + ri.y1) / 2);
    const mesh = new THREE.Mesh(b, colorMat(rf.color, []));
    mesh.userData = { pick: "roof" };
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return;
  }
  if (rf.kind === "gable") {
    quad(P(s0, t0, eave), P(s1, t0, eave), P(s1, tc, top), P(s0, tc, top));
    quad(P(s1, t1, eave), P(s0, t1, eave), P(s0, tc, top), P(s1, tc, top));
    for (const s of [sw0, sw1]) itri(P(s, tw0, base), P(s, tw1, base), P(s, tc, top));
  } else if (rf.kind === "hip") {
    const half = (t1 - t0) / 2;
    let r0 = s0 + half;
    let r1 = s1 - half;
    if (r0 > r1) r0 = r1 = (s0 + s1) / 2;
    quad(P(s0, t0, eave), P(s1, t0, eave), P(r1, tc, top), P(r0, tc, top));
    quad(P(s1, t1, eave), P(s0, t1, eave), P(r0, tc, top), P(r1, tc, top));
    tri(P(s0, t1, eave), P(s0, t0, eave), P(r0, tc, top));
    tri(P(s1, t0, eave), P(s1, t1, eave), P(r1, tc, top));
  } else if (rf.kind === "pyramid") {
    const sc = (s0 + s1) / 2;
    const ap = P(sc, tc, top);
    tri(P(s0, t0, eave), P(s1, t0, eave), ap);
    tri(P(s1, t1, eave), P(s0, t1, eave), ap);
    tri(P(s0, t1, eave), P(s0, t0, eave), ap);
    tri(P(s1, t0, eave), P(s1, t1, eave), ap);
  } else if (rf.kind === "halfhip") {
    // beşik çatı; alın (kaçak) tarafları üstten küçük bir kırma ile kesilir
    const half = (t1 - t0) / 2;
    const kk = Math.min(half * 0.5, (s1 - s0) / 4);
    const fr = 0.55;
    const hg = eave + (top - eave) * fr;
    const R0 = P(s0 + kk, tc, top), R1 = P(s1 - kk, tc, top);
    const ga = (s: number, side: 0 | 1) => P(s, side === 0 ? t0 + fr * half : t1 - fr * half, hg);
    const hexa = (e0: THREE.Vector3, e1: THREE.Vector3, g1: THREE.Vector3, r1: THREE.Vector3, r0: THREE.Vector3, g0: THREE.Vector3) => { tri(e0, e1, g1); tri(e0, g1, r1); tri(e0, r1, r0); tri(e0, r0, g0); };
    hexa(P(s0, t0, eave), P(s1, t0, eave), ga(s1, 0), R1, R0, ga(s0, 0));
    hexa(P(s1, t1, eave), P(s0, t1, eave), ga(s0, 1), R0, R1, ga(s1, 1));
    tri(ga(s0, 0), ga(s0, 1), R0);
    tri(ga(s1, 1), ga(s1, 0), R1);
    for (const [s, sg] of [[sw0, 0], [sw1, 1]] as [number, number][]) {
      const gw0 = P(s, tw0 + fr * (tc - tw0), hg), gw1 = P(s, tw1 - fr * (tw1 - tc), hg);
      itri(P(s, tw0, base), P(s, tw1, base), gw1); itri(P(s, tw0, base), gw1, gw0);
      void sg;
    }
  } else if (rf.kind === "mansard") {
    // iki eğimli 4 yönlü: alt kısım dik (65°), üst kısım yumuşak kırma
    const span = t1 - t0;
    const d = span * 0.18;
    const hb = base + d * Math.tan((65 * Math.PI) / 180);
    const q0 = s0 + d, q1 = s1 - d, u0 = t0 + d, u1 = t1 - d;
    quad(P(s0, t0, eave), P(s1, t0, eave), P(q1, u0, hb), P(q0, u0, hb));
    quad(P(s1, t1, eave), P(s0, t1, eave), P(q0, u1, hb), P(q1, u1, hb));
    quad(P(s0, t1, eave), P(s0, t0, eave), P(q0, u0, hb), P(q0, u1, hb));
    quad(P(s1, t0, eave), P(s1, t1, eave), P(q1, u1, hb), P(q1, u0, hb));
    const uh = (u1 - u0) / 2, utc = (u0 + u1) / 2;
    let r0 = q0 + uh, r1 = q1 - uh;
    if (r0 > r1) r0 = r1 = (q0 + q1) / 2;
    quad(P(q0, u0, hb), P(q1, u0, hb), P(r1, utc, top), P(r0, utc, top));
    quad(P(q1, u1, hb), P(q0, u1, hb), P(r0, utc, top), P(r1, utc, top));
    tri(P(q0, u1, hb), P(q0, u0, hb), P(r0, utc, top));
    tri(P(q1, u0, hb), P(q1, u1, hb), P(r1, utc, top));
  } else {
    const hi = base + tan * (tw1 - tw0 + o);
    quad(P(s0, t0, eave), P(s1, t0, eave), P(s1, t1, hi), P(s0, t1, hi));
    for (const s of [sw0, sw1]) itri(P(s, tw0, base), P(s, tw1, base), P(s, tw1, top));
    itri(P(sw0, tw1, base), P(sw1, tw1, base), P(sw1, tw1, top));
    itri(P(sw0, tw1, base), P(sw1, tw1, top), P(sw0, tw1, top));
  }
  // çatı kalınlığı: her yüzeyin üstüne bir kopya + kenar yüzleri
  const THK = 0.18;
  const thick: THREE.Vector3[] = [];
  const up = (p: THREE.Vector3) => p.clone().setY(p.y + THK);
  for (let i = 0; i < pos.length; i += 3) {
    const [a, b, c] = [pos[i], pos[i + 1], pos[i + 2]];
    thick.push(a, b, c, up(a), up(c), up(b));
  }
  const edgeKey = (p: THREE.Vector3) => `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
  const edges = new Map<string, [THREE.Vector3, THREE.Vector3, number]>();
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const p = pos[i + k];
      const q = pos[i + ((k + 1) % 3)];
      const key = [edgeKey(p), edgeKey(q)].sort().join("|");
      const e = edges.get(key);
      if (e) e[2]++;
      else edges.set(key, [p, q, 1]);
    }
  }
  edges.forEach(([p, q, n]) => {
    if (n > 1) return; // iç kenar
    thick.push(p, q, up(q), p, up(q), up(p));
  });
  pos.length = 0;
  pos.push(...thick);
  const mk = (pts: THREE.Vector3[], mat: THREE.Material) => {
    if (!pts.length) return;
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  const rt = TEX_SIZE[rf.tex] ? rf.tex : "";
  const slopeK = 1 / Math.max(0.35, Math.cos((rf.pitch * Math.PI) / 180));
  const mkRoof = (pts: THREE.Vector3[]) => {
    if (!pts.length) return;
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    geo.computeVertexNormals();
    const uv: number[] = [];
    const nrm = geo.attributes.normal;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const horiz = Math.abs(nrm.getY(i)) < 0.25; // dikey kenar yüzleri
      const u = (alongX ? p.x : p.z) / 1;
      const v = horiz ? p.y : ((alongX ? p.z : p.x) * slopeK);
      uv.push(u, v);
    }
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    const mat = new THREE.MeshStandardMaterial({ color: rf.color, roughness: ROUGH[rt] ?? 0.8, metalness: rt === "metal" ? 0.45 : 0, side: THREE.DoubleSide, flatShading: true, map: rt ? getTex(rt) : null, normalMap: rt ? getNormal(rt) : null });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData = { pick: "roof" };
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  mkRoof(pos);
  mk(inf, m.infill);

  /* oluk, yağmur borusu, mahya, baca */
  const ex: THREE.BufferGeometry[] = [];
  const gut = (a: THREE.Vector3, b: THREE.Vector3) => {
    ex.push(pipe(a, b, 0.075, 12));
  };
  const eaveY = eave - 0.06;
  const ins = 0.02;
  const pipes: [number, number, number][] = []; // s, t, dış yön (t ekseninde ±1)
  if (rf.kind === "gable" || rf.kind === "halfhip" || rf.kind === "shed") {
    const edges = rf.kind !== "shed" ? [t0, t1] : [t0];
    for (const te of edges) {
      gut(P(s0, te + (te === t0 ? ins : -ins), eaveY), P(s1, te + (te === t0 ? ins : -ins), eaveY));
      pipes.push([sw0 + 0.18, te, te === t0 ? -1 : 1], [sw1 - 0.18, te, te === t0 ? -1 : 1]);
    }
  } else if (rf.kind === "hip" || rf.kind === "pyramid" || rf.kind === "mansard") {
    gut(P(s0, t0 + ins, eaveY), P(s1, t0 + ins, eaveY));
    gut(P(s0, t1 - ins, eaveY), P(s1, t1 - ins, eaveY));
    gut(P(s0 + ins, t0, eaveY), P(s0 + ins, t1, eaveY));
    gut(P(s1 - ins, t0, eaveY), P(s1 - ins, t1, eaveY));
    pipes.push([sw0 + 0.18, t0, -1], [sw1 - 0.18, t1, 1]);
  }
  for (const [ps, te, dir] of pipes) {
    const tw = dir < 0 ? tw0 - 0.07 : tw1 + 0.07;
    const a = P(ps, te + (dir < 0 ? ins : -ins), eaveY);
    const kink = P(ps, tw, eaveY - 0.35);
    const foot = P(ps, tw, 0.05);
    ex.push(pipe(a, kink, 0.045), pipe(kink, foot, 0.045));
    ex.push(pipe(foot, P(ps, tw + (dir < 0 ? -0.25 : 0.25), 0.02), 0.045));
  }
  if (rf.kind === "gable" || rf.kind === "halfhip") { const kr = rf.kind === "halfhip" ? Math.min(((t1 - t0) / 2) * 0.5, (s1 - s0) / 4) : 0; ex.push(pipe(P(s0 + kr - 0.02, tc, top + THK - 0.01), P(s1 - kr + 0.02, tc, top + THK - 0.01), 0.11, 12)); }
  if (ex.length) {
    const mg = mergeGeometries(ex.map(ni));
    ex.forEach((q) => q.dispose());
    if (mg) {
      const mesh = new THREE.Mesh(mg, m.gutter);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
  }
  // baca: sobası / şöminesi olan yerde çatıdan çıkar
  const roofY = (s: number, t: number) => {
    if (rf.kind === "gable" || rf.kind === "halfhip") return top - Math.abs(t - tc) * tan;
    if (rf.kind === "hip" || rf.kind === "pyramid" || rf.kind === "mansard") return Math.min(top - Math.abs(t - tc) * tan, base + Math.min(s - sw0, sw1 - s) * tan);
    return base + tan * (t - tw0 + o);
  };
  const seen: THREE.Vector2[] = [];
  for (const fl of f.floors)
    for (const it of fl.items) {
      if (it.shape !== "stove") continue;
      const q = ri.rot ? { x: ri.px! + Math.cos(-ri.rot) * (it.x - ri.px!) - Math.sin(-ri.rot) * (it.y - ri.py!), y: ri.py! + Math.sin(-ri.rot) * (it.x - ri.px!) + Math.cos(-ri.rot) * (it.y - ri.py!) } : { x: it.x, y: it.y };
      const sP = alongX ? q.x : q.y;
      const tP = alongX ? q.y : q.x;
      if (sP < sw0 || sP > sw1 || tP < tw0 || tP > tw1) continue;
      if (seen.some((v) => Math.hypot(v.x - q.x, v.y - q.y) < 1.5)) continue;
      seen.push(new THREE.Vector2(q.x, q.y));
      const cs = 0.6;
      const ry = Math.max(roofY(sP - cs / 2, tP - cs / 2), roofY(sP + cs / 2, tP + cs / 2), roofY(sP - cs / 2, tP + cs / 2), roofY(sP + cs / 2, tP - cs / 2)) + THK;
      const hTop = ry + 0.7;
      const cb = new THREE.BoxGeometry(cs, hTop - base, cs);
      const P2 = cb.attributes.position;
      const N2 = cb.attributes.normal;
      const uv2 = cb.attributes.uv;
      cb.translate(q.x, base + (hTop - base) / 2, q.y);
      for (let i = 0; i < P2.count; i++) uv2.setXY(i, ...worldUV(P2.getX(i), P2.getY(i), P2.getZ(i), N2.getX(i), N2.getY(i), N2.getZ(i), 1));
      const ch = new THREE.Mesh(cb, m.brick);
      ch.castShadow = ch.receiveShadow = true;
      g.add(ch);
      const capG = new THREE.BoxGeometry(cs + 0.12, 0.08, cs + 0.12);
      capG.translate(q.x, hTop + 0.04, q.y);
      const cap = new THREE.Mesh(capG, m.band);
      cap.castShadow = cap.receiveShadow = true;
      g.add(cap);
      const potG = pipe(new THREE.Vector3(q.x, hTop + 0.08, q.y), new THREE.Vector3(q.x, hTop + 0.32, q.y), 0.09, 12);
      const pot = new THREE.Mesh(potG, m.gutter);
      pot.castShadow = true;
      g.add(pot);
    }
}

/* ---------------- arsa ---------------- */
function grassMat(color: string) {
  return new THREE.MeshStandardMaterial({ color, roughness: 1, map: getTex("grass")! });
}

function buildGround(f: FullData, g: THREE.Group) {
  const hf = terrainFn(f);
  const gc = f.fin.groundColor;
  const pts = f.plot.points;
  if (pts.length >= 3) {
    const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.y)));
    const geo = new THREE.ShapeGeometry(s);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -0.01, 0);
    if (hf) {
      const P0 = geo.attributes.position;
      for (let i = 0; i < P0.count; i++) P0.setY(i, P0.getY(i) + hf(P0.getX(i), P0.getZ(i)));
      geo.computeVertexNormals();
    }
    // dünya UV: 1 doku = 4 m
    const pos = geo.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / 4;
      uv[i * 2 + 1] = pos.getZ(i) / 4;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    const m = grassMat(gc);
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    g.add(mesh);
    const line = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(pts.map((p) => V(p.x, 0.02 + (hf ? hf(p.x, p.y) : 0), p.y))),
      new THREE.LineDashedMaterial({ color: "#4f7a33", dashSize: 0.4, gapSize: 0.25 })
    );
    line.computeLineDistances();
    g.add(line);
  }
  const bigGeo = new THREE.PlaneGeometry(1200, 1200, hf ? 60 : 1, hf ? 60 : 1);
  const buv = bigGeo.attributes.uv;
  for (let i = 0; i < buv.count; i++) buv.setXY(i, buv.getX(i) * 300, buv.getY(i) * 300);
  const big = new THREE.Mesh(bigGeo, grassMat("#a9b98a"));
  big.rotateX(-Math.PI / 2);
  big.position.y = -0.03;
  if (hf) {
    const BP = bigGeo.attributes.position;
    for (let i = 0; i < BP.count; i++) {
      const x = BP.getX(i), z = -BP.getY(i); // rotateX(-90°) sonrası dünya z = −y
      BP.setZ(i, hf(x, z));
    }
    BP.needsUpdate = true;
  }
  big.receiveShadow = true;
  g.add(big);
  // uzak tepeler (sis ile karışır)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const hillMat = new THREE.MeshStandardMaterial({ color: "#86a274", roughness: 1, flatShading: false });
  const hillMat2 = new THREE.MeshStandardMaterial({ color: "#6a8a63", roughness: 1 });
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rnd() * 0.2;
    const rad = 380 + rnd() * 120;
    const hr = 30 + rnd() * 50;
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), rnd() > 0.5 ? hillMat : hillMat2);
    m.scale.set(hr * 2.2, hr * (0.16 + rnd() * 0.22), hr * 1.2);
    m.position.set(Math.cos(a) * rad, -hr * 0.1, Math.sin(a) * rad);
    m.rotation.y = -a;
    g.add(m);
  }
}

/* ---------------- çevre nesneleri ---------------- */
/** garaj / hobi yeri çatısı: düz · tek eğimli · beşik · kırma (gövdenin üstüne, yerel eksende) */
function addOutRoof(add: (geo: THREE.BufferGeometry, mat: THREE.Material, x?: number, y?: number, z?: number) => THREE.Mesh, roof: GarageRoof, w: number, d: number, h: number, rm: THREE.Material) {
  const ov = 0.3;
  if (roof === "duz") {
    add(new THREE.BoxGeometry(w + 2 * ov, 0.16, d + 2 * ov), rm, 0, h + 0.08, 0);
  } else if (roof === "kirma") {
    const rh = Math.min(1.5, Math.min(w, d) * 0.3);
    const cg = new THREE.CylinderGeometry(0, Math.SQRT1_2, 1, 4, 1);
    cg.rotateY(Math.PI / 4);
    const cm = add(cg, rm, 0, h + rh / 2, 0);
    cm.scale.set(w + 2 * ov, rh, d + 2 * ov);
  } else {
    const dd = d / 2 + ov, rh = roof === "besik" ? Math.min(1.7, d * 0.28) : Math.min(1.2, d * 0.18);
    const sh = new THREE.Shape();
    if (roof === "besik") { sh.moveTo(-dd, 0); sh.lineTo(dd, 0); sh.lineTo(0, rh); sh.lineTo(-dd, 0); }
    else { sh.moveTo(-dd, 0); sh.lineTo(dd, rh); sh.lineTo(dd, rh + 0.14); sh.lineTo(-dd, 0.14); sh.lineTo(-dd, 0); }
    const rg = new THREE.ExtrudeGeometry(sh, { depth: w + 2 * ov, bevelEnabled: false });
    rg.translate(0, 0, -(w + 2 * ov) / 2);
    const rmesh = add(rg, rm, 0, h, 0);
    rmesh.rotation.y = Math.PI / 2;
  }
}

function buildEnv(objs: EnvObj[], g: THREE.Group, hf: ((x: number, z: number) => number) | null = null) {
  const std = (color: string, rough = 0.9) => new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
  const leafMat = (color: string) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, vertexColors: true });
    m.userData.leaf = true; // kamerayı kapatırsa saydamlaştırılır (fadeOccluders)
    return m;
  };
  /** organik yaprak kümesi: gürültüyle şişirilmiş küre, alt kısmı koyu */
  const blob = (seed: number, bump = 0.16) => {
    let q = new THREE.IcosahedronGeometry(1, 4) as THREE.BufferGeometry;
    q.deleteAttribute("uv");
    q.deleteAttribute("normal");
    q = mergeVertices(q);
    const P = q.attributes.position;
    const col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const nz = Math.sin(x * 5.1 + seed) * Math.sin(y * 4.3 + seed * 1.7) * Math.sin(z * 4.7 + seed * 0.6) + 0.5 * Math.sin(x * 11 + y * 9 + seed * 2.1) * Math.sin(z * 10 - seed);
      const k = 1 + bump * nz;
      P.setXYZ(i, x * k, y * k, z * k);
      const sh = 0.62 + 0.38 * Math.max(0, Math.min(1, (y + 1) / 1.6)) + 0.08 * nz;
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh;
    }
    q.setAttribute("color", new THREE.BufferAttribute(col, 3));
    q.computeVertexNormals();
    return q;
  };
  for (const o of objs) {
    const og = new THREE.Group();
    og.userData = { pick: "env", id: o.id };
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      og.add(mesh);
      return mesh;
    };
    const { w, d, h } = o;
    let hs = 0;
    for (const ch of o.id) hs = (hs * 31 + ch.charCodeAt(0)) % 9973;
    const rr = (k: number) => ((Math.sin(hs * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
    const shade = (c: string, k: number) => {
      const col = new THREE.Color(c);
      const hsl = { h: 0, s: 0, l: 0 };
      col.getHSL(hsl);
      return col.setHSL(hsl.h + (rr(k) - 0.5) * 0.03, hsl.s, Math.min(0.8, Math.max(0.1, hsl.l + (rr(k + 9) - 0.5) * 0.12)));
    };
    if (o.kind === "tree") {
      const th = h * 0.42;
      const trunk = std("#6b4a2b");
      trunk.flatShading = false;
      add(new THREE.CylinderGeometry(Math.max(0.06, w * 0.03), Math.max(0.12, w * 0.065), th + 0.6, 10), trunk, 0, (th + 0.6) / 2, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + rr(i) * 2;
        add(pipe(new THREE.Vector3(0, th * 0.75, 0), new THREE.Vector3(Math.cos(a) * w * 0.25, th + (h - th) * 0.35, Math.sin(a) * d * 0.25), Math.max(0.04, w * 0.015), 7), trunk);
      }
      const ch = h - th;
      const blobs: [number, number, number, number][] = [
        [0, 0.5, 0, 1],
        [0.3, 0.4, 0.12, 0.72],
        [-0.28, 0.44, -0.1, 0.7],
        [0.06, 0.78, -0.2, 0.62],
        [-0.12, 0.72, 0.22, 0.6],
        [0.18, 0.62, -0.28, 0.55],
      ];
      const mt = leafMat("#ffffff"); // tek ortak yaprak malzemesi (parçalar birleşebilsin); küme rengi köşe rengine işlenir
      blobs.forEach((b, i) => {
        const bg = blob(hs * 0.37 + i * 3.1);
        const tint = shade(o.color, i + 1);
        const ca = bg.attributes.color as THREE.BufferAttribute | undefined;
        if (ca) for (let v = 0; v < ca.count; v++) ca.setXYZ(v, ca.getX(v) * tint.r, ca.getY(v) * tint.g, ca.getZ(v) * tint.b);
        const m2 = add(bg, mt, b[0] * w * 0.7, th + ch * b[1], b[2] * d * 0.7);
        m2.scale.set(w * 0.33 * b[3], ch * 0.33 * b[3], d * 0.33 * b[3]);
      });
    } else if (o.kind === "pine") {
      const th = h * 0.12;
      const trunk = std("#5a3d22");
      trunk.flatShading = false;
      add(new THREE.CylinderGeometry(0.06, 0.15, th + 0.6, 9), trunk, 0, (th + 0.6) / 2, 0);
      const tiers = 6;
      for (let i = 0; i < tiers; i++) {
        const t = i / (tiers - 1);
        const chh = (h - th) * 0.3;
        const k = 1 - t * 0.78;
        let cone = new THREE.ConeGeometry(0.5, chh, 18, 3) as THREE.BufferGeometry;
        cone.deleteAttribute("uv");
        cone.deleteAttribute("normal");
        cone = mergeVertices(cone);
        const P = cone.attributes.position;
        const col = new Float32Array(P.count * 3);
        for (let j = 0; j < P.count; j++) {
          const x = P.getX(j), y = P.getY(j), z = P.getZ(j);
          const ang = Math.atan2(z, x);
          const jag = y < -chh / 2 + 0.01 ? 1 + 0.18 * Math.sin(ang * 9 + i * 1.7) : 1 + 0.06 * Math.sin(ang * 7 + y * 6);
          P.setXYZ(j, x * jag, y + (y < -chh / 2 + 0.01 ? -0.06 * Math.abs(Math.sin(ang * 9 + i)) : 0), z * jag);
          const sh = 0.6 + 0.4 * ((y + chh / 2) / chh);
          col[j * 3] = col[j * 3 + 1] = col[j * 3 + 2] = sh;
        }
        cone.setAttribute("color", new THREE.BufferAttribute(col, 3));
        cone.computeVertexNormals();
        const mt = leafMat("#ffffff");
        mt.color = shade(o.color, i + 3);
        const cm = add(cone, mt, 0, th + chh / 2 + t * (h - th - chh) * 0.98, 0);
        cm.scale.set(w * k, 1, d * k);
        cm.rotation.y = i * 0.7;
      }
    } else if (o.kind === "bush") {
      for (let i = 0; i < 3; i++) {
        const mt = leafMat("#ffffff");
        mt.color = shade(o.color, i + 2);
        const bm = add(blob(hs * 0.21 + i * 2.3, 0.22), mt, (i - 1) * w * 0.22, h * (0.42 + (i % 2) * 0.08), (i % 2 ? 1 : -1) * d * 0.12);
        bm.scale.set(w * 0.38, h * 0.5, d * 0.38);
      }
    } else if (o.kind === "road") {
      add(new THREE.BoxGeometry(w, Math.max(0.04, h), d), std(o.color, 1), 0, Math.max(0.04, h) / 2, 0);
      const long = d >= w;
      const L = long ? d : w;
      const n = Math.floor(L / 3);
      const dash = new THREE.MeshStandardMaterial({ color: "#f2f2f2", roughness: 1 });
      for (let i = 0; i < n; i++) {
        const t = -L / 2 + (i + 0.5) * (L / n);
        const bx = long ? new THREE.BoxGeometry(0.12, 0.01, 1.2) : new THREE.BoxGeometry(1.2, 0.01, 0.12);
        const dm = new THREE.Mesh(bx, dash);
        dm.position.set(long ? 0 : t, Math.max(0.04, h) + 0.006, long ? t : 0);
        dm.receiveShadow = true;
        og.add(dm);
      }
    } else if (o.kind === "car") {
      // Honda City benzeri sedan: gövde + kabin + camlar + 4 tekerlek (uzun eksen x)
      const body = std(o.color, 0.35);
      body.flatShading = false;
      const glass = new THREE.MeshStandardMaterial({ color: "#2b3947", roughness: 0.1, metalness: 0.4 });
      const tyre = std("#1c1c1c", 1);
      const L = w, Wd = d, k = L / 4.41, hk = h / 1.47;
      // yan görünüş silüeti (Honda City planından): ön kaput, ön cam eğimi, tavan, arka cam, bagaj
      const pr = (pts: number[][], depth: number) => {
        const sh = new THREE.Shape();
        pts.forEach(([x, y], i) => (i ? sh.lineTo(x * k, y * hk) : sh.moveTo(x * k, y * hk)));
        const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
        g.translate(0, 0, -depth / 2);
        return g;
      };
      add(pr([[-2.2, 0.28], [-2.2, 0.62], [-1.95, 0.9], [-1.4, 0.98], [-0.8, 1.0], [0.75, 1.0], [1.3, 0.92], [2.0, 0.8], [2.2, 0.62], [2.2, 0.28]], Wd * 0.96), body);
      add(pr([[-1.3, 0.98], [-0.78, 1.42], [0.1, 1.46], [0.72, 1.0]], Wd * 0.99), glass);
      add(pr([[-0.78, 1.42], [0.1, 1.46], [0.1, 1.47], [-0.78, 1.47]], Wd * 0.9), body);
      add(new THREE.BoxGeometry(0.05, 0.14, Wd * 0.8), std("#d33", 0.5), -L / 2, 0.62, 0); // stop
      add(new THREE.BoxGeometry(0.05, 0.14, Wd * 0.8), std("#fff6c8", 0.5), L / 2, 0.58, 0); // far
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const wh = add(new THREE.CylinderGeometry(0.31, 0.31, 0.19, 18), tyre, sx * L * 0.33, 0.31, sz * (Wd / 2 - 0.08));
        wh.rotation.x = Math.PI / 2;
      }
    } else if (isCustomGarage(o)) {
      // özel garaj: ölçü ve çatı tipi seçilebilir, ön yüzde yukarı açılan çelik kepenk
      const T = 0.2;
      const roof = customGarageRoof(o.name), open = customGarageOpen(o.name);
      const wallM = std(o.color);
      const slab = std("#8d8d88", 1);
      add(new THREE.BoxGeometry(w, 0.06, d), slab, 0, 0.03, 0);
      add(new THREE.BoxGeometry(w, h, T), wallM, 0, h / 2, -d / 2 + T / 2); // arka
      add(new THREE.BoxGeometry(T, h, d), wallM, -w / 2 + T / 2, h / 2, 0); // sol
      add(new THREE.BoxGeometry(T, h, d), wallM, w / 2 - T / 2, h / 2, 0); // sağ
      // ön: kepenk açıklığı
      const dw = Math.max(1.6, Math.min(w - 0.9, 5.2));
      const dh = Math.max(1.8, Math.min(h - 0.35, 2.4));
      const sideW = (w - dw) / 2;
      add(new THREE.BoxGeometry(sideW, h, T), wallM, -dw / 2 - sideW / 2, h / 2, d / 2 - T / 2);
      add(new THREE.BoxGeometry(sideW, h, T), wallM, dw / 2 + sideW / 2, h / 2, d / 2 - T / 2);
      add(new THREE.BoxGeometry(dw, h - dh, T), wallM, 0, dh + (h - dh) / 2, d / 2 - T / 2);
      // çelik kepenk: yan raylar, üstte kutu, lamalar (yatay oluklu); açıkken lamalar kutuda toplanır
      const steel = std("#aeb4ba", 0.45); steel.metalness = 0.55; steel.flatShading = false;
      const steel2 = std("#8f969c", 0.5); steel2.metalness = 0.55; steel2.flatShading = false;
      const dark = std("#3a3d41", 0.6);
      const zf = d / 2 - T / 2;
      add(new THREE.BoxGeometry(0.07, dh, 0.1), dark, -dw / 2 + 0.035, dh / 2, zf + 0.02);
      add(new THREE.BoxGeometry(0.07, dh, 0.1), dark, dw / 2 - 0.035, dh / 2, zf + 0.02);
      add(new THREE.BoxGeometry(dw, 0.3, 0.26), steel2, 0, dh + 0.15 - 0.02, zf + 0.1); // kepenk kutusu
      if (open) {
        add(new THREE.BoxGeometry(dw - 0.14, 0.06, 0.05), dark, 0, dh - 0.1, zf + 0.03); // yukarıda toplanmış alt çubuk
      } else {
        const ns = Math.max(8, Math.round(dh / 0.075));
        const sh = (dh - 0.08) / ns;
        for (let i = 0; i < ns; i++) add(new THREE.BoxGeometry(dw - 0.14, sh * 0.82, 0.035), i % 2 ? steel : steel2, 0, 0.08 + sh * (i + 0.5), zf + 0.025);
        add(new THREE.BoxGeometry(dw - 0.1, 0.08, 0.07), dark, 0, 0.04, zf + 0.03); // alt çubuk
        add(new THREE.BoxGeometry(0.16, 0.05, 0.05), dark, 0, 0.9, zf + 0.06); // kol
      }
      // çatı
      const rm = std(roof === "duz" ? "#6e6a64" : "#8a4a3a");
      const ov = 0.3;
      if (roof === "duz") {
        add(new THREE.BoxGeometry(w + 2 * ov, 0.16, d + 2 * ov), rm, 0, h + 0.08, 0);
      } else if (roof === "kirma") {
        const rh = Math.min(1.5, Math.min(w, d) * 0.3);
        const cg = new THREE.CylinderGeometry(0, Math.SQRT1_2, 1, 4, 1);
        cg.rotateY(Math.PI / 4);
        const cm = add(cg, rm, 0, h + rh / 2, 0);
        cm.scale.set(w + 2 * ov, rh, d + 2 * ov);
      } else {
        // beşik / tek eğimli: mahya genişlik boyunca (x), eğim ön–arka yönde; kesit (z,y) düzleminde
        const dd = d / 2 + ov, rh = roof === "besik" ? Math.min(1.7, d * 0.28) : Math.min(1.2, d * 0.18);
        const sh = new THREE.Shape();
        if (roof === "besik") { sh.moveTo(-dd, 0); sh.lineTo(dd, 0); sh.lineTo(0, rh); sh.lineTo(-dd, 0); }
        else { sh.moveTo(-dd, 0); sh.lineTo(dd, rh); sh.lineTo(dd, rh + 0.14); sh.lineTo(-dd, 0.14); sh.lineTo(-dd, 0); }
        const rg = new THREE.ExtrudeGeometry(sh, { depth: w + 2 * ov, bevelEnabled: false });
        rg.translate(0, 0, -(w + 2 * ov) / 2);
        const rmesh = add(rg, rm, 0, h, 0);
        rmesh.rotation.y = Math.PI / 2;
      }
      // ışık: gece hafif sarı lamba (ön)
      add(new THREE.BoxGeometry(0.2, 0.12, 0.1), std("#fff3c4", 0.4), dw / 2 + sideW / 2, dh - 0.2, zf + 0.12);
    } else if (o.kind === "building" && /^Garaj/.test(o.name)) {
      const gk = garageKindOf(o.name) ?? "g1";
      const T = GAR.T;
      const wallM = std(o.color);
      const slots = carSlots(gk);
      add(new THREE.BoxGeometry(w, 0.06, d), std("#8d8d88", 1), 0, 0.03, 0); // zemin
      add(new THREE.BoxGeometry(w, h, T), wallM, 0, h / 2, -d / 2 + T / 2); // arka
      add(new THREE.BoxGeometry(T, h, d), wallM, -w / 2 + T / 2, h / 2, 0); // sol
      add(new THREE.BoxGeometry(T, h, d), wallM, w / 2 - T / 2, h / 2, 0); // sağ
      // ön duvar: her araç ekseninde 2,5 m × 2,1 m kapı açıklığı
      const dh = 2.1;
      const edges = [-w / 2 + T, ...slots.flatMap((c) => [c.x - GAR.door / 2, c.x + GAR.door / 2]), w / 2 - T];
      for (let i = 0; i < edges.length; i += 2) {
        const a0 = i === 0 ? -w / 2 : edges[i], a1 = i + 1 >= edges.length - 1 ? w / 2 : edges[i + 1];
        if (a1 - a0 > 0.02) add(new THREE.BoxGeometry(a1 - a0, h, T), wallM, (a0 + a1) / 2, h / 2, d / 2 - T / 2);
      }
      for (const c of slots) add(new THREE.BoxGeometry(GAR.door, h - dh, T), wallM, c.x, dh + (h - dh) / 2, d / 2 - T / 2);
      if (gk === "g2w") add(new THREE.BoxGeometry(T, h, d - 2 * T), wallM, (slots[0].x + slots[1].x) / 2, h / 2, 0);
      addOutRoof(add, roofOfName(o.name) ?? "duz", w, d, h, std(roofOfName(o.name) && roofOfName(o.name) !== "duz" ? "#8a4a3a" : "#6e6a64")); // çatı (seçilen tip; yoksa düz)
      // alet panosu (sol duvar) ve aletler
      add(new THREE.BoxGeometry(0.04, 1.2, d - 1.6), std("#b9894f"), -w / 2 + T + 0.03, 1.5, 0);
      const toolCols = ["#c0392b", "#2c7fb8", "#e0a030", "#555", "#3a8f4a"];
      for (let i = 0; i < 9; i++) add(new THREE.BoxGeometry(0.06, 0.1 + (i % 3) * 0.09, 0.05 + (i % 2) * 0.05), std(toolCols[i % 5]), -w / 2 + T + 0.09, 1.5 + (i % 3 - 1) * 0.3, -d / 2 + 1.1 + i * ((d - 2.4) / 8));
      // arka duvar rafı + yedek lastikler
      add(new THREE.BoxGeometry(w - 2 * T - GAR.tool, 0.04, 0.45), std("#b9894f"), GAR.tool / 2, 1.0, -d / 2 + T + 0.23);
      add(new THREE.BoxGeometry(w - 2 * T - GAR.tool, 0.04, 0.45), std("#b9894f"), GAR.tool / 2, 1.7, -d / 2 + T + 0.23);
      const tyre2 = std("#1c1c1c", 1);
      for (let s = 0; s < 2; s++) for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.31, 0.31, 0.175, 16), tyre2, w / 2 - T - 0.4 - s * 0.7, 0.0875 + i * 0.175 + 0.06, -d / 2 + T + 0.34);
    } else if (o.kind === "building") {
      const rh = Math.min(h * 0.5, Math.min(w, d) * 0.35);
      add(new THREE.BoxGeometry(w, h, d), std(o.color), 0, h / 2, 0);
      const hobiRoof = isHobi(o) ? roofOfName(o.name) : null;
      if (hobiRoof) {
        // seçilen çatı tipi (düz / tek eğimli / beşik / kırma) + ön yüzde kapı
        addOutRoof(add, hobiRoof, w, d, h, std(hobiRoof === "duz" ? "#6e6a64" : "#8a4a3a"));
        add(new THREE.BoxGeometry(1.0, 2.1, 0.08), std("#6b4a2f"), 0, 1.05, d / 2 + 0.03);
      }
      // beşik çatı: kısa kenara dik, uzun kenar boyunca mahya
      const alongX = w >= d;
      const span = alongX ? d : w;
      const len = alongX ? w : d;
      const sh = new THREE.Shape();
      sh.moveTo(-span / 2 - 0.3, 0);
      sh.lineTo(span / 2 + 0.3, 0);
      sh.lineTo(0, rh);
      sh.lineTo(-span / 2 - 0.3, 0);
      const rg = new THREE.ExtrudeGeometry(sh, { depth: len + 0.6, bevelEnabled: false });
      rg.translate(0, 0, -(len + 0.6) / 2);
      if (!hobiRoof) {
        const rm = add(rg, std("#8a4a3a"), 0, h, 0);
        if (alongX) rm.rotation.y = Math.PI / 2;
      }
      // pencereler
      const win = new THREE.MeshStandardMaterial({ color: "#5f7d92", roughness: 0.1, metalness: 0.3 });
      const frm = std("#f3f1ec");
      const floors = Math.max(1, Math.floor(h / 2.7));
      for (const [len2, dep, rot] of [[w, d, 0], [d, w, Math.PI / 2]] as [number, number, number][]) {
        const nW = Math.max(1, Math.floor(len2 / 2.2));
        for (let fl = 0; fl < floors; fl++)
          for (let i = 0; i < nW; i++)
            for (const sd of [1, -1]) {
              const x = -len2 / 2 + (i + 0.5) * (len2 / nW);
              const y = 0.9 + fl * 2.7 + 0.65;
              const fg = new THREE.BoxGeometry(1.0, 1.3, 0.06);
              const gg = new THREE.BoxGeometry(0.86, 1.16, 0.07);
              for (const q of [fg, gg]) {
                q.translate(x, y, sd * (dep / 2 + 0.01));
                q.rotateY(rot);
              }
              add(fg, frm);
              add(gg, win);
            }
      }
    } else if (o.kind === "ground") {
      const zk = zoneKeyOf(o.name);
      const hh = Math.max(0.03, h);
      const gm = std(o.color, 1);
      gm.flatShading = false;
      add(new THREE.BoxGeometry(w, hh, d), gm, 0, hh / 2, 0);
      const along = w >= d;
      const L = along ? d : w, M = along ? w : d; // L: sıralar arası yön, M: sıra uzunluğu
      const place = (geo: THREE.BufferGeometry, mat: THREE.Material, t: number, u: number, y: number) => {
        const m2 = add(geo, mat, along ? u : t, y, along ? t : u);
        return m2;
      };
      if (zk === "ekim" || zk === "domates" || zk === "salata") {
        const step = zk === "ekim" ? 0.8 : 1.0;
        const nr = Math.max(2, Math.floor(L / step));
        const ridge = std("#4a321b", 1);
        ridge.flatShading = false;
        for (let i = 0; i < nr; i++) {
          const t = -L / 2 + (i + 0.5) * (L / nr);
          const rg = new THREE.BoxGeometry(along ? M - 0.3 : 0.34, 0.14, along ? 0.34 : M - 0.3);
          add(rg, ridge, along ? 0 : t, hh + 0.07, along ? t : 0);
          if (zk === "ekim") {
            // yeşeren fide sıraları
            const np = Math.floor((M - 0.5) / 0.35);
            const sm = std("#5da34a", 1);
            for (let j = 0; j < np; j += 1) { const u = -M / 2 + 0.3 + j * 0.35; place(new THREE.ConeGeometry(0.06, 0.16, 5), sm, t, u, hh + 0.22); }
          } else if (zk === "domates") {
            const np = Math.max(2, Math.floor((M - 0.6) / 1.1));
            const sm = std("#3f8a37", 1), tm = std("#d6402d", 0.6), pm = std("#8b6b3d", 1);
            for (let j = 0; j < np; j++) {
              const u = -M / 2 + 0.5 + j * ((M - 1.0) / Math.max(1, np - 1));
              place(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 5), pm, t, u, hh + 0.7); // herek
              place(new THREE.SphereGeometry(0.3, 6, 5), sm, t, u, hh + 0.7).scale.set(1, 1.6, 1);
              for (let q = 0; q < 3; q++) place(new THREE.SphereGeometry(0.07, 6, 5), tm, t + (q - 1) * 0.12, u + (q % 2 ? 0.1 : -0.1), hh + 0.3 + q * 0.28);
            }
          } else {
            const np = Math.max(2, Math.floor((M - 0.5) / 0.4));
            const sm = std("#7cc24c", 1), sm2 = std("#5fa83c", 1);
            for (let j = 0; j < np; j++) { const u = -M / 2 + 0.35 + j * ((M - 0.7) / Math.max(1, np - 1)); const lf = place(new THREE.SphereGeometry(0.17, 6, 4), j % 2 ? sm : sm2, t, u, hh + 0.2); lf.scale.set(1, 0.55, 1); }
          }
        }
      } else if (zk === "tas") {
        const ln = std("#6f6753", 1);
        for (let x = -w / 2 + 0.45; x < w / 2 - 0.1; x += 0.45) add(new THREE.BoxGeometry(0.03, 0.012, d), ln, x, hh + 0.006, 0);
        for (let y = -d / 2 + 0.45; y < d / 2 - 0.1; y += 0.45) add(new THREE.BoxGeometry(w, 0.012, 0.03), ln, 0, hh + 0.006, y);
      }
    } else if (o.kind === "lamp") {
      const wallLamp = /^Duvar/.test(o.name);
      const metal = std("#2b2b2b", 0.5);
      const glow = new THREE.MeshStandardMaterial({ color: "#fff1d0", emissive: "#ffcf80", emissiveIntensity: 0, roughness: 0.4 });
      const topY = wallLamp ? 2.3 : h;
      if (!wallLamp) {
        add(new THREE.CylinderGeometry(0.04, 0.06, h, 8), metal, 0, h / 2, 0);
        add(new THREE.CylinderGeometry(0.16, 0.1, 0.06, 10), metal, 0, h + 0.03, 0);
      } else add(new THREE.BoxGeometry(0.1, 0.22, 0.1), metal, 0, topY, 0);
      const gl = add(new THREE.SphereGeometry(wallLamp ? 0.1 : 0.13, 10, 8), glow, 0, topY + (wallLamp ? 0.18 : 0.14), 0);
      gl.userData.lampGlow = true;
      gl.castShadow = false;
      const lt = new THREE.PointLight(0xffc27a, 0, wallLamp ? 9 : 12, 2);
      lt.position.set(0, topY + 0.3, 0);
      lt.userData.lampLight = true;
      og.add(lt);
    } else if (isGate(o) && gateKeyOf(o.name) !== "normal") {
      // elektrikli giriş kapısı: taş sütunlar, antrasit dikey lamalı kanat(lar), kumanda lambası
      const gk = gateKeyOf(o.name), open = gateOpen(o.name);
      const gh = 1.8;
      const stoneM = std("#9a9488", 1); stoneM.flatShading = false; stoneM.map = getTex("stone") ?? null;
      const darkM = std("#33373b", 0.5); darkM.metalness = 0.35; darkM.flatShading = false;
      const capM = std("#6f6a62", 0.9);
      const post = (x: number) => {
        add(new THREE.BoxGeometry(0.4, gh + 0.2, 0.4), stoneM, x, (gh + 0.2) / 2, 0);
        add(new THREE.BoxGeometry(0.48, 0.07, 0.48), capM, x, gh + 0.235, 0);
      };
      post(-w / 2 + 0.2); post(w / 2 - 0.2);
      const LW = w - 0.8; // iki sütun arası açıklık
      const leaf = (len: number) => {
        const lg = new THREE.Group();
        const part = (gw: number, gh2: number, x: number, y: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(gw, gh2, 0.05), darkM); m.position.set(x, y, 0); m.castShadow = true; m.receiveShadow = true; lg.add(m); };
        part(len, 0.08, 0, 0.18); part(len, 0.08, 0, gh - 0.05);
        part(0.06, gh - 0.2, -len / 2 + 0.03, gh / 2 + 0.05); part(0.06, gh - 0.2, len / 2 - 0.03, gh / 2 + 0.05);
        const ns = Math.max(3, Math.floor(len / 0.13));
        for (let i = 0; i < ns; i++) part(0.05, gh - 0.3, -len / 2 + 0.12 + i * ((len - 0.24) / Math.max(1, ns - 1)), gh / 2 + 0.05);
        return lg;
      };
      if (gk === "surgulu") {
        const lg = leaf(LW);
        lg.position.set(open ? LW - 0.1 : 0, 0, 0.3); // açılınca çitin arkasına kayar
        og.add(lg);
        add(new THREE.BoxGeometry(LW * 2, 0.05, 0.1), std("#5a5f66", 0.6), LW / 2, 0.025, 0.3); // ray
      } else {
        const half = LW / 2;
        for (const sd of [-1, 1]) {
          const lg = leaf(half - 0.02);
          const piv = new THREE.Group();
          piv.position.set(sd * (LW / 2), 0, 0);
          lg.position.set(-sd * (half / 2), 0, 0);
          piv.add(lg);
          piv.rotation.y = open ? sd * (Math.PI / 2) * 0.95 : 0;
          og.add(piv);
        }
      }
      // kumanda kutusu + lamba (gece parlar)
      add(new THREE.BoxGeometry(0.12, 0.3, 0.1), std("#2a2d31", 0.6), w / 2 - 0.2, 1.1, 0.26);
      const gl = add(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: "#ff9a1a", emissive: "#ff9a1a", emissiveIntensity: open ? 1.6 : 0.5 }), -w / 2 + 0.2, gh + 0.34, 0);
      gl.castShadow = false;
    } else if (o.kind === "fence" && fenceKeyOf(o.name) && fenceKeyOf(o.name) !== "tahta") {
      const fk = fenceKeyOf(o.name)!;
      const along = w >= d;
      const L = along ? w : d;
      const bx = (a0: number, a1: number, y0: number, y1: number, th: number, mat: THREE.Material, off = 0) => add(new THREE.BoxGeometry(along ? a1 - a0 : th, y1 - y0, along ? th : a1 - a0), mat, along ? (a0 + a1) / 2 : off, (y0 + y1) / 2, along ? off : (a0 + a1) / 2);
      if (fk === "cali") {
        const n = Math.max(2, Math.round(L / 1.6));
        for (let i = 0; i < n; i++) {
          const t = -L / 2 + (i + 0.5) * (L / n);
          const mt = leafMat("#ffffff");
          mt.color = shade(o.color, i);
          const bm = add(blob(hs * 0.37 + i * 2.3, 0.2), mt, along ? t : 0, h * 0.5, along ? 0 : t);
          bm.scale.set(along ? (L / n) * 0.62 : 0.6, h * 0.5, along ? 0.6 : (L / n) * 0.62);
        }
      } else if (fk === "tas") {
        const sm = std(o.color, 1);
        sm.flatShading = false;
        sm.map = getTex("stone") ?? null;
        bx(-L / 2, L / 2, 0, h, 0.35, sm);
        const cap = std("#8e8878", 1);
        bx(-L / 2 - 0.03, L / 2 + 0.03, h, h + 0.07, 0.42, cap);
        const jn = std("#7b7566", 1);
        for (let y = 0.3; y < h; y += 0.3) bx(-L / 2, L / 2, y, y + 0.015, 0.36, jn);
      } else if (fk === "demir") {
        const im = std(o.color, 0.4);
        im.metalness = 0.5;
        im.flatShading = false;
        bx(-L / 2, L / 2, 0.1, 0.16, 0.05, im);
        bx(-L / 2, L / 2, h - 0.08, h - 0.02, 0.05, im);
        const nb = Math.floor(L / 0.13);
        for (let i = 0; i <= nb; i++) { const t = -L / 2 + (i * L) / nb; bx(t - 0.012, t + 0.012, 0, h, 0.025, im); }
        const np = Math.max(2, Math.round(L / 2.5) + 1);
        for (let i = 0; i < np; i++) { const t = -L / 2 + (i * L) / (np - 1); bx(t - 0.04, t + 0.04, 0, h + 0.12, 0.08, im); }
      } else if (fk === "lama") {
        // taş bloklu alçak duvar + taş sütunlar + antrasit yatay lamalı paneller
        const sm = std("#a3a39c", 1);
        sm.flatShading = false;
        sm.map = getTex("stone") ?? null;
        const lm = std("#33373b", 0.5);
        lm.metalness = 0.35;
        lm.flatShading = false;
        const bh = 0.6;
        bx(-L / 2, L / 2, 0, bh, 0.34, sm);
        bx(-L / 2 - 0.03, L / 2 + 0.03, bh, bh + 0.06, 0.4, std("#8d8d87", 1)); // başlık taşı
        const n = Math.max(1, Math.round(L / 3));
        const pw = L / n;
        for (let i = 0; i <= n; i++) {
          const t = -L / 2 + i * pw;
          bx(t - 0.2, t + 0.2, 0, h + 0.1, 0.4, sm); // taş sütun
          bx(t - 0.24, t + 0.24, h + 0.1, h + 0.16, 0.44, std("#8d8d87", 1));
        }
        for (let i = 0; i < n; i++) {
          const a0 = -L / 2 + i * pw + 0.2, a1 = a0 + pw - 0.4;
          const y0 = bh + 0.06;
          bx(a0, a1, y0 + 0.02, y0 + 0.3, 0.05, lm); // alt geniş lama
          bx(a0, a1, y0 + 0.4, y0 + 0.46, 0.05, lm); // ince lama
          const mh = (h - y0) * 0.5;
          bx(a0, a1, y0 + mh - 0.12, y0 + mh + 0.12, 0.05, lm); // orta lama
          bx(a0, a1, h - 0.34, h - 0.04, 0.05, lm); // üst geniş lama
          bx(a0, a1, h - 0.5, h - 0.44, 0.05, lm);
          bx(a0, a0 + 0.03, y0, h, 0.06, lm); bx(a1 - 0.03, a1, y0, h, 0.06, lm); // yan çerçeve
        }
      } else if (fk === "kafes") {
        // taş tabanlı siyah kafes çit: kare direkler + kepli, kemerli üst, kare ızgara teller
        const bm = std("#25282c", 0.45);
        bm.metalness = 0.4;
        bm.flatShading = false;
        const sm = std("#b0a995", 1);
        sm.flatShading = false;
        sm.map = getTex("stone") ?? null;
        const bh = 0.45;
        bx(-L / 2, L / 2, 0, bh, 0.32, sm);
        bx(-L / 2 - 0.02, L / 2 + 0.02, bh, bh + 0.05, 0.38, std("#8e8878", 1));
        const y0 = bh + 0.05;
        const n = Math.max(1, Math.round(L / 2.5));
        const pw = L / n;
        for (let i = 0; i <= n; i++) {
          const t = -L / 2 + i * pw;
          bx(t - 0.06, t + 0.06, y0, h, 0.12, bm);
          bx(t - 0.085, t + 0.085, h, h + 0.05, 0.17, bm); // direk kepi
        }
        for (let i = 0; i < n; i++) {
          const a0 = -L / 2 + i * pw + 0.06, a1 = a0 + pw - 0.12, mid = (a0 + a1) / 2;
          const top = h - 0.18, arch = 0.22;
          bx(a0, a1, y0 + 0.03, y0 + 0.07, 0.04, bm); // alt çerçeve
          const nv = Math.floor((a1 - a0) / 0.12);
          for (let j = 0; j <= nv; j++) { const tt = a0 + (j * (a1 - a0)) / nv; const k = (tt - mid) / ((a1 - a0) / 2); const ty = top + arch * (1 - k * k); bx(tt - 0.007, tt + 0.007, y0 + 0.05, ty, 0.014, bm); }
          for (let yy = y0 + 0.2; yy < top; yy += 0.15) bx(a0, a1, yy, yy + 0.014, 0.014, bm);
          const seg = 8; // kemer üst profili
          for (let q = 0; q < seg; q++) {
            const u0 = a0 + (q * (a1 - a0)) / seg, u1 = a0 + ((q + 1) * (a1 - a0)) / seg, um = (u0 + u1) / 2;
            const k = (um - mid) / ((a1 - a0) / 2);
            bx(u0, u1, top + arch * (1 - k * k) - 0.02, top + arch * (1 - k * k) + 0.03, 0.04, bm);
          }
        }
      } else if (fk === "panel") {
        // yeşil 3D kaynaklı panel: 2,5 m'lik paneller, kare profil direkler, V kıvrımlı dikey teller, yatay teller
        const gm = std(o.color, 0.55);
        gm.metalness = 0.3;
        gm.flatShading = false;
        const n = Math.max(1, Math.round(L / 2.5));
        const pw = L / n;
        for (let i = 0; i <= n; i++) {
          const t = -L / 2 + i * pw;
          bx(t - 0.03, t + 0.03, 0, h + 0.05, 0.06, gm);
          for (const yy of [0.3, h * 0.5, h - 0.25]) bx(t - 0.04, t + 0.04, yy, yy + 0.05, 0.08, gm); // bağlantı kelepçeleri
        }
        for (let i = 0; i < n; i++) {
          const a0 = -L / 2 + i * pw + 0.04, a1 = a0 + pw - 0.08;
          for (const yy of [0.12, h * 0.33, h * 0.66, h - 0.1]) bx(a0, a1, yy, yy + 0.012, 0.012, gm); // yatay teller
          bx(a0, a1, h - 0.22, h - 0.2, 0.05, gm); // V kıvrım bandı
          bx(a0, a1, h * 0.5 - 0.02, h * 0.5, 0.05, gm);
          const nv = Math.floor((a1 - a0) / 0.2);
          for (let j = 0; j <= nv; j++) { const tt = a0 + (j * (a1 - a0)) / nv; bx(tt - 0.004, tt + 0.004, 0.1, h, 0.012, gm); }
        }
      } else {
        // tel örgü: dikmeler + ince yatay/dikey teller
        const pm = std("#595f66", 0.6);
        const wm = std("#aab2ba", 0.4);
        const np = Math.max(2, Math.round(L / 2.5) + 1);
        for (let i = 0; i < np; i++) { const t = -L / 2 + (i * L) / (np - 1); bx(t - 0.04, t + 0.04, 0, h + 0.1, 0.08, pm); }
        for (let y = 0.15; y < h; y += 0.15) bx(-L / 2, L / 2, y, y + 0.012, 0.012, wm);
        const nv = Math.floor(L / 0.15);
        for (let i = 0; i <= nv; i++) { const t = -L / 2 + (i * L) / nv; bx(t - 0.005, t + 0.005, 0.05, h, 0.01, wm); }
      }
    } else if (o.kind === "fence") {
      // ahşap çit: dikmeler, iki kuşak ve tahtalar
      const along = w >= d;
      const L = along ? w : d;
      const wd = std(o.color, 0.85);
      wd.flatShading = false;
      wd.map = getTex("wood");
      const parts: THREE.BufferGeometry[] = [];
      const bx = (a0: number, a1: number, y0: number, y1: number, th: number) => {
        const b = new THREE.BoxGeometry(along ? a1 - a0 : th, y1 - y0, along ? th : a1 - a0);
        b.translate(along ? (a0 + a1) / 2 : 0, (y0 + y1) / 2, along ? 0 : (a0 + a1) / 2);
        parts.push(b);
      };
      const np = Math.max(2, Math.round(L / 2) + 1);
      for (let i = 0; i < np; i++) {
        const t = -L / 2 + (i * L) / (np - 1);
        bx(t - 0.05, t + 0.05, 0, h + 0.05, 0.1);
      }
      bx(-L / 2, L / 2, h * 0.25, h * 0.25 + 0.07, 0.04);
      bx(-L / 2, L / 2, h * 0.75, h * 0.75 + 0.07, 0.04);
      const nb = Math.floor(L / 0.16);
      for (let i = 0; i < nb; i++) {
        const t = -L / 2 + 0.05 + i * 0.16;
        bx(t, t + 0.09, 0.05, h - ((i % 2) * 0.04), 0.02);
      }
      const mg = mergeGeometries(parts);
      parts.forEach((q) => q.dispose());
      if (mg) {
        const P = mg.attributes.position;
        const uv = new Float32Array(P.count * 2);
        for (let i = 0; i < P.count; i++) {
          uv[i * 2] = (along ? P.getX(i) : P.getZ(i)) * 2;
          uv[i * 2 + 1] = P.getY(i);
        }
        mg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        add(mg, wd);
      }
    } else {
      add(new THREE.BoxGeometry(w, h, Math.max(0.1, d)), std(o.color), 0, h / 2, 0);
    }
    og.rotation.y = (-o.rot * Math.PI) / 180;
    og.position.set(o.x, hf ? hf(o.x, o.y) : 0, o.y);
    if (o.kind === "tree" || o.kind === "pine") og.userData.foliage = { r: Math.max(o.w, o.d) / 2, top: o.h };
    mergeByMaterial(og);
    g.add(og);
  }
}

/** Bir noktadaki oda (kapalı odalar içinde) */
export function roomAtPoint(fl: Floor, x: number, y: number) {
  const r = rasterize(fl.walls);
  if (!r) return null;
  for (const rm of fl.rooms) {
    const reg = regionAt(r, rm.seed);
    if (reg && !reg.open && inRegion(reg, { x, y })) return rm;
  }
  return null;
}

/** Tüm 3B sahneyi kur. house: ev parçaları (kadraj için), ground: zemin, env: çevre. */
export function buildHouse(f: FullData, fi: number, v: V3, secPlane?: THREE.Plane, envReuse?: THREE.Group) {
  const house = new THREE.Group();
  const ground = new THREE.Group();
  const env = envReuse ?? new THREE.Group();
  const bases = floorBases(f);
  let lo = 0;
  let hi = f.floors.length - 1;
  if (v.floors === "upto") hi = fi;
  if (v.floors === "only") lo = hi = fi;
  if (v.cut && v.floors === "all") hi = fi; // kesit: seçili katı keser
  const topShown = hi;
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), bases[topShown] + CUT_H);
  const plain = makeMats([], f.fin);
  const clipped = makeMats([cutPlane], f.fin);
  const bld = f.build ?? defaultBuild();
  let topWalls = -1;
  let firstWalls = -1;
  f.floors.forEach((fl, i) => {
    if (fl.walls.length) {
      topWalls = i;
      if (firstWalls < 0) firstWalls = i;
    }
  });
  const stages = v.stage !== undefined ? buildStages(f) : null;
  const si = stages ? Math.min(Math.max(0, v.stage ?? 0), stages.length - 1) : -1;
  const staged = !!stages && si < stages.length - 1;
  const R = (key: Parameters<typeof reached>[2], fl?: number) => !staged || reached(stages!, si, key, fl);
  if (staged && firstWalls >= 0) {
    const sg = new THREE.Group();
    sg.userData = { floor: 0 };
    house.add(sg);
    if (R("dig") && !R("found")) buildFoundation(f, firstWalls, "dig", plain, sg);
    if (R("found")) { buildFoundation(f, firstWalls, "found", plain, sg); buildPlinth(f, firstWalls, plain, sg); }
    if (R("screed")) buildSlab(f.floors[firstWalls], null, bases[firstWalls], plain, sg, plain.concrete, bld.slabT);
  }
  for (let i = lo; i <= hi; i++) {
    const fl = f.floors[i];
    const fg = new THREE.Group();
    fg.userData = { floor: i };
    house.add(fg);
    const m = v.cut && i === topShown ? clipped : plain;
    if (staged) {
      if (!fl.walls.length) continue;
      if (R("cols", i) && !R("walls", i)) buildCols(f, i, bases[i], plain, fg);
      if (R("walls", i)) buildWalls(fl, bases[i], m, false, fg, i, R("fit", i));
      if (R("slab", i)) buildSlab(fl, fl, bases[i] + fl.height, plain, fg, plain.concrete, bld.slabT);
      if (R("walls", i)) buildBalconies(fl, bases[i], plain, fg);
      if (R("walls", i) && i === 0) { buildPorches(fl, bases[i], f, plain, fg); buildAwnings(fl, bases[i], plain, fg); }
      continue;
    }
    if (i === firstWalls) buildPlinth(f, i, plain, fg);
    buildSlab(fl, i > 0 ? f.floors[i - 1] : null, bases[i], plain, fg, undefined, bld.slabT);
    buildRoomFloors(fl, i > 0 ? f.floors[i - 1] : null, bases[i], m.clip, fg);
    buildWalls(fl, bases[i], m, !!v.cut && i === topShown, fg, i);
    for (const st of fl.stairs) buildStair(st, st.ext ? stairRise(f, i, st) : fl.height, st.ext ? 0 : bases[i], m, fg);
    // alt kattan çıkan merdivenin boşluğu çevresine korkuluk (çıkış ucu açık)
    if (i > 0) for (const st of f.floors[i - 1].stairs.filter((q) => !q.ext)) holeRail(st, f.floors[i - 1].height, bases[i], fg);
    buildBalconies(fl, bases[i], plain, fg);
    if (i === 0) { buildPorches(fl, bases[i], f, plain, fg); buildAwnings(fl, bases[i], plain, fg); }
    if (v.items) for (const it of fl.items) buildItem(it, bases[i], m, fg);
    if (bld.topSlab && i === topWalls && !v.cut) buildSlab(fl, fl, bases[i] + fl.height, plain, fg, undefined, bld.slabT);
  }
  // eğimli arsada duvar altında açıkta kalan beton cokol
  {
    const hf = terrainFn(f);
    const fl0 = f.floors[firstWalls];
    if (hf && fl0 && firstWalls >= lo && firstWalls <= hi && (!staged || R("walls", firstWalls))) {
      const pg = new THREE.Group();
      pg.userData = { floor: firstWalls };
      for (const w of fl0.walls) {
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
        const dep0 = -Math.min(hf(w.a.x, w.a.y), hf(w.b.x, w.b.y), hf((w.a.x + w.b.x) / 2, (w.a.y + w.b.y) / 2)) + 0.3;
        if (dep0 <= 0.31 || L < 0.01) continue;
        const dep = dep0 + bases[firstWalls];
        const me = new THREE.Mesh(new THREE.BoxGeometry(L, dep, w.t + 0.02), plain.concrete);
        me.position.set((w.a.x + w.b.x) / 2, -dep / 2 + bases[firstWalls], (w.a.y + w.b.y) / 2);
        me.rotation.y = -Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
        me.castShadow = true;
        me.receiveShadow = true;
        pg.add(me);
      }
      house.add(pg);
    }
  }
  // çatı: yalnızca en üst katlar gösteriliyorsa ve kesit kapalıysa
  const roofShown = v.roof && f.roof.kind !== "none" && R("roof") && !v.cut && v.sec !== "h" && topWalls >= 0 && hi >= topWalls && lo <= topWalls;
  if (roofShown) {
    const rg = new THREE.Group();
    rg.userData = { floor: topWalls };
    buildRoof(f, bases[topWalls] + f.floors[topWalls].height, plain, rg);
    house.add(rg);
  }
  if (v.sec !== "none" && secPlane) applySection(house, secPlane);
  buildGround(f, ground);
  if (staged && firstWalls >= 0 && R("dig") && !R("cols", firstWalls)) {
    // temel aşamalarında zemini yarı saydam yap: toprağın altındaki beton görünsün
    const gm0 = ground.children[0] as THREE.Mesh | undefined;
    if (gm0 && gm0.isMesh) {
      const mt = (gm0.material as THREE.Material).clone();
      mt.transparent = true;
      mt.opacity = 0.42;
      mt.depthWrite = false;
      gm0.material = mt;
    }
  }
  if (!envReuse) buildEnv(f.env.objs, env, terrainFn(f));
  return { house, ground, env, roofShown, cutPlane };
}

/** Gece: pencereler içeriden sıcak ışıkla parlar */
export function setNight(root: THREE.Object3D, night: number) {
  root.traverse((o) => {
    if (o.userData.lampGlow) { const gm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; gm.emissiveIntensity = night > 0.05 ? 0.4 + 2.4 * night : 0; return; }
    if (o.userData.lampLight) { (o as THREE.PointLight).intensity = night > 0.05 ? 30 * night : 0; return; }
    if (!o.userData.glass) return;
    const mt = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
    mt.emissive.set("#ffc27a");
    mt.emissiveIntensity = night > 0.05 ? 0.25 + 1.6 * night : 0;
    mt.opacity = 0.32 + 0.55 * night;
  });
}

/** Sahnedeki tüm geometri ve malzemeleri serbest bırak */
export function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.userData?.origMat) (mesh.userData.origMat as THREE.Material).dispose();
    const mt = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (!mt) return;
    for (const x of Array.isArray(mt) ? mt : [mt]) if (!x.userData?.shared && ![...matCache.values()].includes(x as THREE.MeshStandardMaterial)) x.dispose();
  });
}

/** Toplam yükseklik (zemin → mahya) */
export function totalHeight(f: FullData) {
  const bases = floorBases(f);
  let topWalls = -1;
  f.floors.forEach((fl, i) => fl.walls.length && (topWalls = i));
  if (topWalls < 0) return 0;
  const ri = roofInfo(f);
  const wallTop = bases[topWalls] + f.floors[topWalls].height;
  return wallTop + (f.roof.kind === "none" ? 0 : ri && f.roof.kind !== "flat" ? ri.ridgeHeight : 0.25);
}

/** Kamera ile ev arasında kalan ağaçları saydamlaştır (ev ağacın arkasında kaybolmasın).
 *  Kameradan evin tabanına uzanan koni (ev yarıçapı R) ağacın tepesiyle kesişiyorsa ağaç saydam olur. */
export function fadeOccluders(root: THREE.Object3D | null, cam: THREE.Vector3, house: THREE.Box3 | null, on = true) {
  if (!root) return;
  const wp = new THREE.Vector3();
  const ok = on && !!house && !house.isEmpty();
  const hc = ok ? house!.getCenter(new THREE.Vector3()) : new THREE.Vector3();
  const R = ok ? Math.max(house!.max.x - house!.min.x, house!.max.z - house!.min.z) / 2 : 0;
  const baseY = ok ? house!.min.y : 0;
  const dx = hc.x - cam.x, dz = hc.z - cam.z;
  const L2 = dx * dx + dz * dz;
  // ağaç listesi bir kez çıkarılır (her karede tüm sahneyi gezmeyelim)
  let list = root.userData.foliageList as THREE.Object3D[] | undefined;
  if (!list) {
    list = [];
    root.traverse((g) => {
      if (g.userData.foliage) list!.push(g);
    });
    root.userData.foliageList = list;
  }
  list.forEach((g) => {
    const f = g.userData.foliage as { r: number; top: number };
    let hide = false;
    if (ok && L2 > 4) {
      g.getWorldPosition(wp);
      const t = ((wp.x - cam.x) * dx + (wp.z - cam.z) * dz) / L2;
      if (t > 0 && t < 1) {
        const dist = Math.hypot(wp.x - (cam.x + dx * t), wp.z - (cam.z + dz * t));
        const lineY = cam.y + (baseY - cam.y) * t; // evin tabanına giden en alçak bakış
        hide = dist < f.r * 0.8 + R * t && lineY < wp.y + f.top;
      }
    }
    if (g.userData.faded === hide) return;
    g.userData.faded = hide;
    // malzemeyi değiştirmek yerine ortak tek bir "hayalet" malzemeyle takas: gölgelendirici yeniden derlenmez
    g.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (hide) {
        const mat = mesh.material as THREE.Material | undefined;
        if (!mat || !mat.userData?.leaf) return;
        mesh.userData.origMat = mat;
        mesh.material = ghostLeaf();
      } else if (mesh.userData.origMat) {
        mesh.material = mesh.userData.origMat;
        delete mesh.userData.origMat;
      }
    });
  });
}
let _ghost: THREE.MeshStandardMaterial | null = null;
function ghostLeaf() {
  if (!_ghost) {
    _ghost = new THREE.MeshStandardMaterial({ color: "#7fae5a", roughness: 0.95, vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false });
    _ghost.userData.shared = true; // disposeTree silmesin
  }
  return _ghost;
}

/** Bir nesnenin parçalarını malzemeye göre birleştirir: çizim çağrısı sayısı düşer (kasmayı azaltır).
 *  Nesnenin kendi grubu (seçme, taşıma, ağaç saydamlaşması) aynen kalır. */
export function mergeByMaterial(root: THREE.Group) {
  if ((globalThis as unknown as { __nomerge?: boolean }).__nomerge) return;
  root.updateMatrix();
  const inv = new THREE.Matrix4();
  const groups = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; geos: THREE.BufferGeometry[]; src: THREE.Mesh[] }>();
  const walk = (o: THREE.Object3D, acc: THREE.Matrix4) => {
    o.children.forEach((c) => {
      c.updateMatrix();
      const m = acc.clone().multiply(c.matrix);
      const mesh = c as THREE.Mesh;
      if (mesh.isMesh && !Array.isArray(mesh.material) && !c.userData.pick && !(mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh && mesh.geometry.attributes.position) {
        const k = mesh.material.uuid + "|" + (mesh.castShadow ? 1 : 0) + (mesh.receiveShadow ? 1 : 0);
        let gr = groups.get(k);
        if (!gr) groups.set(k, (gr = { mat: mesh.material, cast: mesh.castShadow, recv: mesh.receiveShadow, geos: [], src: [] }));
        let ge = mesh.geometry.clone();
        if (ge.index) ge = ge.toNonIndexed();
        ge.applyMatrix4(m);
        gr.geos.push(ge);
        gr.src.push(mesh);
      } else if (c.children.length) walk(c, m);
    });
  };
  inv.identity();
  walk(root, inv);
  groups.forEach((gr) => {
    if (gr.geos.length < 2) {
      gr.geos.forEach((q) => q.dispose());
      return;
    }
    // aynı öznitelikler (konum, normal, uv) olmalı
    const keep = ["position", "normal", "uv", "color"];
    gr.geos.forEach((q) => Object.keys(q.attributes).forEach((n) => keep.includes(n) || q.deleteAttribute(n)));
    if (gr.geos.some((q) => !q.attributes.uv)) {
      gr.geos.forEach((q) => {
        if (!q.attributes.uv) q.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
      });
    }
    if (gr.geos.some((q) => q.attributes.color) && gr.geos.some((q) => !q.attributes.color)) {
      gr.geos.forEach((q) => {
        if (!q.attributes.color) q.setAttribute("color", new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3).fill(1), 3));
      });
    }
    if (gr.geos.some((q) => !q.attributes.normal)) {
      gr.geos.forEach((q) => !q.attributes.normal && q.computeVertexNormals());
    }
    const mg = mergeGeometries(gr.geos);
    gr.geos.forEach((q) => q.dispose());
    if (!mg) return;
    gr.src.forEach((mm) => {
      mm.parent?.remove(mm);
      mm.geometry.dispose();
    });
    const nm = new THREE.Mesh(mg, gr.mat);
    nm.castShadow = gr.cast;
    nm.receiveShadow = gr.recv;
    root.add(nm);
  });
}
