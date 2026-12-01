// Supabase falso para os testes: imita só o que o backend usa da API REST (/rest/v1) e das Edge Functions.
import http from 'node:http';

export const ORG = '11111111-1111-4111-8111-111111111111';
export const OUTRA_ORG = '22222222-2222-4222-8222-222222222222';
export const UID = '33333333-3333-4333-8333-333333333333';
export const LEAD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const LEAD_OUTRA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const IMOB = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const IMOB2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

export function criarFalso({ papel = 'admin', semColunas = [] } = {}) {
  const db = {
    perfis: [{ id: UID, org_id: ORG, papel, nome: 'Gabriel' }],
    organizacoes: [{ id: ORG, score_params: { peso_nota: 60, peso_volume: 40, ref_avaliacoes: 500, bayes: false, m: 20 } }],
    configuracoes: [{ user_id: UID, casa_endereco: 'Rua A', casa_lat: -23.2, casa_lng: -45.9, regras_agenda: { lim_busca: 31 } }],
    imobiliarias: [{ id: IMOB, nome: 'Imob 1', cidade: 'São José dos Campos', uf: 'SP' }, { id: IMOB2, nome: 'Imob 2', cidade: 'Taubaté', uf: 'SP' }],
    leads: [
      { id: LEAD, org_id: ORG, imobiliaria_id: IMOB, estagio: 'novo', score: 70, notas: '', contatos: [], indicado_por: null },
      { id: LEAD_OUTRA, org_id: OUTRA_ORG, imobiliaria_id: IMOB2, estagio: 'novo', score: 50, notas: 'segredo', contatos: [] },
    ],
    interacoes: [{ lead_id: LEAD, org_id: ORG, texto: 'Ligação', canal: 'ligacao', criado_em: '2026-12-01T10:00:00Z' }],
    uso_api: [],
  };
  const pedidos = [];
  let seq = 100;
  const filtrar = (linhas, params) => linhas.filter(l => [...params].every(([k, v]) => {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) return true;
    const [op, ...resto] = v.split('.'), val = resto.join('.');
    if (op === 'eq') return String(l[k]) === val;
    if (op === 'gte') return String(l[k]) >= val;
    return false;
  }));
  const responder = (res, status, dados) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(dados === undefined ? '' : JSON.stringify(dados)); };

  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', b => corpo += b);
    req.on('end', () => {
      const u = new URL(req.url, 'http://x'), json = corpo ? JSON.parse(corpo) : undefined;
      pedidos.push({ metodo: req.method, caminho: u.pathname, params: Object.fromEntries(u.searchParams), headers: req.headers, corpo: json });
      if (req.headers.apikey !== 'chave-servico') return responder(res, 401, { message: 'Invalid API key' });

      const fn = u.pathname.match(/^\/functions\/v1\/(.+)$/);
      if (fn) {
        if (req.headers['x-prospec-secret'] !== 'segredo-fn') return responder(res, 401, { erro: 'Não autorizado' });
        if (fn[1] === 'places-search') return responder(res, 200, { resultados: [{ id: IMOB2, nome: 'Imob 2', na_base: false }], nextPageToken: null });
        if (fn[1] === 'place-reviews') return responder(res, 200, { atualizadas: [{ id: IMOB }], falhas: 1, limite: false });
        if (fn[1] === 'geocode') return responder(res, 502, { erro: 'Google: Quota exceeded (RESOURCE_EXHAUSTED)' });
        return responder(res, 200, { ordem: [0], legs: [{ min: 10, km: 5 }, { min: 10, km: 5 }], km_total: 10, polyline: null, transito: true });
      }
      const rpc = u.pathname.match(/^\/rest\/v1\/rpc\/(.+)$/);
      if (rpc) {
        if (rpc[1] === 'recalcular_scores') return responder(res, 200, null);
        if (rpc[1] === 'salvar_score_params') return responder(res, 200, { ...json.p, peso_volume: 100 - json.p.peso_nota });
        if (rpc[1] === 'criar_lead_manual') { const id = 'eeeeeeee-eeee-4eee-8eee-' + String(seq++).padStart(12, '0'); db.leads.push({ id, org_id: ORG, estagio: 'novo', score: 40, indicado_por: json.p_indicado_por }); return responder(res, 200, id); }
        return responder(res, 404, { message: 'função não existe' });
      }
      const tab = u.pathname.match(/^\/rest\/v1\/(\w+)$/)?.[1];
      if (!tab || !db[tab]) return responder(res, 404, { message: 'tabela não existe' });
      const sel = u.searchParams.get('select') || '';
      const falta = semColunas.find(c => tab === 'leads' && sel.split(',').includes(c));
      if (falta) return responder(res, 400, { code: '42703', message: `column leads.${falta} does not exist` });
      const linhas = filtrar(db[tab], u.searchParams);
      if (req.method === 'GET') {
        let saida = linhas.map(l => ({ ...l }));
        if (tab === 'leads' && sel.includes('imobiliarias(')) saida = saida.map(l => ({ ...l, imobiliarias: db.imobiliarias.find(i => i.id === l.imobiliaria_id) || null }));
        return responder(res, 200, saida);
      }
      if (req.method === 'PATCH') { linhas.forEach(l => Object.assign(l, json)); return responder(res, 200, linhas.map(l => ({ id: l.id }))); }
      if (req.method === 'DELETE') { db[tab] = db[tab].filter(l => !linhas.includes(l)); return responder(res, 200, linhas.map(l => ({ id: l.id }))); }
      if (req.method === 'POST') {
        const novas = (Array.isArray(json) ? json : [json]).map(l => ({ id: l.id || 'ffffffff-ffff-4fff-8fff-' + String(seq++).padStart(12, '0'), criado_em: new Date().toISOString(), ...l }));
        if (u.searchParams.get('on_conflict')) { const k = u.searchParams.get('on_conflict'); novas.forEach(n => { const ex = db[tab].find(l => l[k] === n[k]); ex ? Object.assign(ex, n) : db[tab].push(n); }); }
        else db[tab].push(...novas);
        return responder(res, 201, (req.headers.prefer || '').includes('return=representation') ? novas.map(n => ({ id: n.id })) : undefined);
      }
      responder(res, 405, { message: 'método' });
    });
  });
  return { srv, db, pedidos };
}
