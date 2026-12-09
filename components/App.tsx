"use client";
import { useEffect, useState } from "react";
import Login from "./Login";
import ProjectList from "./ProjectList";
import Editor from "./Editor";

export const VERSION = "v3.90";

export default function App() {
  const [auth, setAuth] = useState<null | boolean>(null);
  const [openId, setOpenId] = useState<string | null>(null);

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
  if (openId) return <Editor id={openId} onBack={() => open(null)} />;
  return (
    <ProjectList
      onOpen={open}
      onLogout={async () => {
        await fetch("/api/logout", { method: "POST" });
        open(null);
        setAuth(false);
      }}
    />
  );
}
