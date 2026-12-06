import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { getProject, saveProject } from "@/lib/store";
import { uid, type FamilyVote } from "@/lib/types";

/* Aile görüşleri: evin çizimine dokunmadan ekle/sil (aynı anda düzenleyenin işini bozmaz). */
type Ctx = { params: Promise<{ id: string }> };
const no = () => NextResponse.json({ error: "yetkisiz" }, { status: 401 });

export async function POST(req: Request, { params }: Ctx) {
  if (!(await isAuthed())) return no();
  const p = await getProject((await params).id);
  if (!p) return NextResponse.json({ error: "bulunamadı" }, { status: 404 });
  const b = (await req.json().catch(() => null)) as Partial<FamilyVote> | null;
  const who = String(b?.who ?? "").trim().slice(0, 40);
  if (!who) return NextResponse.json({ error: "ad gerekli" }, { status: 400 });
  const v: FamilyVote = { id: uid(), who, score: Math.max(1, Math.min(5, Math.round(Number(b?.score) || 3))), note: String(b?.note ?? "").trim().slice(0, 300) };
  const votes = [...(p.data?.family?.votes ?? []), v].slice(-200);
  await saveProject({ ...p, data: { ...p.data, family: { votes } } });
  return NextResponse.json({ votes });
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!(await isAuthed())) return no();
  const p = await getProject((await params).id);
  if (!p) return NextResponse.json({ error: "bulunamadı" }, { status: 404 });
  const vid = new URL(req.url).searchParams.get("vid");
  const votes = (p.data?.family?.votes ?? []).filter((q) => q.id !== vid);
  await saveProject({ ...p, data: { ...p.data, family: { votes } } });
  return NextResponse.json({ votes });
}
