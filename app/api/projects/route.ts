import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { listProjects, newProject, saveProject } from "@/lib/store";

export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "yetkisiz" }, { status: 401 });
  const all = await listProjects();
  return NextResponse.json(
    all.map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, createdAt: p.createdAt, thumb: p.thumb, by: p.by ?? "", votes: p.data?.family?.votes?.length ?? 0 }))
  );
}

export async function POST(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "yetkisiz" }, { status: 401 });
  const { name, data, by } = (await req.json().catch(() => ({}))) as { name?: string; data?: unknown; by?: string };
  // data: yedekten yükleme veya hazır şablon
  const p = newProject(name || "", data && typeof data === "object" ? data : undefined);
  if (typeof by === "string" && by.trim()) p.by = by.trim().slice(0, 30);
  try {
    await saveProject(p);
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: /suspended/i.test(m) ? "depo-askida" : "kayit-hatasi" }, { status: 503 });
  }
  return NextResponse.json(p);
}
