// place-reviews: busca as avaliações do Google (Place Details) das imobiliárias que são leads
// da organização e grava em public.imobiliarias.comentarios.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const MAX = 10; // por chamada, para proteger a cota diária do GetPlace

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  const key = Deno.env.get("GOOGLE_MAPS_KEY");
  if (!key) return json({ erro: "GOOGLE_MAPS_KEY não está nos secrets do projeto" }, 500);

  const url = Deno.env.get("SUPABASE_URL")!;
  const userDb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: u, error: uErr } = await userDb.auth.getUser();
  if (uErr || !u?.user) return json({ erro: "Faça login para buscar avaliações" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ erro: "Corpo da requisição inválido" }, 400); }
  const ids: string[] = Array.isArray(body?.ids) ? [...new Set(body.ids.map(String))] as string[] : [];
  if (!ids.length || ids.length > MAX) return json({ erro: `Envie de 1 a ${MAX} imobiliárias` }, 400);

  // Só imobiliárias que são leads da organização do usuário (RLS garante o filtro)
  const { data: ls, error: lErr } = await userDb.from("leads").select("imobiliaria_id").in("imobiliaria_id", ids);
  if (lErr) return json({ erro: "Banco: " + lErr.message }, 500);
  const permitidas = [...new Set((ls ?? []).map((l: any) => l.imobiliaria_id))];
  if (!permitidas.length) return json({ erro: "Nenhuma dessas imobiliárias é lead da sua organização" }, 403);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: imobs, error: iErr } = await admin.from("imobiliarias").select("id,place_id").in("id", permitidas);
  if (iErr) return json({ erro: "Banco: " + iErr.message }, 500);

  const atualizadas: { id: string; comentarios: unknown[] }[] = [];
  let falhas = 0, limite = false, ultimoErro: string | null = null;
  for (const im of imobs ?? []) {
    const r = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(im.place_id)}?languageCode=pt-BR&regionCode=BR`,
      { headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "reviews" } },
    );
    const j: any = await r.json().catch(() => ({}));
    if (r.status === 429) { limite = true; break; }
    if (!r.ok) { falhas++; ultimoErro = j?.error?.message ?? `status ${r.status}`; continue; }
    const comentarios = (j.reviews ?? []).map((v: any) => ({
      texto: v.text?.text ?? v.originalText?.text ?? "",
      nota: v.rating ?? null,
      autor: v.authorAttribution?.displayName ?? null,
      quando: v.relativePublishTimeDescription ?? null,
      publicado: v.publishTime ?? null,
    })).filter((c: any) => c.texto);
    const { error } = await admin.from("imobiliarias")
      .update({ comentarios, comentarios_em: new Date().toISOString() }).eq("id", im.id);
    if (error) { falhas++; ultimoErro = error.message; continue; }
    atualizadas.push({ id: im.id, comentarios });
  }

  return json({ atualizadas, falhas, limite, erro: ultimoErro });
});
