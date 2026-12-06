import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { deleteProject, getProject, maybeSnapshot, saveProject } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };
const no = () => NextResponse.json({ error: "yetkisiz" }, { status: 401 });

export async function GET(req: Request, { params }: Ctx) {
  if (!(await isAuthed())) return no();
  const p = await getProject((await params).id);
  if (!p) return NextResponse.json({ error: "bulunamadı" }, { status: 404 });
  // ?meta=1 → sadece "kim, ne zaman değiştirdi" (aile çakışma kontrolü için hafif cevap)
  if (new URL(req.url).searchParams.get("meta")) return NextResponse.json({ updatedAt: p.updatedAt, by: p.by ?? "" });
  return NextResponse.json(p);
}

export async function PUT(req: Request, { params }: Ctx) {
  if (!(await isAuthed())) return no();
  const id = (await params).id;
  const cur = await getProject(id);
  if (!cur) return NextResponse.json({ error: "bulunamadı" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as (Partial<typeof cur> & { base?: number; force?: boolean }) | null;
  if (!body) return NextResponse.json({ error: "hatalı veri" }, { status: 400 });
  const by = typeof body.by === "string" ? body.by.trim().slice(0, 30) : "";
  const hasData = !!body.data || typeof body.name === "string";
  // aynı evi başka biri (veya başka cihaz) bu arada kaydettiyse üzerine yazma; istemci karar versin
  if (body.data && typeof body.base === "number" && cur.updatedAt > body.base && !body.force) {
    return NextResponse.json({ error: "çakışma", updatedAt: cur.updatedAt, by: cur.by ?? "" }, { status: 409 });
  }
  // değişiklikten önceki hâli belli aralıklarla sürüm olarak sakla (üzerine yazmada her zaman)
  const lastSnap = body.data ? await maybeSnapshot(cur, !!body.force).catch(() => cur.lastSnap) : cur.lastSnap;
  const data = body.data
    ? // aile görüşleri ayrı uçtan yönetilir; editörün eski kopyası onları silmesin
      { ...body.data, family: cur.data?.family ?? body.data.family }
    : cur.data;
  const next = {
    ...cur,
    lastSnap,
    name: typeof body.name === "string" ? body.name.trim().slice(0, 80) || cur.name : cur.name,
    data,
    thumb: typeof body.thumb === "string" && body.thumb.startsWith("data:image/") && body.thumb.length < 300000 ? body.thumb : cur.thumb,
    by: hasData ? by || cur.by : cur.by,
    // sadece küçük resim gelirse "değiştirildi" sayılmaz (çakışma yaratmasın)
    updatedAt: hasData ? Date.now() : cur.updatedAt,
  };
  await saveProject(next);
  return NextResponse.json({ ok: true, updatedAt: next.updatedAt });
}

export async function DELETE(_: Request, { params }: Ctx) {
  if (!(await isAuthed())) return no();
  await deleteProject((await params).id);
  return NextResponse.json({ ok: true });
}
