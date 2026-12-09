"use client";
import { useEffect, useState } from "react";
import Login from "./Login";
import ProjectList from "./ProjectList";
import Editor from "./Editor";
import Wizard, { loadWizResume, type WizResume } from "./Wizard";
import { rupcaFinish } from "./NewHouse";
import { installLocalFallback } from "@/lib/localApi";

installLocalFallback(); // alt bileşenlerin ilk isteğinden önce kurulur

export const VERSION = "v4.17";

export default function App() {
  const [auth, setAuth] = useState<null | boolean>(null);
  const [yerel, setYerel] = useState(false);
  useEffect(() => { const f = () => setYerel(true); window.addEventListener("yerel-mod", f); return () => window.removeEventListener("yerel-mod", f); }, []);
  const [openId, setOpenId] = useState<string | null>(null);
  /** editörden "Sihirbaza dön": kayıtlı sihirbaz durumu */
  const [wiz, setWiz] = useState<WizResume | null>(null);

  // Esc: en üstteki pencereyi kapat (✕'ye basmaya gerek yok). Büyük çalışma ekranları (sihirbaz) hariç.
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      window.setTimeout(() => {
        if (e.defaultPrevented) return;
        const ds = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter((d) => !d.closest(".wiz") && d.getClientRects().length > 0);
        const d = ds[ds.length - 1];
        if (!d) return;
        const bs = [...d.querySelectorAll<HTMLButtonElement>("button")];
        const close = bs.find((b) => b.getAttribute("aria-label") === "Kapat") ?? bs.find((b) => /^(✕|×|Kapat|✕ Kapat|İptal|Vazgeç)$/.test(b.textContent?.trim() ?? ""));
        close?.click();
      }, 0);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, []);
  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then((j) => setAuth(!!j.ok))
      .catch(() => setAuth(false));
    const saved = sessionStorage.getItem("kte_open");
    if (saved) setOpenId(saved);
  }, []);

  const open = (id: string | null) => {
    setOpenId(id);
    if (id) sessionStorage.setItem("kte_open", id);
    else sessionStorage.removeItem("kte_open");
  };

  if (auth === null) return <div className="center muted">Yükleniyor…</div>;
  if (!auth) return <Login onDone={() => setAuth(true)} />;
  if (openId && wiz)
    return (
      <Wizard
        onClose={() => setWiz(null)}
        onCreated={() => setWiz(null)}
        embed={{
          name: wiz.name, plot: wiz.plot, resume: wiz.saved, projectId: openId, onBack: () => setWiz(null),
          finish: wiz.plot.rupca ? rupcaFinish(!!wiz.plot.tri) : undefined,
        }}
      />
    );
  if (openId) return <Editor id={openId} onBack={() => open(null)} onWizard={loadWizResume(openId) ? () => setWiz(loadWizResume(openId)) : undefined} />;
  return (
    <>
      <ProjectList
        onOpen={open}
        onLogout={async () => {
          await fetch("/api/logout", { method: "POST" });
          open(null);
          setAuth(false);
        }}
      />
      {yerel && <div className="yerelbar" role="status">📱 Sunucudaki kayıt deposu şu an kullanılamıyor (kota doldu). Yeni evlerin bu cihazda saklanıyor; başka cihazda görünmez. Depo açılınca eski evler de geri gelir.</div>}
    </>
  );
}
