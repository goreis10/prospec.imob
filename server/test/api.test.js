// Testes do backend com um Supabase falso. Rodar com: node --test test/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarApp } from '../server.js';
import { criarFalso, ORG, UID, LEAD, LEAD_OUTRA, IMOB, IMOB2 } from './supabase-falso.js';

const ouvir = srv => new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)));
let falso, api, base;
async function subir(opcoesFalso = {}, extraEnv = {}) {
  falso = criarFalso(opcoesFalso);
  const pf = await ouvir(falso.srv);
  api = http.createServer(criarApp({ SUPABASE_URL: `http://127.0.0.1:${pf}`, SUPABASE_SERVICE_KEY: 'chave-servico', PROSPEC_USER_ID: UID, PROSPEC_FN_SECRET: 'segredo-fn', PROSPEC_ORIGIN: 'https://gr10.com.br', PROSPEC_REMOTE_USER: 'gabriel', ...extraEnv }));
  base = `http://127.0.0.1:${await ouvir(api)}`;
}
const descer = () => { api?.close(); falso?.srv.close(); };
// Como o Caddy entrega o pedido depois do login: com Remote-User e, nas gravações, com Origin do próprio site.
async function chamar(metodo, caminho, { corpo, headers = {}, cru } = {}) {
  const h = { 'Remote-User': 'gabriel', 'Remote-Email': 'gabriel@gr10.com.br', ...(metodo !== 'GET' ? { Origin: 'https://gr10.com.br', 'Content-Type': 'application/json' } : {}), ...headers };
  for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
  const r = await fetch(base + caminho, { method: metodo, headers: h, body: cru ?? (corpo !== undefined ? JSON.stringify(corpo) : undefined) });
  return { status: r.status, json: await r.json() };
}
const ultimo = (pred) => [...falso.pedidos].reverse().find(pred);

before(() => subir());
after(descer);

test('recusa pedido sem Remote-User ou com outro usuário', async () => {
  assert.equal((await chamar('GET', '/api/inicio', { headers: { 'Remote-User': null } })).status, 401);
  assert.equal((await chamar('GET', '/api/saude', { headers: { 'Remote-User': null } })).status, 401);
  assert.equal((await chamar('GET', '/api/inicio', { headers: { 'Remote-User': 'outra-pessoa' } })).status, 401);
});

test('recusa gravações de outra origem e sem JSON', async () => {
  const corpo = { canal: 'ligacao', texto: 'x' };
  assert.equal((await chamar('POST', `/api/leads/${LEAD}/interacoes`, { corpo, headers: { Origin: 'https://site-malicioso.com' } })).status, 403);
  assert.equal((await chamar('POST', `/api/leads/${LEAD}/interacoes`, { corpo, headers: { Origin: null } })).status, 403);
  assert.equal((await chamar('POST', `/api/leads/${LEAD}/interacoes`, { corpo, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await chamar('POST', `/api/leads/${LEAD}/interacoes`, { corpo, headers: { Origin: null, 'Sec-Fetch-Site': 'same-origin' } })).status, 200);
  assert.equal((await chamar('POST', `/api/leads/${LEAD}/interacoes`, { cru: 'canal=ligacao', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 415);
});

test('não é um proxy genérico: só as rotas conhecidas', async () => {
  assert.equal((await chamar('GET', '/api/rest/v1/perfis')).status, 404);
  assert.equal((await chamar('GET', '/api/fn/places-search')).status, 405);
  assert.equal((await chamar('POST', '/api/fn/outra-funcao', { corpo: {} })).status, 404);
  assert.equal((await chamar('PUT', '/api/leads', { corpo: {} })).status, 405);
  assert.equal((await chamar('POST', '/api/leads', { cru: '{quebrado' })).status, 400);
  assert.equal((await chamar('POST', '/api/leads', { cru: JSON.stringify({ x: 'a'.repeat(300000) }) })).status, 413);
});

test('saúde e início', async () => {
  assert.deepEqual((await chamar('GET', '/api/saude')).json, { ok: true, supabase: true });
  const r = await chamar('GET', '/api/inicio');
  assert.equal(r.status, 200);
  assert.equal(r.json.me.id, UID); assert.equal(r.json.me.org_id, ORG); assert.equal(r.json.me.papel, 'admin');
  assert.equal(r.json.me.email, 'gabriel@gr10.com.br');
  assert.equal(r.json.score_params.peso_nota, 60);
  assert.equal(r.json.config.regras_agenda.lim_busca, 31);
  const p = ultimo(x => x.caminho === '/rest/v1/configuracoes');
  assert.equal(p.headers.apikey, 'chave-servico');
  assert.equal(p.headers.authorization, undefined, 'chave nova (sb_secret) vai só no apikey');
});

test('lista só os leads da organização, com o banco e o Google embutidos', async () => {
  const r = await chamar('GET', '/api/leads');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.leads.map(l => l.id), [LEAD]);
  assert.equal(r.json.leads[0].imobiliarias.nome, 'Imob 1');
  assert.deepEqual(r.json.faltam, []);
  assert.equal(ultimo(x => x.caminho === '/rest/v1/leads').params.org_id, `eq.${ORG}`);
});

test('editar lead: valida campos e não toca em outra organização', async () => {
  let r = await chamar('PATCH', `/api/leads/${LEAD}`, { corpo: { estagio: 'respondeu', notas: 'oi', contatos: [{ nome: 'Ana', cargo: 'Gerente', telefone: '12 99999-0000' }], proximo_tipo: 'ligar', proximo_em: '2026-12-02T13:00:00.000Z', reuniao_em: null } });
  assert.equal(r.status, 200);
  const l = falso.db.leads.find(x => x.id === LEAD);
  assert.equal(l.estagio, 'respondeu'); assert.equal(l.contatos[0].nome, 'Ana'); assert.equal(l.proximo_tipo, 'ligar');
  assert.equal((await chamar('PATCH', `/api/leads/${LEAD}`, { corpo: { score: 100 } })).status, 400, 'campo fora da lista');
  assert.equal((await chamar('PATCH', `/api/leads/${LEAD}`, { corpo: { estagio: 'inventado' } })).status, 400);
  assert.equal((await chamar('PATCH', `/api/leads/${LEAD}`, { corpo: { org_id: ORG } })).status, 400);
  assert.equal((await chamar('PATCH', `/api/leads/${LEAD}`, { corpo: { indicado_por: LEAD } })).status, 400);
  assert.equal((await chamar('PATCH', `/api/leads/${LEAD}`, { corpo: { indicado_por: LEAD_OUTRA } })).status, 404);
  r = await chamar('PATCH', `/api/leads/${LEAD_OUTRA}`, { corpo: { notas: 'invadido' } });
  assert.equal(r.status, 404);
  assert.equal(falso.db.leads.find(x => x.id === LEAD_OUTRA).notas, 'segredo');
  assert.equal((await chamar('PATCH', '/api/leads/nao-e-uuid', { corpo: { notas: 'x' } })).status, 400);
});

test('histórico e registro de interações', async () => {
  let r = await chamar('GET', `/api/leads/${LEAD}/interacoes`);
  assert.equal(r.status, 200); assert.equal(r.json[0].texto, 'Ligação');
  assert.equal((await chamar('GET', `/api/leads/${LEAD_OUTRA}/interacoes`)).status, 404);
  r = await chamar('POST', `/api/leads/${LEAD}/interacoes`, { corpo: { canal: 'whatsapp', texto: 'Pediu retorno' } });
  assert.equal(r.status, 200);
  const nova = falso.db.interacoes.at(-1);
  assert.deepEqual([nova.org_id, nova.autor_id, nova.canal, nova.texto], [ORG, UID, 'whatsapp', 'Pediu retorno']);
  assert.equal((await chamar('POST', `/api/leads/${LEAD}/interacoes`, { corpo: { canal: 'fax', texto: 'x' } })).status, 400);
  assert.equal((await chamar('POST', `/api/leads/${LEAD}/interacoes`, { corpo: { canal: 'ligacao', texto: '' } })).status, 400);
});

test('salvar leads da busca e recalcular prioridade em nome do usuário', async () => {
  const r = await chamar('POST', '/api/leads', { corpo: { imobiliaria_ids: [IMOB2], indicado_por: LEAD } });
  assert.equal(r.status, 200); assert.equal(r.json.ids.length, 1);
  const novo = falso.db.leads.find(x => x.id === r.json.ids[0]);
  assert.deepEqual([novo.org_id, novo.responsavel_id, novo.indicado_por], [ORG, UID, LEAD]);
  assert.deepEqual(ultimo(x => x.caminho === '/rest/v1/rpc/recalcular_scores').corpo, { p_user: UID });
  assert.equal((await chamar('POST', '/api/leads', { corpo: { imobiliaria_ids: ['x'] } })).status, 400);
  assert.equal((await chamar('POST', '/api/leads', { corpo: { imobiliaria_ids: [IMOB2], org_id: ORG } })).status, 400);
});

test('cadastro manual chama o RPC com o usuário do backend', async () => {
  const r = await chamar('POST', '/api/leads/manual', { corpo: { nome: 'Imob Manual', cidade: 'SJC', uf: 'sp', endereco: 'Rua Y', telefone: null, lat: -23.2, lng: -45.9, indicado_por: LEAD } });
  assert.equal(r.status, 200); assert.ok(r.json.id);
  const c = ultimo(x => x.caminho === '/rest/v1/rpc/criar_lead_manual').corpo;
  assert.equal(c.p_user, UID); assert.equal(c.p_uf, 'SP'); assert.equal(c.p_indicado_por, LEAD);
  assert.equal((await chamar('POST', '/api/leads/manual', { corpo: { cidade: 'SJC' } })).status, 400);
  assert.equal((await chamar('POST', '/api/leads/manual', { corpo: { nome: 'X', cidade: 'Y', uf: 'ZZ' } })).status, 400);
});

test('pesos da prioridade e configurações', async () => {
  let r = await chamar('PUT', '/api/score-params', { corpo: { p: { peso_nota: 70, peso_volume: 30, ref_avaliacoes: 500, bayes: false, m: 20 } } });
  assert.equal(r.status, 200); assert.equal(r.json.peso_volume, 30);
  assert.equal(ultimo(x => x.caminho === '/rest/v1/rpc/salvar_score_params').corpo.p_user, UID);
  assert.equal((await chamar('PUT', '/api/score-params', { corpo: { p: { peso_nota: 70, hack: 1 } } })).status, 400);
  r = await chamar('PUT', '/api/config', { corpo: { casa_endereco: 'Rua B', casa_lat: -23.1, casa_lng: -45.8, regras_agenda: { janela_ini: '09:30', lim_busca: 31 } } });
  assert.equal(r.status, 200);
  assert.equal(falso.db.configuracoes[0].casa_endereco, 'Rua B');
  assert.equal(ultimo(x => x.caminho === '/rest/v1/configuracoes' && x.metodo === 'POST').corpo.user_id, UID);
  assert.equal((await chamar('PUT', '/api/config', { corpo: { user_id: 'outro' } })).status, 400);
  assert.equal((await chamar('PUT', '/api/config', { corpo: { regras_agenda: { x: { y: 1 } } } })).status, 400);
});

test('Edge Functions: segredo e organização vão no cabeçalho, e o uso fica registrado', async () => {
  let r = await chamar('POST', '/api/fn/places-search', { corpo: { cidade: 'São José dos Campos', uf: 'SP', termo: 'loteadora' } });
  assert.equal(r.status, 200); assert.equal(r.json.resultados[0].nome, 'Imob 2');
  const p = ultimo(x => x.caminho === '/functions/v1/places-search');
  assert.equal(p.headers['x-prospec-secret'], 'segredo-fn'); assert.equal(p.headers['x-prospec-org'], ORG);
  assert.deepEqual(p.corpo, { cidade: 'São José dos Campos', uf: 'SP', termo: 'loteadora' });
  r = await chamar('POST', '/api/fn/place-reviews', { corpo: { ids: [IMOB] } });
  assert.equal(r.status, 200);
  await new Promise(ok => setTimeout(ok, 50));
  assert.deepEqual(falso.db.uso_api.map(u => [u.api, u.qtd, u.org_id, u.user_id]), [['busca', 1, ORG, UID], ['avaliacoes', 2, ORG, UID]]);
  r = await chamar('POST', '/api/fn/geocode', { corpo: { endereco: 'Rua A, 10, SJC' } });
  assert.equal(r.status, 502); assert.match(r.json.erro, /Quota/);
  assert.equal(falso.db.uso_api.length, 2, 'erro do Google não conta uso');
  assert.equal((await chamar('POST', '/api/fn/places-search', { corpo: { cidade: 'X', extra: 1 } })).status, 400);
  assert.equal((await chamar('POST', '/api/fn/route-plan', { corpo: { origem: { lat: 999, lng: 0 }, paradas: [{ lat: 1, lng: 1 }] } })).status, 400);
  r = await chamar('POST', '/api/fn/route-plan', { corpo: { origem: { lat: -23, lng: -45 }, paradas: [{ lat: -23.1, lng: -45.1 }], partida: '2026-12-02T09:00:00Z', otimizar: false } });
  assert.equal(r.status, 200); assert.equal(ultimo(x => x.caminho === '/functions/v1/route-plan').corpo.otimizar, false);
  const uso = await chamar('GET', '/api/uso');
  assert.equal(uso.status, 200); assert.equal(uso.json.length, 3);
});

test('remover lead: só admin e só da própria organização', async () => {
  assert.equal((await chamar('DELETE', `/api/leads/${LEAD_OUTRA}`)).status, 404);
  assert.ok(falso.db.leads.some(x => x.id === LEAD_OUTRA));
  assert.equal((await chamar('DELETE', `/api/leads/${LEAD}`)).status, 200);
  assert.ok(!falso.db.leads.some(x => x.id === LEAD));
});

test('papel leitor não grava; colunas ausentes saem da lista', async () => {
  descer(); await subir({ papel: 'leitor', semColunas: ['contatos', 'indicado_por'] });
  assert.equal((await chamar('PATCH', `/api/leads/${LEAD}`, { corpo: { notas: 'x' } })).status, 403);
  assert.equal((await chamar('POST', '/api/fn/geocode', { corpo: { endereco: 'Rua A, 10' } })).status, 403);
  assert.equal((await chamar('PUT', '/api/score-params', { corpo: { p: { peso_nota: 50 } } })).status, 403);
  const r = await chamar('GET', '/api/leads');
  assert.equal(r.status, 200); assert.deepEqual(r.json.faltam.sort(), ['contatos', 'indicado_por']);
});

test('sem PROSPEC_REMOTE_USER aceita qualquer usuário logado, mas nunca sem o cabeçalho', async () => {
  descer(); await subir({}, { PROSPEC_REMOTE_USER: '' });
  assert.equal((await chamar('GET', '/api/inicio', { headers: { 'Remote-User': 'qualquer' } })).status, 200);
  assert.equal((await chamar('GET', '/api/inicio', { headers: { 'Remote-User': null } })).status, 401);
});
