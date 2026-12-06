"use client";
import { useState } from "react";
import type { FamilyVote } from "@/lib/types";
import { getWho, setWho } from "@/lib/who";

/** Aile görüşleri (ad, puan, not): evin çizimine dokunmadan ayrı kaydedilir. */
export default function FamilyVotes({ id, votes, onVotes }: { id: string; votes: FamilyVote[]; onVotes: (v: FamilyVote[]) => void }) {
  const [who, setW] = useState(() => getWho());
  const [score, setScore] = useState(4);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function call(method: "POST" | "DELETE", body?: object, vid?: string) {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch(`/api/projects/${id}/votes${vid ? "?vid=" + encodeURIComponent(vid) : ""}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      if (!r.ok) throw new Error();
      onVotes(((await r.json()) as { votes: FamilyVote[] }).votes);
      return true;
    } catch {
      setErr("Kaydedilemedi, tekrar dene.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fvotes">
      {votes.length === 0 && <p className="muted small">Henüz görüş yok. Adını, puanını ve notunu yaz (ör. “mutfak büyük olsun”).</p>}
      {votes.map((v) => (
        <div className="vote" key={v.id}>
          <b>{v.who}</b> <span className="stars">{"★".repeat(v.score)}{"☆".repeat(5 - v.score)}</span>
          {v.note && <div className="muted small">{v.note}</div>}
          <button className="ghost noprint" disabled={busy} onClick={() => call("DELETE", undefined, v.id)} aria-label={v.who + " görüşünü sil"}>✕</button>
        </div>
      ))}
      <form
        className="voteform noprint"
        onSubmit={async (e) => {
          e.preventDefault();
          const w = who.trim();
          if (!w) return;
          if (await call("POST", { who: w, score, note: note.trim() })) {
            if (!getWho()) setWho(w);
            setNote("");
          }
        }}
      >
        <input placeholder="Adın (ör. Anne)" value={who} onChange={(e) => setW(e.target.value)} maxLength={40} aria-label="Adın" />
        <select value={score} onChange={(e) => setScore(+e.target.value)} aria-label="Puan">
          {[5, 4, 3, 2, 1].map((n) => (<option key={n} value={n}>{"★".repeat(n)} ({n})</option>))}
        </select>
        <input placeholder="Not (isteğe bağlı)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label="Not" />
        <button className="go" disabled={busy || !who.trim()}>+ Görüş ekle</button>
      </form>
      {err && <p className="err small">{err}</p>}
    </div>
  );
}
