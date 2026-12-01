// geocode: transforma o endereço de casa em coordenadas pela Geocoding API do Google.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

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
  if (!acesso) return json({ erro: "Faça login para localizar o endereço" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ erro: "Corpo da requisição inválido" }, 400); }
  const endereco = typeof body?.endereco === "string" ? body.endereco.trim() : "";
  if (endereco.length < 5 || endereco.length > 300) return json({ erro: "Digite o endereço completo" }, 400);

  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.search = new URLSearchParams({ address: endereco, region: "br", language: "pt-BR", key }).toString();
  const r = await fetch(url);
  const j: any = await r.json().catch(() => ({}));

  if (j?.status === "ZERO_RESULTS") return json({ erro: "Endereço não encontrado. Inclua número, bairro e cidade." }, 404);
  if (!r.ok || j?.status !== "OK") return json({ erro: "Google: " + (j?.error_message ?? j?.status ?? "falha ao localizar") }, 502);

  const g = j.results[0];
  return json({
    lat: g.geometry.location.lat,
    lng: g.geometry.location.lng,
    endereco_formatado: g.formatted_address,
    // Resultado aproximado: o Google não achou o número exato.
    parcial: !!g.partial_match || g.geometry.location_type === "APPROXIMATE",
  });
});
