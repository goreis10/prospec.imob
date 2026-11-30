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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  const key = Deno.env.get("GOOGLE_MAPS_KEY");
  if (!key) return json({ erro: "GOOGLE_MAPS_KEY não está nos secrets do projeto" }, 500);

  const url = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("Authorization") ?? "";
  const userDb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: userData, error: uErr } = await userDb.auth.getUser();
  if (uErr || !userData?.user) return json({ erro: "Faça login para buscar" }, 401);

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
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data, error } = await admin
      .from("imobiliarias")
      .upsert(rows, { onConflict: "place_id" })
      .select("id,place_id,tipo,nome,cidade,uf,endereco,lat,lng,telefone,site,nota,avaliacoes");
    if (error) return json({ erro: "Banco: " + error.message }, 500);
    salvos = data ?? [];
  }

  // Quais já são leads da organização do usuário (RLS garante o filtro)
  let naBase = new Set<string>();
  const ids = salvos.map((s) => s.id);
  if (ids.length) {
    const { data: ls } = await userDb.from("leads").select("imobiliaria_id").in("imobiliaria_id", ids);
    naBase = new Set((ls ?? []).map((l: any) => l.imobiliaria_id));
  }

  const resultados = salvos
    .map((s) => ({ ...s, na_base: naBase.has(s.id) }))
    .sort((a, b) => (b.avaliacoes ?? 0) - (a.avaliacoes ?? 0));

  return json({ resultados, total: resultados.length, nextPageToken: gj.nextPageToken ?? null });
});
