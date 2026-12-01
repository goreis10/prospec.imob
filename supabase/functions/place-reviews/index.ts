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

// Quem pode chamar esta função:
// 1. O backend do Prospec (gr10.com.br/prospec/api): segredo compartilhado PROSPEC_FN_SECRET no cabeçalho
//    x-prospec-secret e a organização em x-prospec-org.
// 2. Só durante a transição, o login antigo do app no Supabase, e apenas o usuário PROSPEC_USER_ID (se definido).
//    Desligue com o secret PROSPEC_SO_BACKEND=true depois de travar o banco.
// A chave anon sozinha nunca passa.
type Acesso = { org: string | null; userDb: any | null };
const mesmoTexto = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};
async function autenticar(req: Request): Promise<Acesso | null> {
  const enviado = req.headers.get("x-prospec-secret");
  if (enviado !== null) {
    const segredo = Deno.env.get("PROSPEC_FN_SECRET") ?? "";
    if (!segredo || !mesmoTexto(enviado, segredo)) return null;
    const org = req.headers.get("x-prospec-org") ?? "";
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(org) ? { org, userDb: null } : null;
  }
  if (Deno.env.get("PROSPEC_SO_BACKEND") === "true") return null;
  const userDb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data, error } = await userDb.auth.getUser();
  if (error || !data?.user) return null;
  const dono = Deno.env.get("PROSPEC_USER_ID");
  if (dono && data.user.id !== dono) return null;
  return { org: null, userDb };
}
// Chave de serviço: PROSPEC_SERVICE_KEY (chave nova, sb_secret_...) ou a service_role padrão do projeto.
const chaveServico = () => Deno.env.get("PROSPEC_SERVICE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  const key = Deno.env.get("GOOGLE_MAPS_KEY");
  if (!key) return json({ erro: "GOOGLE_MAPS_KEY não está nos secrets do projeto" }, 500);

  const url = Deno.env.get("SUPABASE_URL")!;
  const acesso = await autenticar(req);
  if (!acesso) return json({ erro: "Faça login para buscar avaliações" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ erro: "Corpo da requisição inválido" }, 400); }
  const ids: string[] = Array.isArray(body?.ids) ? [...new Set(body.ids.map(String))] as string[] : [];
  if (!ids.length || ids.length > MAX) return json({ erro: `Envie de 1 a ${MAX} imobiliárias` }, 400);

  // Só imobiliárias que são leads da organização: pelo backend, filtro explícito por org; pelo login antigo, o RLS filtra.
  const admin = createClient(url, chaveServico());
  const { data: ls, error: lErr } = await (acesso.org
    ? admin.from("leads").select("imobiliaria_id").eq("org_id", acesso.org).in("imobiliaria_id", ids)
    : acesso.userDb.from("leads").select("imobiliaria_id").in("imobiliaria_id", ids));
  if (lErr) return json({ erro: "Banco: " + lErr.message }, 500);
  const permitidas = [...new Set((ls ?? []).map((l: any) => l.imobiliaria_id))];
  if (!permitidas.length) return json({ erro: "Nenhuma dessas imobiliárias é lead da sua organização" }, 403);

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
