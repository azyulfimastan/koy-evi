import type { EnvKind, EnvObj, Sun } from "./types";
import { CAR, GAR, carSlots, customGarageOpen, garageKindOf, isCustomGarage } from "./outb";
import { fenceKeyOf, gateKeyOf, gateOpen, isGate, zoneKeyOf } from "./land";

export const ENV_KINDS: { kind: EnvKind; name: string; w: number; d: number; h: number; color: string }[] = [
  { kind: "tree", name: "Ağaç", w: 4, d: 4, h: 6, color: "#4f8a3a" },
  { kind: "pine", name: "Çam", w: 3, d: 3, h: 8, color: "#2f6b45" },
  { kind: "bush", name: "Çalı", w: 1.2, d: 1.2, h: 1, color: "#5b9a45" },
  { kind: "road", name: "Yol", w: 4, d: 20, h: 0.05, color: "#6a6a6a" },
  { kind: "building", name: "Komşu bina", w: 8, d: 10, h: 6, color: "#d8cdb8" },
  { kind: "fence", name: "Çit / duvar", w: 10, d: 0.2, h: 1.5, color: "#9a7b55" },
  { kind: "ground", name: "Zemin (peyzaj)", w: 4, d: 4, h: 0.05, color: "#b7ae98" },
  { kind: "lamp", name: "Bahçe lambası", w: 0.3, d: 0.3, h: 1.1, color: "#ffd9a0" },
  { kind: "car", name: "Araba (Honda City)", w: 4.41, d: 1.7, h: 1.47, color: "#8f98a3" },
];

export const envDefaults = (kind: EnvKind) => ENV_KINDS.find((k) => k.kind === kind)!;

export function newEnv(kind: EnvKind, x: number, y: number, id: string): EnvObj {
  const k = envDefaults(kind);
  return { id, kind, name: k.name, x, y, rot: 0, w: k.w, d: k.d, h: k.h, color: k.color };
}

export function drawEnv(g: CanvasRenderingContext2D, o: Pick<EnvObj, "kind" | "x" | "y" | "rot" | "w" | "d" | "color" | "name">, s: number, ox: number, oy: number, opt: { selected?: boolean; ghost?: boolean }) {
  g.save();
  g.translate(o.x * s + ox, o.y * s + oy);
  g.rotate((o.rot * Math.PI) / 180);
  g.scale(s, s);
  if (opt.ghost) g.globalAlpha = 0.5;
  g.lineWidth = (opt.selected ? 2.5 : 1.2) / s;
  g.strokeStyle = opt.selected ? "#d9822b" : "rgba(40,50,30,0.7)";
  const w = o.w;
  const d = o.d;
  if (o.kind === "tree" || o.kind === "bush") {
    g.fillStyle = o.color + "cc";
    g.beginPath();
    g.ellipse(0, 0, w / 2, d / 2, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = "#5a3d22";
    g.beginPath();
    g.arc(0, 0, Math.min(0.15, w * 0.08), 0, Math.PI * 2);
    g.fill();
  } else if (o.kind === "pine") {
    g.fillStyle = o.color + "cc";
    g.beginPath();
    g.ellipse(0, 0, w / 2, d / 2, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.lineWidth = 1 / s;
    g.strokeStyle = "rgba(0,0,0,0.35)";
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo((Math.cos(a) * w) / 2, (Math.sin(a) * d) / 2);
      g.stroke();
    }
  } else if (o.kind === "road") {
    g.fillStyle = o.color === "#9a948a" ? "#807b73" : o.color;
    g.fillRect(-w / 2, -d / 2, w, d);
    if (opt.selected) g.strokeRect(-w / 2, -d / 2, w, d);
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 2 / s;
    g.setLineDash([12 / s, 10 / s]);
    g.beginPath();
    if (d >= w) {
      g.moveTo(0, -d / 2);
      g.lineTo(0, d / 2);
    } else {
      g.moveTo(-w / 2, 0);
      g.lineTo(w / 2, 0);
    }
    g.stroke();
    g.setLineDash([]);
  } else if (o.kind === "car") {
    g.fillStyle = o.color;
    g.beginPath();
    g.roundRect(-w / 2, -d / 2, w, d, Math.min(0.35, d * 0.2));
    g.fill();
    g.stroke();
    g.fillStyle = "rgba(40,60,80,0.55)"; // ön ve arka cam
    g.fillRect(w * 0.12, -d * 0.38, w * 0.13, d * 0.76);
    g.fillRect(-w * 0.3, -d * 0.38, w * 0.1, d * 0.76);
    g.fillStyle = "rgba(0,0,0,0.25)"; // tavan
    g.fillRect(-w * 0.18, -d * 0.36, w * 0.3, d * 0.72);
    g.fillStyle = "#222"; // aynalar
    g.fillRect(w * 0.1, -d / 2 - 0.12, 0.16, 0.12);
    g.fillRect(w * 0.1, d / 2, 0.16, 0.12);
  } else if (o.kind === "ground") {
    const k = zoneKeyOf(o.name);
    g.fillStyle = o.color;
    g.fillRect(-w / 2, -d / 2, w, d);
    g.lineWidth = 1 / s;
    if (k === "ekim" || k === "domates" || k === "salata") {
      // sıra sıra yükseltilmiş tarlalar
      const along = w >= d, L = along ? d : w, n = Math.max(2, Math.floor(L / (k === "ekim" ? 0.8 : 1.0)));
      g.strokeStyle = k === "ekim" ? "rgba(255,255,255,0.35)" : k === "domates" ? "rgba(70,140,60,0.9)" : "rgba(110,190,70,0.95)";
      g.lineWidth = (k === "ekim" ? 1.5 : 3) / s;
      for (let i = 0; i < n; i++) { const t = -L / 2 + (i + 0.5) * (L / n); g.beginPath(); if (along) { g.moveTo(-w / 2 + 0.2, t); g.lineTo(w / 2 - 0.2, t); } else { g.moveTo(t, -d / 2 + 0.2); g.lineTo(t, d / 2 - 0.2); } g.stroke(); }
      if (k === "domates") { g.fillStyle = "#d6402d"; for (let i = 0; i < n; i++) { const t = -L / 2 + (i + 0.5) * (L / n); for (let j = 0; j < 4; j++) { const q = -(along ? w : d) / 2 + 0.6 + j * ((along ? w : d) - 1.2) / 3; g.beginPath(); g.arc(along ? q : t, along ? t : q, 0.12, 0, Math.PI * 2); g.fill(); } } }
    } else if (k === "tas") {
      g.strokeStyle = "rgba(90,80,60,0.55)";
      g.lineWidth = 1 / s;
      for (let x = -w / 2; x < w / 2; x += 0.45) { g.beginPath(); g.moveTo(x, -d / 2); g.lineTo(x, d / 2); g.stroke(); }
      for (let y = -d / 2; y < d / 2; y += 0.45) { g.beginPath(); g.moveTo(-w / 2, y); g.lineTo(w / 2, y); g.stroke(); }
    }
    g.strokeStyle = opt.selected ? "#d9822b" : "rgba(40,50,30,0.55)";
    g.lineWidth = (opt.selected ? 2.5 : 1.2) / s;
    g.strokeRect(-w / 2, -d / 2, w, d);
  } else if (o.kind === "lamp") {
    g.fillStyle = "rgba(255,217,160,0.35)";
    g.beginPath(); g.arc(0, 0, 0.9, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffcf6a";
    g.strokeStyle = "#7a5a1a";
    g.beginPath(); g.arc(0, 0, 0.22, 0, Math.PI * 2); g.fill(); g.stroke();
  } else if (o.kind === "fence" && isGate(o) && gateKeyOf(o.name) !== "normal") {
    const gk = gateKeyOf(o.name), op = gateOpen(o.name);
    g.fillStyle = "#a8a8a2"; g.fillRect(-w / 2, -0.2, 0.4, 0.4); g.fillRect(w / 2 - 0.4, -0.2, 0.4, 0.4);
    g.strokeStyle = "#33373b"; g.lineWidth = Math.max(2 / s, 0.07);
    const LW = w - 0.8;
    g.beginPath();
    if (gk === "surgulu") { const x0 = op ? LW / 2 - 0.1 : -LW / 2; g.moveTo(x0, op ? 0.3 : 0); g.lineTo(x0 + LW, op ? 0.3 : 0); if (op) g.setLineDash([4 / s, 3 / s]); }
    else if (!op) { g.moveTo(-LW / 2, 0); g.lineTo(LW / 2, 0); }
    else { g.moveTo(-LW / 2, 0); g.lineTo(-LW / 2, LW / 2); g.moveTo(LW / 2, 0); g.lineTo(LW / 2, LW / 2); }
    g.stroke(); g.setLineDash([]);
    g.fillStyle = "#ff9a1a"; g.beginPath(); g.arc(-w / 2 + 0.2, 0, 0.1, 0, Math.PI * 2); g.fill();
  } else if (o.kind === "fence" && fenceKeyOf(o.name)) {
    const fk = fenceKeyOf(o.name)!, th = Math.max(d, 0.12);
    if (fk === "cali") { g.fillStyle = "#4e8c3f"; g.fillRect(-w / 2, -th, w, th * 2); g.strokeStyle = "rgba(30,70,30,0.8)"; g.strokeRect(-w / 2, -th, w, th * 2); }
    else if (fk === "tas") { g.fillStyle = "#b5afa0"; g.fillRect(-w / 2, -th / 2, w, th); g.strokeStyle = "rgba(70,65,55,0.9)"; g.strokeRect(-w / 2, -th / 2, w, th); }
    else if (fk === "demir") { g.fillStyle = "#2f3338"; g.fillRect(-w / 2, -0.05, w, 0.1); for (let x = -w / 2; x <= w / 2; x += 0.4) g.fillRect(x - 0.03, -0.14, 0.06, 0.28); }
    else if (fk === "lama") { g.fillStyle = "#a8a8a2"; g.fillRect(-w / 2, -0.17, w, 0.34); g.fillStyle = "#33373b"; g.fillRect(-w / 2, -0.05, w, 0.1); g.fillStyle = "#8d8d87"; const n = Math.max(1, Math.round(w / 3)); for (let i = 0; i <= n; i++) g.fillRect(-w / 2 + (i * w) / n - 0.22, -0.22, 0.44, 0.44); }
    else if (fk === "kafes") { g.fillStyle = "#b5afa0"; g.fillRect(-w / 2, -0.15, w, 0.3); g.fillStyle = "#25282c"; g.fillRect(-w / 2, -0.04, w, 0.08); const n = Math.max(1, Math.round(w / 2.5)); for (let i = 0; i <= n; i++) g.fillRect(-w / 2 + (i * w) / n - 0.1, -0.17, 0.2, 0.34); }
    else if (fk === "panel") { g.fillStyle = "rgba(44,107,58,0.35)"; g.fillRect(-w / 2, -0.06, w, 0.12); g.strokeStyle = "#2c6b3a"; g.lineWidth = 2 / s; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); g.stroke(); g.fillStyle = "#1f5a2c"; const n = Math.max(1, Math.round(w / 2.5)); for (let i = 0; i <= n; i++) g.fillRect(-w / 2 + (i * w) / n - 0.07, -0.12, 0.14, 0.24); }
    else if (fk === "tel") { g.strokeStyle = "#7d8791"; g.setLineDash([3 / s, 2 / s]); g.lineWidth = 2 / s; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); g.stroke(); g.setLineDash([]); g.fillStyle = "#555"; for (let x = -w / 2; x <= w / 2 + 0.01; x += 2.5) g.fillRect(x - 0.06, -0.1, 0.12, 0.2); }
    else { g.fillStyle = o.color; g.fillRect(-w / 2, -th / 2, w, th); g.strokeStyle = "rgba(60,40,20,0.9)"; g.strokeRect(-w / 2, -th / 2, w, th); }
  } else if (isCustomGarage(o)) {
    // özel garaj planı: duvarlar + ön yüzde çelik kepenk
    const T = 0.2, dw = Math.max(1.6, Math.min(w - 0.9, 5.2));
    g.fillStyle = "#ece7da"; g.fillRect(-w / 2, -d / 2, w, d);
    g.fillStyle = "#6b6455";
    g.fillRect(-w / 2, -d / 2, w, T); g.fillRect(-w / 2, -d / 2, T, d); g.fillRect(w / 2 - T, -d / 2, T, d);
    g.fillRect(-w / 2, d / 2 - T, (w - dw) / 2, T); g.fillRect(dw / 2, d / 2 - T, (w - dw) / 2, T);
    g.strokeStyle = "#5d646b"; g.lineWidth = Math.max(2.5 / s, 0.08); g.setLineDash(customGarageOpen(o.name) ? [5 / s, 4 / s] : []);
    g.beginPath(); g.moveTo(-dw / 2, d / 2 - T / 2); g.lineTo(dw / 2, d / 2 - T / 2); g.stroke(); g.setLineDash([]);
    g.strokeStyle = opt.selected ? "#d9822b" : "rgba(40,50,30,0.55)"; g.lineWidth = (opt.selected ? 2.5 : 1.2) / s;
    g.strokeRect(-w / 2, -d / 2, w, d);
  } else if (o.kind === "building" && /^Garaj/.test(o.name)) {
    // garaj planı: dış kabuk, araba yerleri, kapı açıklıkları, alet panosu ve lastik/raf şeritleri
    const k = garageKindOf(o.name) ?? "g1";
    const T = GAR.T;
    g.fillStyle = "#ece7da";
    g.fillRect(-w / 2, -d / 2, w, d);
    g.fillStyle = "#6b6455";
    g.fillRect(-w / 2, -d / 2, w, T); // arka duvar
    g.fillRect(-w / 2, -d / 2, T, d); // sol duvar
    g.fillRect(w / 2 - T, -d / 2, T, d); // sağ duvar
    const slots = carSlots(k);
    // ön duvar: araç eksenlerinde 2,5 m kapı açıklığı
    g.fillRect(-w / 2, d / 2 - T, w, T);
    g.fillStyle = "#ece7da";
    for (const c of slots) g.fillRect(c.x - GAR.door / 2, d / 2 - T - 0.01, GAR.door, T + 0.02);
    if (k === "g2w") { g.fillStyle = "#6b6455"; g.fillRect((slots[0].x + slots[1].x) / 2 - T / 2, -d / 2, T, d - T); }
    // alet panosu (sol) ve raf/lastik (arka) şeritleri
    g.fillStyle = "rgba(217,130,43,0.35)";
    g.fillRect(-w / 2 + T, -d / 2 + T, GAR.tool, d - 2 * T);
    g.fillStyle = "rgba(60,120,200,0.30)";
    g.fillRect(-w / 2 + T + GAR.tool, -d / 2 + T, w - 2 * T - GAR.tool, GAR.back);
    for (let i = 0; i < 4; i++) { g.fillStyle = "#333"; g.beginPath(); g.arc(w / 2 - T - 0.45 - i * 0.7, -d / 2 + T + 0.3, 0.3, 0, Math.PI * 2); g.fill(); } // yedek lastikler
    // arabalar
    for (const c of slots) {
      g.save();
      g.translate(c.x, c.y);
      g.rotate(Math.PI / 2);
      g.fillStyle = "rgba(143,152,163,0.9)";
      g.beginPath();
      g.roundRect(-CAR.L / 2, -CAR.W / 2, CAR.L, CAR.W, 0.3);
      g.fill();
      g.lineWidth = 1 / s;
      g.stroke();
      g.restore();
      // kapı açma payı (her iki yanda 0,95 m)
      g.strokeStyle = "rgba(60,160,80,0.8)";
      g.setLineDash([4 / s, 3 / s]);
      g.strokeRect(c.x - CAR.W / 2 - GAR.side, c.y - CAR.L / 2, CAR.W + 2 * GAR.side, CAR.L);
      g.setLineDash([]);
      g.strokeStyle = opt.selected ? "#d9822b" : "rgba(40,50,30,0.7)";
    }
    g.lineWidth = (opt.selected ? 2.5 : 1.2) / s;
    g.strokeRect(-w / 2, -d / 2, w, d);
  } else if (o.kind === "building") {
    g.fillStyle = "#c9c2b4";
    g.fillRect(-w / 2, -d / 2, w, d);
    g.strokeStyle = opt.selected ? "#d9822b" : "#6b6455";
    g.strokeRect(-w / 2, -d / 2, w, d);
    g.lineWidth = 1 / s;
    g.strokeStyle = "rgba(0,0,0,0.25)";
    g.beginPath();
    if (w >= d) {
      g.moveTo(-w / 2, 0);
      g.lineTo(w / 2, 0);
    } else {
      g.moveTo(0, -d / 2);
      g.lineTo(0, d / 2);
    }
    g.stroke();
  } else {
    g.fillStyle = o.color;
    g.fillRect(-w / 2, -d / 2, w, Math.max(d, 0.12));
    g.strokeRect(-w / 2, -d / 2, w, Math.max(d, 0.12));
  }
  g.restore();
  if (!opt.ghost && (o.kind === "building" || o.kind === "road") && Math.min(w, d) * s > 40) {
    g.font = "11px system-ui";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = o.kind === "road" ? "#fff" : "#3a362d";
    g.fillText(o.name, o.x * s + ox, o.y * s + oy);
  }
}

const rad = (d: number) => (d * Math.PI) / 180;

/** Güneşin yüksekliği ve yönü (kuzeyden saat yönünde, derece). Basit astronomik hesap. */
export function sunPos(sun: Sun) {
  const mid = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349][Math.max(0, Math.min(11, Math.round(sun.month) - 1))];
  const decl = 23.44 * Math.sin(rad((360 / 365) * (284 + mid)));
  const H = 15 * (sun.hour - 12);
  const sinAlt = Math.sin(rad(sun.lat)) * Math.sin(rad(decl)) + Math.cos(rad(sun.lat)) * Math.cos(rad(decl)) * Math.cos(rad(H));
  const alt = (Math.asin(Math.max(-1, Math.min(1, sinAlt))) * 180) / Math.PI;
  const cosAz = (Math.sin(rad(decl)) - sinAlt * Math.sin(rad(sun.lat))) / (Math.cos(rad(alt)) * Math.cos(rad(sun.lat)) || 1e-9);
  let az = (Math.acos(Math.max(-1, Math.min(1, cosAz))) * 180) / Math.PI;
  if (H > 0) az = 360 - az;
  return { alt, az };
}

/** Güneşe doğru yön vektörü: plan x, plan y (aşağı), yukarı (y3d) */
export function sunDir(sun: Sun) {
  const { alt, az } = sunPos(sun);
  const n = rad(sun.north);
  // plan'da kuzey: (sin n, -cos n), doğu: (cos n, sin n)
  const e = { x: Math.cos(n), y: Math.sin(n) };
  const no = { x: Math.sin(n), y: -Math.cos(n) };
  const hx = e.x * Math.sin(rad(az)) + no.x * Math.cos(rad(az));
  const hy = e.y * Math.sin(rad(az)) + no.y * Math.cos(rad(az));
  const c = Math.cos(rad(alt));
  return { x: hx * c, y: Math.sin(rad(alt)), z: hy * c, alt, az };
}

export const COMPASS = ["K", "KD", "D", "GD", "G", "GB", "B", "KB"];
export const compassName = (az: number) => COMPASS[Math.round((((az % 360) + 360) % 360) / 45) % 8];
export const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
