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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  const key = Deno.env.get("GOOGLE_MAPS_KEY");
  if (!key) return json({ erro: "GOOGLE_MAPS_KEY não está nos secrets do projeto" }, 500);

  const userDb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: u, error: uErr } = await userDb.auth.getUser();
  if (uErr || !u?.user) return json({ erro: "Faça login para localizar o endereço" }, 401);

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
