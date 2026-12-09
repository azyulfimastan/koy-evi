/* Yedek kayıt: sunucudaki depo (Vercel Blob) kota/askı nedeniyle çalışmazsa evler bu tarayıcıda (IndexedDB) saklanır.
   /api/projects ve /api/trash isteklerini araya girip aynı cevapları üretir. Sunucu düzelince yerel evler listede sunucudakilerle birlikte görünür. */
import { defaultFull, normalizeFull } from "./types";
import type { Project } from "./types";

const DB = "koyevi-yerel", ST = "projects", TR = "trash";
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbp) dbp = new Promise((res, rej) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => { q.result.createObjectStore(ST, { keyPath: "id" }); q.result.createObjectStore(TR, { keyPath: "id" }); };
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
  return dbp;
}
async function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => { const r = f(d.transaction(store, mode).objectStore(store)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
const all = (s: string) => tx<Project[]>(s, "readonly", (o) => o.getAll() as IDBRequest<Project[]>);
const one = (s: string, id: string) => tx<Project | undefined>(s, "readonly", (o) => o.get(id) as IDBRequest<Project | undefined>);
const put = (s: string, p: unknown) => tx(s, "readwrite", (o) => o.put(p));
const del = (s: string, id: string) => tx(s, "readwrite", (o) => o.delete(id));
const note = () => { try { window.dispatchEvent(new Event("yerel-mod")); } catch { /* yok say */ } };
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json", "X-Yerel": "1" } });
const meta = (p: Project) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, createdAt: p.createdAt, thumb: p.thumb, by: p.by ?? "", votes: p.data?.family?.votes?.length ?? 0, yerel: true });

export function localInstalled(): boolean { return typeof window !== "undefined" && !!(window as unknown as { __yerel?: boolean }).__yerel; }

export function installLocalFallback() {
  if (typeof window === "undefined" || localInstalled()) return;
  (window as unknown as { __yerel?: boolean }).__yerel = true;
  const real = window.fetch.bind(window);
  const bad = (r: Response) => r.status >= 500;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.pathname + input.search : input.url;
    const u = new URL(url, location.origin);
    const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
    if (!u.pathname.startsWith("/api/projects") && !u.pathname.startsWith("/api/trash")) return real(input, init);
    const parts = u.pathname.split("/").filter(Boolean); // api projects [id] [sub]
    const id = u.pathname.startsWith("/api/projects") ? parts[2] : undefined;
    const sub = parts[3];
    const body = async () => { try { return JSON.parse(typeof init?.body === "string" ? init.body : "null"); } catch { return null; } };
    const tryReal = async (): Promise<Response | null> => { try { const r = await real(input, init); return bad(r) ? null : r; } catch { return null; } };
    try {
      // ---- tek ev (yerelde varsa orada) ----
      if (id) {
        const loc = await one(ST, id);
        if (loc) {
          if (sub === "history") return json(method === "GET" ? [] : { ok: true });
          if (sub === "votes") return json(method === "GET" ? loc.data?.family?.votes ?? [] : { ok: true });
          if (method === "GET") return json(u.searchParams.get("meta") ? { updatedAt: loc.updatedAt, by: loc.by ?? "" } : loc);
          if (method === "DELETE") { await put(TR, { ...loc, deletedAt: Date.now() }); await del(ST, id); return json({ ok: true }); }
          if (method === "PUT") {
            const b = await body() as (Partial<Project> & { base?: number; force?: boolean }) | null;
            if (!b) return json({ error: "hatalı veri" }, 400);
            const hasData = !!b.data || typeof b.name === "string";
            const next: Project = { ...loc, name: typeof b.name === "string" ? b.name.trim().slice(0, 80) || loc.name : loc.name, data: b.data ? { ...normalizeFull(b.data), family: loc.data?.family ?? b.data.family } : loc.data, thumb: typeof b.thumb === "string" && b.thumb.startsWith("data:image/") ? b.thumb : loc.thumb, by: hasData ? (typeof b.by === "string" && b.by.trim() ? b.by.trim().slice(0, 30) : loc.by) : loc.by, updatedAt: hasData ? Date.now() : loc.updatedAt };
            await put(ST, next);
            return json({ ok: true, updatedAt: next.updatedAt });
          }
        }
        const r = await tryReal();
        return r ?? json({ error: "depo-askida" }, 503);
      }
      // ---- çöp kutusu ----
      if (u.pathname.startsWith("/api/trash")) {
        const r = await tryReal();
        const localTrash = await all(TR);
        if (method === "GET") {
          const srv = r && r.ok ? ((await r.json()) as unknown[]) : [];
          return json([...srv, ...localTrash.map((p) => ({ id: p.id, name: p.name, deletedAt: (p as Project & { deletedAt?: number }).deletedAt, thumb: p.thumb, yerel: true }))]);
        }
        const tid = (method === "DELETE" ? u.searchParams.get("id") : (await body())?.id) as string | null;
        const lt = tid ? await one(TR, tid) : undefined;
        if (lt) {
          if (method === "DELETE") await del(TR, lt.id);
          else { await put(ST, { ...lt, deletedAt: undefined }); await del(TR, lt.id); return json({ ok: true, id: lt.id }); }
          return json({ ok: true });
        }
        return r ?? json({ ok: true });
      }
      // ---- liste / yeni ev ----
      if (method === "GET") {
        const r = await tryReal();
        const srv = r && r.ok ? ((await r.json()) as ReturnType<typeof meta>[]) : [];
        const loc = (await all(ST)).map(meta);
        if (loc.length || !r) note();
        return json([...loc, ...srv].sort((a, b) => b.updatedAt - a.updatedAt));
      }
      if (method === "POST") {
        const r = await tryReal();
        if (r) return r;
        const b = (await body()) as { name?: string; data?: unknown; by?: string } | null;
        const now = Date.now();
        const p: Project = { id: crypto.randomUUID(), name: (b?.name ?? "").trim().slice(0, 80) || "Yeni ev", createdAt: now, updatedAt: now, data: b?.data && typeof b.data === "object" ? normalizeFull(b.data) : defaultFull(), by: typeof b?.by === "string" ? b.by.trim().slice(0, 30) : undefined };
        await put(ST, p); note();
        return json(p);
      }
    } catch { /* yerel depo da olmadıysa gerçek isteğe düş */ }
    return real(input, init);
  };
}
