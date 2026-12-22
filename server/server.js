// Prospec API: ponte entre o front (atrás do login do gr10.com.br) e o Supabase.
//
// Por que existe: o login do gr10 (Caddy + Authelia) protege a página, mas o Supabase é um
// servidor aberto na internet. Com este backend, só ele fala com o Supabase, usando a chave de
// serviço que fica num .env do servidor. O front não tem mais chave nenhuma.
//
// Regras:
// - Sem dependências: node:http + fetch na API REST do Supabase (/rest/v1 e /functions/v1).
// - Recusa pedidos sem o cabeçalho Remote-User (que o Caddy só repassa depois do login).
// - Recusa POST, PUT, PATCH e DELETE vindos de outra origem.
// - Expõe só as operações que o front usa, com validação. Não é um proxy genérico.
// - Toda consulta é filtrada pela organização do usuário (a chave de serviço ignora o RLS).
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const ESTAGIOS = ['novo', 'contatado', 'respondeu', 'reuniao_marcada', 'reuniao_feita', 'parceria', 'nao_atende', 'perdido'];
const CANAIS = ['whatsapp', 'ligacao', 'email', 'visita', 'sistema'];
const TIPOS_PASSO = ['ligar', 'whatsapp', 'visita', 'aguardar'];
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
// Colunas criadas por migrações recentes; se alguma faltar no banco, a lista de leads sai sem ela.
const EXTRA = ['contatos', 'proximo_tipo', 'proximo_em', 'proximo_contato', 'proximo_obs', 'indicado_por'];
// Edge Functions que o front pode chamar e a cota do Google que cada uma gasta.
const FUNCOES = { 'places-search': 'busca', 'place-reviews': 'avaliacoes', 'route-plan': 'rota', 'geocode': 'endereco' };
const MAX_CORPO = 256 * 1024;

/* ---------- Erros e validação ---------- */
class Erro extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const falha = (status, msg) => { throw new Erro(status, msg); };
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ehUuid = v => typeof v === 'string' && RE_UUID.test(v);
const ehObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function texto(v, nome, max, { nulo = true, min = 0 } = {}) {
  if (v === null || v === undefined || v === '') { if (nulo && min === 0) return null; falha(400, `${nome}: obrigatório`); }
  if (typeof v !== 'string') falha(400, `${nome}: texto esperado`);
  const t = v.trim();
  if (t.length < min || t.length > max) falha(400, `${nome}: de ${min} a ${max} caracteres`);
  return t;
}
function numero(v, nome, min, max, { nulo = true } = {}) {
  if (v === null || v === undefined || v === '') { if (nulo) return null; falha(400, `${nome}: obrigatório`); }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) falha(400, `${nome}: número entre ${min} e ${max}`);
  return n;
}
function dataIso(v, nome) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' || v.length > 40 || Number.isNaN(Date.parse(v))) falha(400, `${nome}: data inválida`);
  return new Date(v).toISOString();
}
const umDe = (v, lista, nome) => { if (!lista.includes(v)) falha(400, `${nome}: valor inválido`); return v; };
const soCampos = (o, permitidos, nome) => {
  if (!ehObj(o)) falha(400, `${nome}: objeto esperado`);
  for (const k of Object.keys(o)) if (!permitidos.includes(k)) falha(400, `${nome}: campo não permitido (${k})`);
};

/* ---------- Supabase ---------- */
export function criarSupabase({ url, chave, fetch: f = fetch }) {
  const base = url.replace(/\/+$/, '');
  // Chave antiga (JWT, começa com eyJ) vai também no Authorization. Chave nova (sb_secret_...) só no apikey.
  const cab = { apikey: chave, ...(chave.startsWith('eyJ') ? { Authorization: `Bearer ${chave}` } : {}) };
  async function req(metodo, caminho, { corpo, prefer, extra } = {}) {
    const r = await f(base + caminho, {
      method: metodo,
      headers: { ...cab, ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(prefer ? { Prefer: prefer } : {}), ...extra },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(30000),
    });
    const txt = await r.text();
    let dados = null;
    try { dados = txt ? JSON.parse(txt) : null; } catch { dados = txt; }
    return { ok: r.ok, status: r.status, dados };
  }
  const q = params => new URLSearchParams(params).toString();
  return {
    // Tabelas: /rest/v1/<tabela>?<filtros>
    async rest(metodo, tabela, params, opts = {}) {
      const r = await req(metodo, `/rest/v1/${tabela}?${q(params)}`, opts);
      if (!r.ok) throw Object.assign(new Erro(502, 'Banco: ' + (r.dados?.message || `status ${r.status}`)), { banco: r.dados });
      return r.dados;
    },
    async rpc(nome, args) {
      const r = await req('POST', `/rest/v1/rpc/${nome}`, { corpo: args });
      if (!r.ok) throw new Erro(r.status >= 500 ? 502 : 400, r.dados?.message || `status ${r.status}`);
      return r.dados;
    },
    // Edge Functions: autenticadas pelo segredo compartilhado; a organização vai num cabeçalho.
    funcao(nome, corpo, extra) { return req('POST', `/functions/v1/${nome}`, { corpo, extra }); },
  };
}

/* ---------- App ---------- */
export function criarApp(cfg, deps = {}) {
  const sb = deps.supabase || criarSupabase({ url: cfg.SUPABASE_URL, chave: cfg.SUPABASE_SERVICE_KEY });
  const UID = cfg.PROSPEC_USER_ID;
  const ORIGEM = (cfg.PROSPEC_ORIGIN || 'https://gr10.com.br').replace(/\/+$/, '');
  const USUARIO = cfg.PROSPEC_REMOTE_USER || '';
  const SEGREDO_FN = cfg.PROSPEC_FN_SECRET || '';

  // Perfil do usuário (organização e papel), guardado por 1 minuto.
  let perfilCache = null, perfilEm = 0;
  async function perfil() {
    if (perfilCache && Date.now() - perfilEm < 60000) return perfilCache;
    const [p] = await sb.rest('GET', 'perfis', { select: 'id,org_id,papel,nome', id: `eq.${UID}` });
    if (!p) falha(500, 'Perfil do PROSPEC_USER_ID não encontrado no Supabase');
    perfilCache = p; perfilEm = Date.now();
    return p;
  }
  // Confere que o lead é da organização (a chave de serviço não aplica o RLS).
  async function leadDaOrg(id, org) {
    if (!ehUuid(id)) falha(400, 'id inválido');
    const r = await sb.rest('GET', 'leads', { select: 'id', id: `eq.${id}`, org_id: `eq.${org}` });
    if (!r.length) falha(404, 'Lead não encontrado');
  }
  const recalcular = () => sb.rpc('recalcular_scores', { p_user: UID });

  // Cada rota: [método, padrão, função(ctx)]. ctx = { p: perfil, corpo, params, req }.
  const rotas = [
    ['GET', /^\/api\/saude$/, async () => {
      // Também confere a ligação com o Supabase.
      try { await perfil(); return { ok: true, supabase: true }; } catch (e) { return { ok: false, supabase: false, erro: e.message }; }
    }],

    ['GET', /^\/api\/inicio$/, async ({ p, req }) => {
      const [org] = await sb.rest('GET', 'organizacoes', { select: 'score_params', id: `eq.${p.org_id}` });
      const [config] = await sb.rest('GET', 'configuracoes', { select: 'casa_endereco,casa_lat,casa_lng,regras_agenda', user_id: `eq.${UID}` });
      const h = req.headers;
      return {
        me: { id: p.id, org_id: p.org_id, papel: p.papel, nome: p.nome, email: h['remote-email'] || '', usuario: h['remote-user'] || '' },
        score_params: org?.score_params || null,
        config: config || null,
      };
    }],

    ['GET', /^\/api\/leads$/, async ({ p }) => {
      const faltam = [];
      for (let t = 0; t <= EXTRA.length; t++) {
        const ex = EXTRA.filter(c => !faltam.includes(c)).map(c => c + ',').join('');
        try {
          const leads = await sb.rest('GET', 'leads', {
            select: `id,estagio,score,notas,reuniao_em,atualizado_em,imobiliaria_id,${ex}imobiliarias(nome,cidade,uf,endereco,lat,lng,telefone,site,nota,avaliacoes,comentarios,comentarios_em)`,
            org_id: `eq.${p.org_id}`, order: 'score.desc',
          });
          return { leads, faltam };
        } catch (e) {
          const c = EXTRA.find(c => !faltam.includes(c) && String(e.banco?.message || '').includes(c));
          if (!c) throw e;
          faltam.push(c);
        }
      }
    }],

    // Salvar resultados da Busca como leads (e indicação pelo Google).
    ['POST', /^\/api\/leads$/, async ({ p, corpo }) => {
      exigeEdicao(p);
      soCampos(corpo, ['imobiliaria_ids', 'indicado_por'], 'corpo');
      const ids = corpo.imobiliaria_ids;
      if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every(ehUuid)) falha(400, 'imobiliaria_ids: de 1 a 50 ids');
      let indicado = null;
      if (corpo.indicado_por != null) { indicado = corpo.indicado_por; await leadDaOrg(indicado, p.org_id); }
      const linhas = [...new Set(ids)].map(id => ({ org_id: p.org_id, imobiliaria_id: id, responsavel_id: UID, ...(indicado ? { indicado_por: indicado } : {}) }));
      const r = await sb.rest('POST', 'leads', { select: 'id' }, { corpo: linhas, prefer: 'return=representation' });
      await recalcular();
      return { ids: r.map(x => x.id) };
    }],

    // Cadastro manual (indicação fora do Google).
    ['POST', /^\/api\/leads\/manual$/, async ({ p, corpo }) => {
      exigeEdicao(p);
      soCampos(corpo, ['nome', 'cidade', 'uf', 'endereco', 'telefone', 'lat', 'lng', 'indicado_por'], 'corpo');
      const uf = corpo.uf == null || corpo.uf === '' ? null : umDe(String(corpo.uf).toUpperCase(), UFS, 'uf');
      let indicado = null;
      if (corpo.indicado_por != null) { indicado = corpo.indicado_por; await leadDaOrg(indicado, p.org_id); }
      const id = await sb.rpc('criar_lead_manual', {
        p_nome: texto(corpo.nome, 'nome', 150, { nulo: false, min: 1 }),
        p_cidade: texto(corpo.cidade, 'cidade', 100, { nulo: false, min: 1 }),
        p_uf: uf,
        p_endereco: texto(corpo.endereco, 'endereco', 300),
        p_telefone: texto(corpo.telefone, 'telefone', 40),
        p_lat: numero(corpo.lat, 'lat', -90, 90),
        p_lng: numero(corpo.lng, 'lng', -180, 180),
        p_indicado_por: indicado,
        p_user: UID,
      });
      await recalcular();
      return { id };
    }],

    ['PATCH', /^\/api\/leads\/([^/]+)$/, async ({ p, corpo, params: [id] }) => {
      exigeEdicao(p);
      if (!ehUuid(id)) falha(400, 'id inválido');
      soCampos(corpo, ['estagio', 'notas', 'reuniao_em', 'contatos', 'proximo_tipo', 'proximo_em', 'proximo_contato', 'proximo_obs', 'indicado_por'], 'corpo');
      if (!Object.keys(corpo).length) falha(400, 'Nada para salvar');
      const patch = {};
      for (const [k, v] of Object.entries(corpo)) {
        if (k === 'estagio') patch[k] = umDe(v, ESTAGIOS, k);
        else if (k === 'notas') patch[k] = v == null ? null : texto(v, k, 5000) ?? '';
        else if (k === 'reuniao_em' || k === 'proximo_em') patch[k] = dataIso(v, k);
        else if (k === 'proximo_tipo') patch[k] = v == null ? null : umDe(v, TIPOS_PASSO, k);
        else if (k === 'proximo_contato') patch[k] = texto(v, k, 100);
        else if (k === 'proximo_obs') patch[k] = texto(v, k, 500);
        else if (k === 'contatos') patch[k] = contatos(v);
        else if (k === 'indicado_por') {
          if (v == null) patch[k] = null;
          else { if (v === id) falha(400, 'Um lead não pode indicar a si mesmo'); await leadDaOrg(v, p.org_id); patch[k] = v; }
        }
      }
      const r = await sb.rest('PATCH', 'leads', { id: `eq.${id}`, org_id: `eq.${p.org_id}`, select: 'id' }, { corpo: patch, prefer: 'return=representation' });
      if (!r.length) falha(404, 'Lead não encontrado');
      return { ok: true };
    }],

    ['DELETE', /^\/api\/leads\/([^/]+)$/, async ({ p, params: [id] }) => {
      if (p.papel !== 'admin') falha(403, 'Só o admin remove leads');
      if (!ehUuid(id)) falha(400, 'id inválido');
      const r = await sb.rest('DELETE', 'leads', { id: `eq.${id}`, org_id: `eq.${p.org_id}`, select: 'id' }, { prefer: 'return=representation' });
      if (!r.length) falha(404, 'Lead não encontrado');
      return { ok: true };
    }],

    ['GET', /^\/api\/leads\/([^/]+)\/interacoes$/, async ({ p, params: [id] }) => {
      await leadDaOrg(id, p.org_id);
      return sb.rest('GET', 'interacoes', { select: 'texto,canal,criado_em', lead_id: `eq.${id}`, org_id: `eq.${p.org_id}`, order: 'criado_em.desc', limit: '300' });
    }],

    ['POST', /^\/api\/leads\/([^/]+)\/interacoes$/, async ({ p, corpo, params: [id] }) => {
      exigeEdicao(p);
      soCampos(corpo, ['canal', 'texto'], 'corpo');
      await leadDaOrg(id, p.org_id);
      await sb.rest('POST', 'interacoes', {}, { corpo: { lead_id: id, org_id: p.org_id, autor_id: UID, canal: umDe(corpo.canal ?? 'sistema', CANAIS, 'canal'), texto: texto(corpo.texto, 'texto', 2000, { nulo: false, min: 1 }) } });
      return { ok: true };
    }],

    ['PUT', /^\/api\/score-params$/, async ({ p, corpo }) => {
      if (p.papel !== 'admin') falha(403, 'Só o admin altera os pesos da prioridade');
      soCampos(corpo, ['p'], 'corpo');
      soCampos(corpo.p, ['peso_nota', 'peso_volume', 'ref_avaliacoes', 'bayes', 'm'], 'p');
      const params = {
        peso_nota: numero(corpo.p.peso_nota, 'peso_nota', 0, 100), peso_volume: numero(corpo.p.peso_volume, 'peso_volume', 0, 100),
        ref_avaliacoes: numero(corpo.p.ref_avaliacoes, 'ref_avaliacoes', 10, 10000), bayes: !!corpo.p.bayes, m: numero(corpo.p.m, 'm', 0, 200),
      };
      return sb.rpc('salvar_score_params', { p: params, p_user: UID });
    }],

    ['PUT', /^\/api\/config$/, async ({ corpo }) => {
      soCampos(corpo, ['casa_endereco', 'casa_lat', 'casa_lng', 'regras_agenda'], 'corpo');
      const regras = corpo.regras_agenda ?? {};
      if (!ehObj(regras) || Object.keys(regras).length > 40) falha(400, 'regras_agenda: objeto com até 40 itens');
      for (const [k, v] of Object.entries(regras)) {
        if (!/^[a-z_]{1,30}$/.test(k)) falha(400, `regras_agenda: chave inválida (${k})`);
        if (v !== null && !(typeof v === 'number' && Number.isFinite(v)) && !(typeof v === 'string' && v.length <= 20) && typeof v !== 'boolean') falha(400, `regras_agenda.${k}: valor inválido`);
      }
      const linha = { user_id: UID, casa_endereco: texto(corpo.casa_endereco, 'casa_endereco', 300), casa_lat: numero(corpo.casa_lat, 'casa_lat', -90, 90), casa_lng: numero(corpo.casa_lng, 'casa_lng', -180, 180), regras_agenda: regras };
      await sb.rest('POST', 'configuracoes', { on_conflict: 'user_id' }, { corpo: linha, prefer: 'resolution=merge-duplicates,return=minimal' });
      return { ok: true };
    }],

    // Consultas ao Google dos últimos 8 dias (painel do cabeçalho).
    ['GET', /^\/api\/uso$/, async ({ p }) => {
      const desde = new Date(Date.now() - 8 * 864e5).toISOString();
      return sb.rest('GET', 'uso_api', { select: 'id,api,qtd,criado_em', org_id: `eq.${p.org_id}`, criado_em: `gte.${desde}`, order: 'criado_em.asc' });
    }],

    // Edge Functions do Google: corpo validado e montado aqui; o uso fica registrado em uso_api.
    ['POST', /^\/api\/fn\/([a-z-]+)$/, async ({ p, corpo, params: [nome] }) => {
      if (!(nome in FUNCOES)) falha(404, 'Função desconhecida');
      exigeEdicao(p);
      if (!SEGREDO_FN) falha(500, 'PROSPEC_FN_SECRET não configurado no servidor');
      const limpo = corpoFuncao(nome, corpo);
      const r = await sb.funcao(nome, limpo, { 'x-prospec-secret': SEGREDO_FN, 'x-prospec-org': p.org_id });
      if (!r.ok) falha(r.status === 401 || r.status === 403 ? 502 : r.status, r.dados?.erro || r.dados?.message || `Função ${nome}: status ${r.status}`);
      const qtd = nome === 'place-reviews' ? (r.dados?.atualizadas?.length || 0) + (r.dados?.falhas || 0) : 1;
      if (qtd > 0) {
        // Falha ao registrar o uso não deve derrubar a resposta.
        sb.rest('POST', 'uso_api', {}, { corpo: { org_id: p.org_id, user_id: UID, api: FUNCOES[nome], qtd: Math.min(qtd, 50) } }).catch(e => console.error('uso_api:', e.message));
      }
      return r.dados;
    }],
  ];

  function exigeEdicao(p) { if (p.papel === 'leitor') falha(403, 'Seu papel é só de leitura'); }

  function contatos(v) {
    if (!Array.isArray(v) || v.length > 30) falha(400, 'contatos: lista com até 30 itens');
    return v.map((c, i) => {
      soCampos(c, ['nome', 'cargo', 'telefone'], `contatos[${i}]`);
      return { nome: texto(c.nome, 'nome', 100) || '', cargo: texto(c.cargo, 'cargo', 100) || '', telefone: texto(c.telefone, 'telefone', 40) || '' };
    });
  }

  function corpoFuncao(nome, c) {
    if (!ehObj(c)) falha(400, 'corpo: objeto esperado');
    if (nome === 'places-search') {
      soCampos(c, ['cidade', 'uf', 'termo', 'pageToken'], 'corpo');
      return { cidade: texto(c.cidade, 'cidade', 100, { nulo: false, min: 1 }), uf: c.uf ? umDe(String(c.uf).toUpperCase(), UFS, 'uf') : '', termo: texto(c.termo, 'termo', 80) || '', ...(c.pageToken ? { pageToken: texto(c.pageToken, 'pageToken', 4000) } : {}) };
    }
    if (nome === 'place-reviews') {
      soCampos(c, ['ids'], 'corpo');
      if (!Array.isArray(c.ids) || !c.ids.length || c.ids.length > 10 || !c.ids.every(ehUuid)) falha(400, 'ids: de 1 a 10 ids');
      return { ids: c.ids };
    }
    if (nome === 'route-plan') {
      soCampos(c, ['origem', 'paradas', 'partida', 'otimizar'], 'corpo');
      const ponto = (x, n) => { soCampos(x, ['lat', 'lng'], n); return { lat: numero(x.lat, n + '.lat', -90, 90, { nulo: false }), lng: numero(x.lng, n + '.lng', -180, 180, { nulo: false }) }; };
      if (!Array.isArray(c.paradas) || !c.paradas.length || c.paradas.length > 25) falha(400, 'paradas: de 1 a 25');
      return { origem: ponto(c.origem, 'origem'), paradas: c.paradas.map((x, i) => ponto(x, `paradas[${i}]`)), partida: dataIso(c.partida, 'partida'), otimizar: c.otimizar !== false };
    }
    // geocode
    soCampos(c, ['endereco'], 'corpo');
    return { endereco: texto(c.endereco, 'endereco', 300, { nulo: false, min: 5 }) };
  }

  // Segunda trava (além do Caddy) e proteção contra pedidos de outros sites.
  function confereAcesso(req) {
    const u = req.headers['remote-user'];
    if (!u || (USUARIO && u !== USUARIO)) falha(401, 'Faça login no gr10.com.br');
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const site = req.headers['sec-fetch-site'], origem = req.headers.origin;
      if (site && site !== 'same-origin') falha(403, 'Pedido de outra origem');
      if (origem ? origem.replace(/\/+$/, '') !== ORIGEM : site !== 'same-origin') falha(403, 'Pedido de outra origem');
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) falha(415, 'Envie JSON');
    }
  }

  function lerCorpo(req) {
    return new Promise((ok, erro) => {
      let tam = 0; const partes = [];
      // Acima do limite: descarta o resto sem guardar e responde 413 (cortar a conexão viraria "falha de rede" no navegador).
      const ler = b => { tam += b.length; if (tam > MAX_CORPO) { req.off('data', ler); req.resume(); erro(new Erro(413, 'Corpo grande demais')); } else partes.push(b); };
      req.on('data', ler);
      req.on('end', () => {
        const t = Buffer.concat(partes).toString('utf8');
        if (!t) return ok(undefined);
        try { ok(JSON.parse(t)); } catch { erro(new Erro(400, 'JSON inválido')); }
      });
      req.on('error', erro);
    });
  }

  return async function app(req, res) {
    const inicio = Date.now();
    let status = 200, saida;
    try {
      const caminho = new URL(req.url, 'http://x').pathname;
      confereAcesso(req);
      const metodo = req.method === 'HEAD' ? 'GET' : req.method;
      let rota = null, params = [];
      for (const [m, re, fnc] of rotas) {
        const achou = caminho.match(re);
        if (achou) { if (m === metodo) { rota = fnc; params = achou.slice(1).map(decodeURIComponent); break; } rota = rota || 'metodo'; }
      }
      if (!rota) falha(404, 'Não encontrado');
      if (rota === 'metodo') falha(405, 'Método não permitido');
      const corpo = ['POST', 'PUT', 'PATCH'].includes(metodo) ? await lerCorpo(req) : undefined;
      if (['POST', 'PUT', 'PATCH'].includes(metodo) && corpo === undefined) falha(400, 'Corpo vazio');
      const p = caminho === '/api/saude' ? null : await perfil();
      saida = await rota({ p, corpo, params, req });
    } catch (e) {
      status = e instanceof Erro ? e.status : 500;
      saida = { erro: e instanceof Erro ? e.message : 'Erro interno' };
      if (!(e instanceof Erro) || status >= 500) console.error(req.method, req.url, e.stack || e.message);
    }
    const corpoResp = JSON.stringify(saida ?? null);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(corpoResp);
    console.log(`${new Date().toISOString()} ${req.method} ${req.url.split('?')[0]} ${status} ${Date.now() - inicio}ms`);
  };
}

/* ---------- Início ---------- */
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const env = process.env;
  const faltando = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'PROSPEC_USER_ID', 'PROSPEC_FN_SECRET'].filter(k => !env[k]);
  if (faltando.length) { console.error('Faltam variáveis de ambiente:', faltando.join(', ')); process.exit(1); }
  if (!ehUuid(env.PROSPEC_USER_ID)) { console.error('PROSPEC_USER_ID precisa ser um UUID'); process.exit(1); }
  const porta = Number(env.PORT || 8083);
  const srv = http.createServer(criarApp(env));
  srv.requestTimeout = 60000;
  srv.listen(porta, '0.0.0.0', () => console.log(`Prospec API ouvindo em 0.0.0.0:${porta}`));
  const parar = () => srv.close(() => process.exit(0));
  process.on('SIGTERM', parar); process.on('SIGINT', parar);
}
