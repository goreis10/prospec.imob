// places-search: busca lugares de uma cidade na Places API (New),
// grava/atualiza em public.imobiliarias e marca os que já são leads da organização.
// Com o termo padrão "imobiliária", filtra só imobiliárias (real_estate_agency).
// Com outro termo (ex.: "loteadora", "corretor de imóveis"), a busca é livre.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

// Campos mínimos: nota, avaliações, telefone e site (faixa Enterprise). Comentários ficam para a ficha.
const FIELDS = [
  "places.id", "places.displayName", "places.formattedAddress", "places.addressComponents",
  "places.location", "places.rating", "places.userRatingCount",
  "places.nationalPhoneNumber", "places.websiteUri", "nextPageToken",
].join(",");

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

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
  if (!acesso) return json({ erro: "Faça login para buscar" }, 401);
  const admin = createClient(url, chaveServico());

  let body: any;
  try { body = await req.json(); } catch { return json({ erro: "Corpo da requisição inválido" }, 400); }
  const cidade = String(body?.cidade ?? "").trim();
  const uf = String(body?.uf ?? "").trim().toUpperCase().slice(0, 2);
  const termo = String(body?.termo ?? "").trim().slice(0, 80) || "imobiliária";
  if (!cidade || cidade.length > 100) return json({ erro: "Informe a cidade" }, 400);

  const gReq: Record<string, unknown> = {
    textQuery: `${termo} em ${cidade}${uf ? ", " + uf : ""}, Brasil`,
    languageCode: "pt-BR",
    regionCode: "BR",
    pageSize: 20,
  };
  if (semAcento(termo) === "imobiliaria") {
    gReq.includedType = "real_estate_agency";
    gReq.strictTypeFiltering = true;
  }
  if (body?.pageToken) gReq.pageToken = String(body.pageToken);

  const g = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS },
    body: JSON.stringify(gReq),
  });
  const gj: any = await g.json().catch(() => ({}));
  if (!g.ok) return json({ erro: "Google: " + (gj?.error?.message ?? `status ${g.status}`) }, 502);

  const places: any[] = gj.places ?? [];
  const comp = (p: any, type: string, short = false): string | null => {
    const c = (p.addressComponents ?? []).find((c: any) => c.types?.includes(type));
    return c ? (short ? c.shortText : c.longText) : null;
  };
  const agora = new Date().toISOString();
  const rows = places.map((p: any) => ({
    place_id: p.id,
    nome: p.displayName?.text ?? "Sem nome",
    cidade: comp(p, "administrative_area_level_2") ?? cidade,
    uf: ((comp(p, "administrative_area_level_1", true) ?? uf) || "").slice(0, 2) || null,
    endereco: p.formattedAddress ?? null,
    lat: p.location?.latitude ?? null,
    lng: p.location?.longitude ?? null,
    telefone: p.nationalPhoneNumber ?? null,
    site: p.websiteUri ?? null,
    nota: p.rating ?? null,
    avaliacoes: p.userRatingCount ?? 0,
    coletado_em: agora,
  }));

  let salvos: any[] = [];
  if (rows.length) {
    const { data, error } = await admin
      .from("imobiliarias")
      .upsert(rows, { onConflict: "place_id" })
      .select("id,place_id,tipo,nome,cidade,uf,endereco,lat,lng,telefone,site,nota,avaliacoes");
    if (error) return json({ erro: "Banco: " + error.message }, 500);
    salvos = data ?? [];
  }

  // Quais já são leads da organização: pelo backend, filtro explícito por org; pelo login antigo, o RLS filtra.
  let naBase = new Set<string>();
  const ids = salvos.map((s) => s.id);
  if (ids.length) {
    const { data: ls } = await (acesso.org
      ? admin.from("leads").select("imobiliaria_id").eq("org_id", acesso.org).in("imobiliaria_id", ids)
      : acesso.userDb.from("leads").select("imobiliaria_id").in("imobiliaria_id", ids));
    naBase = new Set((ls ?? []).map((l: any) => l.imobiliaria_id));
  }

  const resultados = salvos
    .map((s) => ({ ...s, na_base: naBase.has(s.id) }))
    .sort((a, b) => (b.avaliacoes ?? 0) - (a.avaliacoes ?? 0));

  return json({ resultados, total: resultados.length, nextPageToken: gj.nextPageToken ?? null });
});
