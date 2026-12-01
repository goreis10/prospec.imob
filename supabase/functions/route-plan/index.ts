// route-plan: ordem otimizada e tempos reais de trajeto pela Routes API do Google.
// Sai de casa, passa pelas imobiliárias e volta para casa.
// Com otimizar = false, mantém a ordem enviada (reordenação manual).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const FIELDS = [
  "routes.optimizedIntermediateWaypointIndex", "routes.legs.duration", "routes.legs.distanceMeters",
  "routes.distanceMeters", "routes.duration", "routes.polyline.encodedPolyline",
].join(",");

const okCoord = (p: any) =>
  p && typeof p.lat === "number" && typeof p.lng === "number" &&
  Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  const key = Deno.env.get("GOOGLE_MAPS_KEY");
  if (!key) return json({ erro: "GOOGLE_MAPS_KEY não está nos secrets do projeto" }, 500);

  const acesso = await autenticar(req);
  if (!acesso) return json({ erro: "Faça login para montar a rota" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ erro: "Corpo da requisição inválido" }, 400); }
  const origem = body?.origem;
  const paradas: any[] = Array.isArray(body?.paradas) ? body.paradas : [];
  const otimizar = body?.otimizar !== false;
  if (!okCoord(origem)) return json({ erro: "Coordenadas de casa inválidas. Confira em Configurações." }, 400);
  if (!paradas.length || paradas.length > 25 || !paradas.every(okCoord))
    return json({ erro: "Envie de 1 a 25 imobiliárias com coordenadas" }, 400);

  const wp = (p: any) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
  const partidaMs = body?.partida ? new Date(body.partida).getTime() : NaN;
  const futuro = Number.isFinite(partidaMs) && partidaMs > Date.now() + 60_000;

  const chamar = async (pref: string) => {
    const b: Record<string, unknown> = {
      origin: wp(origem), destination: wp(origem), intermediates: paradas.map(wp),
      travelMode: "DRIVE", routingPreference: pref,
      optimizeWaypointOrder: otimizar && paradas.length > 1,
      languageCode: "pt-BR", regionCode: "BR", units: "METRIC",
    };
    if (pref === "TRAFFIC_AWARE" && futuro) b.departureTime = new Date(partidaMs).toISOString();
    const r = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS },
      body: JSON.stringify(b),
    });
    const j: any = await r.json().catch(() => ({}));
    return { ok: r.ok, j, pref };
  };

  // Tenta com trânsito previsto; se o Google recusar a combinação, repete sem trânsito.
  let res = await chamar("TRAFFIC_AWARE");
  if (!res.ok) res = await chamar("TRAFFIC_UNAWARE");
  if (!res.ok) return json({ erro: "Google: " + (res.j?.error?.message ?? "falha ao calcular a rota") }, 502);

  const route = res.j?.routes?.[0];
  if (!route) return json({ erro: "O Google não encontrou rota entre esses pontos" }, 404);

  const idx: number[] = route.optimizedIntermediateWaypointIndex;
  const ordem = otimizar && Array.isArray(idx) && idx.length === paradas.length && idx.every((i) => i >= 0)
    ? idx : paradas.map((_, i) => i);
  const seg = (d?: string) => (parseInt(d ?? "0", 10) || 0) / 60;
  const legs = (route.legs ?? []).map((l: any) => ({ min: seg(l.duration), km: (l.distanceMeters ?? 0) / 1000 }));

  return json({
    ordem,
    legs,
    km_total: (route.distanceMeters ?? 0) / 1000,
    min_total: seg(route.duration),
    polyline: route.polyline?.encodedPolyline ?? null,
    transito: res.pref === "TRAFFIC_AWARE",
  });
});
