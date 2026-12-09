"use client";
import { useMemo, useState } from "react";
import type { FullData } from "@/lib/types";
import { shoppingList } from "@/lib/shopping";
import { CATALOG_DATE } from "@/lib/catalog";

const tl = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 0 }) + " TL";
const tl2 = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " TL";

/** 🛒 Eşyaları görüntüle: oda oda gerçek ürün, model, ölçü, fiyat, fotoğraf (Arçelik, İstikbal, Koçtaş) */
export default function ShopPanel({ full, onClose }: { full: FullData; onClose: () => void }) {
  const sh = useMemo(() => shoppingList(full), [full]);
  const [open, setOpen] = useState<string | null>(null);
  const key = (r: { floor: string; room: string }, i: number) => `${r.floor}|${r.room}|${i}`;
  return (
    <div className="modal" role="dialog" aria-label="Eşyaları görüntüle" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mcard shopcard">
        <div className="mhead"><b>🛒 Eşyaları görüntüle</b><button className="ghost" onClick={onClose} aria-label="Kapat">✕</button></div>
        <p className="shopnote">Gerçek ürünler: beyaz eşya/elektronik <b>Arçelik</b>, mobilya <b>İstikbal</b>, banyo gereci, kapı, parke, fayans <b>Koçtaş</b>. Fiyatlar {CATALOG_DATE} tarihli site fiyatıdır, değişebilir. Fotoğraf ve ölçüler ürün sayfasından alındı.</p>
        <div className="shoptot"><span>{sh.rooms.length} oda · {sh.itemCount} eşya</span><b>Toplam ≈ {tl(sh.total)}</b></div>
        {sh.itemCount === 0 && <div className="shopempty">Bu evde henüz eşya yok; aşağıda yalnız zemin kaplaması ve kapılar var. Eşyalar için <b>Eşyaları da yerleştir</b> kutusunu işaretle (hızlı ev) ya da 3D'de <b>Tüm evi eşyala</b> de.</div>}
        {sh.rooms.map((r, i) => {
          const k = key(r, i); const isOpen = open === k || (open === null && i === 0);
          return (
            <section key={k} className="shoproom">
              <button className="shophead" onClick={() => setOpen(isOpen ? "-" : k)} aria-expanded={isOpen}>
                <span>{isOpen ? "▾" : "▸"} <b>{r.room}</b> <small>{r.floor} · {r.area} m²</small></span><b>{tl(r.total)}</b>
              </button>
              {isOpen && <div className="shoplines">
                {r.lines.map((l, j) => (
                  <a key={j} className="shopline" href={l.url} target="_blank" rel="noreferrer noopener">
                    {l.img ? <img src={l.img} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }} /> : <span className="shopnoimg">📦</span>}
                    <span className="shopinfo">
                      <b>{l.label}</b>
                      <small>{l.brand} · {l.model}{l.dims ? ` · ${l.dims} cm` : ""}</small>
                      {l.note && <small>{l.note}</small>}
                    </span>
                    <span className="shopprice">{l.qty ? <>{l.qty > 1 ? `${l.qty} × ` : ""}{tl2(l.unit)}</> : <small>dahil</small>}</span>
                  </a>
                ))}
                {r.others.length > 0 && <div className="shopother">Katalog dışı (hazır ürün seçilmedi): {r.others.join(", ")}</div>}
              </div>}
            </section>
          );
        })}
        {sh.shared.length > 0 && <section className="shoproom">
          <div className="shophead static"><span><b>Kapılar ve pencereler</b> <small>tüm ev</small></span></div>
          <div className="shoplines">
            {sh.shared.map((l, j) => (
              <a key={j} className="shopline" href={l.url} target="_blank" rel="noreferrer noopener">
                {l.img ? <img src={l.img} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }} /> : <span className="shopnoimg">🪟</span>}
                <span className="shopinfo"><b>{l.label}</b>{l.model !== "—" && <small>{l.brand} · {l.model}{l.dims ? ` · ${l.dims} cm` : ""}</small>}</span>
                <span className="shopprice">{l.unit ? <>{l.qty > 1 ? `${l.qty} × ` : ""}{tl2(l.unit)}</> : <small>sipariş</small>}</span>
              </a>
            ))}
          </div>
        </section>}
        <p className="shopnote">Not: ürün ölçüleri sitelerdeki gerçek ölçüdür; programdaki 3D eşya boyutları yaklaşıktır. Yatak odası ve genç odası takımlarında gösterilen ölçü takımın ana parçasıdır.</p>
      </div>
    </div>
  );
}
