# Prospecção de Imobiliárias

App web em HTML para prospecção ativa de imobiliárias por cidade: buscar os leads, ver os melhores, fazer contato, montar a rota do dia e levar tudo para o calendário.

## Estado atual (v0.2)
- Arquivo único: `index.html`, sem build. Publica no Netlify a partir do GitHub.
- Login por link no e-mail (Supabase Auth). Dados no Supabase, projeto `prospeccao-imobiliaria` (região São Paulo).
- Busca real no Google Maps pela função `places-search` (Supabase Edge Function). A chave do Google fica no secret `GOOGLE_MAPS_KEY`, nunca no site.
- Score de prioridade calculado no banco; mudanças de estágio entram no histórico automaticamente.
- Rota do dia ainda usa tempos estimados (próximo passo: Routes API).
- Identidade visual alternável entre Original e MAIZ em Configurações.

## Páginas
1. **Busca**: digita a cidade, marca as imobiliárias e salva como leads.
2. **Ranking**: prioridade = nota do Google (60%) + volume de avaliações (40%), filtro por cidade.
3. **Funil**: Novo, Contatado, Respondeu, Reunião marcada, Reunião feita.
4. **Ficha**: contato, WhatsApp, mapa, comentários do Google, anotações, data da reunião e histórico.
5. **Agenda**: reuniões marcadas, por dia.
6. **Rota do dia**: cidade + data, ordem otimizada saindo de casa e voltando, linha do tempo, mapa, botão para aplicar os horários aos leads e exportar .ics para o calendário.
7. **Configurações**: endereço e coordenadas de casa, regras da agenda, velocidades, backup.

## Regras da agenda
- Primeira reunião entre 9h30 e 10h, conforme o tempo de viagem (não sair de casa antes do horário mínimo configurado).
- Cada reunião dura 1h30.
- Almoço de 1h, flexível na janela das 12h às 14h: começa ao fim da reunião que cair nessa faixa (ex.: 12h30) e a próxima reunião vem depois do almoço + deslocamento (ex.: 14h).
- Intervalo mínimo de 15 min entre compromissos; horários arredondados para múltiplos de 15 min.
- Depois da última reunião, viagem de volta para casa.
- O calendário recebe blocos separados: viagem de ida, deslocamentos, reuniões, almoço e volta.

## Roadmap
1. Publicar no GitHub + Netlify (ver `PASSO-A-PASSO.md`).
2. Ligar a Google Places API (New) na Busca: nome, endereço, telefone, site, nota, nº de avaliações, comentários, coordenadas.
3. Ligar a Routes API na Rota do dia: tempos reais de trânsito e geocodificação do endereço de casa.
4. Supabase: tabela de leads, login e sincronização entre celular e computador.
5. Envio direto ao Google Calendar.
6. Futuro: incluir corretores autônomos (campo `tipo` já existe em cada lead).

## Estrutura de um lead
```json
{ "id": "...", "nome": "...", "cidade": "...", "tipo": "Imobiliária",
  "nota": 4.6, "avaliacoes": 210, "telefone": "(12) 9xxxx-xxxx",
  "endereco": "...", "lat": -23.18, "lng": -45.88,
  "comentarios": ["..."], "estagio": "Novo", "notas": "",
  "historico": [{ "d": "data ISO", "t": "texto" }], "reuniao": "2026-11-03T09:30" }
```

## Código completo (index.html)
```html
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Prospecção de Imobiliárias</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">
<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"></script>
<style>
:root{--bg:#f5f5f7;--card:#fff;--text:#1d1d1f;--muted:#6e6e73;--line:#d2d2d7;--accent:#0071e3;--soft:#e8f2fd;--green:#248a3d;--orange:#c93400;--purple:#8944ab;--font:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Helvetica,Arial,sans-serif;color-scheme:light}
[data-theme="maiz"]{--accent:#EA5B0C;--soft:#fdeee5;--text:#181B1C;--muted:#575756;--line:#E7E6E6;--font:"Inter","Helvetica Neue",Arial,sans-serif}
@media (prefers-color-scheme:dark){
:root{--bg:#000;--card:#1c1c1e;--text:#f5f5f7;--muted:#98989d;--line:#38383a;--accent:#2997ff;--soft:#0b2a4a;--green:#30d158;--orange:#ff9f0a;--purple:#bf5af2;color-scheme:dark}
[data-theme="maiz"]{--accent:#ff7a2f;--soft:#3a1d0c;--text:#f5f5f7;--muted:#a3a3a2;--line:#3a3a3a}}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--bg);color:var(--text);font:17px/1.47 var(--font);-webkit-font-smoothing:antialiased;padding-bottom:env(safe-area-inset-bottom,0px)}
header{position:sticky;top:0;z-index:50;background:color-mix(in srgb,var(--bg) 78%,transparent);backdrop-filter:saturate(180%) blur(20px);-webkit-backdrop-filter:saturate(180%) blur(20px);border-bottom:1px solid var(--line);padding-top:env(safe-area-inset-top,0px)}
.bar{max-width:1080px;margin:0 auto;display:flex;align-items:center;gap:24px;padding:0 20px;height:52px}
.brand{font-weight:600;font-size:17px;white-space:nowrap}
nav{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}
nav::-webkit-scrollbar{display:none}
nav button{background:none;border:0;color:var(--muted);font:inherit;font-size:14px;padding:6px 12px;border-radius:980px;cursor:pointer;white-space:nowrap}
nav button.on{color:var(--text);background:var(--card)}
main{max-width:1080px;margin:0 auto;padding:40px 20px 80px}
.page{display:none}.page.on{display:block}
h1{font-size:clamp(34px,6vw,48px);line-height:1.08;letter-spacing:-.015em;font-weight:700;margin:0 0 8px}
.lead{color:var(--muted);font-size:19px;margin:0 0 32px;max-width:640px}
h2{font-size:21px;font-weight:600;margin:32px 0 12px}
.panel{background:var(--card);border-radius:18px;padding:24px}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
input,select,textarea{font:inherit;font-size:16px;color:var(--text);background:var(--card);border:1px solid var(--line);border-radius:12px;padding:11px 14px;min-width:0}
textarea{width:100%;min-height:90px;resize:vertical}
input:focus,select:focus,textarea:focus,button:focus-visible{outline:3px solid color-mix(in srgb,var(--accent) 45%,transparent);outline-offset:1px}
.btn{font:inherit;font-size:16px;border:0;border-radius:980px;padding:11px 22px;background:var(--accent);color:#fff;cursor:pointer}
.btn.ghost{background:transparent;color:var(--accent);padding:11px 6px}
.btn:disabled{opacity:.4;cursor:default}
.grow{flex:1 1 240px}
.list{list-style:none;margin:0;padding:0}
.item{display:flex;gap:14px;align-items:flex-start;padding:16px 0;border-bottom:1px solid var(--line)}
.item:last-child{border-bottom:0}
.item input[type=checkbox]{width:22px;height:22px;margin-top:3px;accent-color:var(--accent)}
.name{font-weight:600}
.meta{color:var(--muted);font-size:14px}
.star{color:var(--orange)}
.tag{display:inline-block;font-size:12px;padding:3px 9px;border-radius:980px;background:var(--soft);color:var(--accent);margin-left:6px;vertical-align:2px}
.empty{color:var(--muted);text-align:center;padding:48px 16px}
.err{color:var(--orange);font-size:15px;margin-top:12px}
table{width:100%;border-collapse:collapse;font-size:15px}
th{text-align:left;color:var(--muted);font-weight:500;font-size:13px;padding:8px 10px;border-bottom:1px solid var(--line)}
td{padding:14px 10px;border-bottom:1px solid var(--line);vertical-align:middle}
tr.click{cursor:pointer}tr.click:hover td{background:var(--bg)}
.scorebar{height:6px;border-radius:3px;background:var(--line);width:110px;overflow:hidden}
.scorebar i{display:block;height:100%;background:var(--accent)}
.scroll{overflow-x:auto}
.board{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(220px,1fr);gap:14px;overflow-x:auto;padding-bottom:8px}
.col{background:var(--card);border-radius:18px;padding:14px;min-height:200px}
.col h3{font-size:14px;font-weight:600;margin:2px 4px 12px;display:flex;justify-content:space-between}
.col h3 span{color:var(--muted);font-weight:400}
.card{background:var(--bg);border-radius:12px;padding:12px;margin-bottom:10px;cursor:pointer;border:1px solid transparent}
.card:hover{border-color:var(--line)}
.card .name{font-size:15px}
.card select{margin-top:8px;width:100%;font-size:13px;padding:6px 8px}
dialog{border:0;border-radius:22px;padding:0;width:min(560px,94vw);background:var(--card);color:var(--text)}
dialog::backdrop{background:rgba(0,0,0,.35);backdrop-filter:blur(4px)}
.dlg{padding:28px;max-height:86vh;overflow:auto}
.dlg h2{margin-top:0;font-size:26px}
.field{margin:16px 0}
.field label{display:block;font-size:13px;color:var(--muted);margin-bottom:6px}
.field input,.field select{width:100%}
.links a{color:var(--accent);text-decoration:none;margin-right:16px;font-size:15px}
.quote{font-size:15px;color:var(--muted);border-left:3px solid var(--line);padding-left:12px;margin:8px 0}
.day{margin-bottom:28px}
.day h3{font-size:15px;color:var(--muted);font-weight:500;margin:0 0 8px}
.split{display:grid;grid-template-columns:1fr 1fr;gap:20px}
@media (max-width:820px){.split{grid-template-columns:1fr}}
#map{height:420px;border-radius:18px;background:var(--card);overflow:hidden}
.tl{list-style:none;margin:0;padding:0}
.tl li{display:grid;grid-template-columns:96px 1fr;gap:12px;padding:12px 0;border-bottom:1px solid var(--line)}
.tl .t{font-variant-numeric:tabular-nums;font-size:14px;color:var(--muted)}
.tl .k{font-size:12px;font-weight:600}
.k.reuniao{color:var(--accent)}.k.viagem,.k.volta{color:var(--purple)}.k.deslocamento{color:var(--muted)}.k.almoco{color:var(--green)}
.stats{display:flex;gap:28px;flex-wrap:wrap;margin:8px 0 20px}
.stats b{display:block;font-size:28px;font-weight:600;letter-spacing:-.01em}
.stats span{font-size:13px;color:var(--muted)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 20px}
.note{font-size:14px;color:var(--muted);margin-top:12px}
.seg{display:inline-flex;background:var(--bg);border-radius:980px;padding:3px}
.seg button{font:inherit;font-size:14px;border:0;background:none;color:var(--muted);padding:7px 16px;border-radius:980px;cursor:pointer}
.seg button.on{background:var(--card);color:var(--text);box-shadow:0 1px 3px rgba(0,0,0,.12)}
.login{max-width:440px;margin:12vh auto 0}
.toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:var(--text);color:var(--bg);padding:10px 20px;border-radius:980px;font-size:15px;opacity:0;transition:opacity .25s;pointer-events:none;z-index:99}
.toast.on{opacity:1}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
</head>
<body>
<header><div class="bar"><div class="brand">Prospecção</div>
<nav id="nav" hidden>
<button data-p="busca" class="on">Busca</button><button data-p="ranking">Ranking</button><button data-p="funil">Funil</button><button data-p="agenda">Agenda</button><button data-p="rota">Rota do dia</button><button data-p="config">Configurações</button>
</nav></div></header>

<main>
<section id="p-login" class="page">
<div class="login">
<h1>Entre para continuar.</h1>
<p class="lead">Digite seu e-mail. Você recebe um link de acesso, sem senha.</p>
<div class="panel">
<div class="field" style="margin-top:0"><label for="email">E-mail</label><input id="email" type="email" autocomplete="email" placeholder="voce@empresa.com.br"></div>
<button class="btn" id="enviarLink" style="width:100%">Enviar link de acesso</button>
<p class="note" id="loginMsg"></p>
</div></div>
</section>

<section id="p-carregando" class="page on"><p class="empty">Carregando…</p></section>

<section id="p-busca" class="page">
<h1>Encontre as imobiliárias da cidade.</h1>
<p class="lead">Resultados direto do Google Maps. Marque as que interessam e salve como leads.</p>
<div class="panel">
<div class="row"><input id="cidade" class="grow" placeholder="Ex.: São José dos Campos"><select id="uf" aria-label="Estado"></select><button class="btn" id="buscar">Buscar</button></div>
<p class="err" id="buscaErr" hidden></p>
<ul class="list" id="resultados"></ul>
<div class="row" id="addRow" style="display:none;margin-top:16px"><button class="btn" id="addLeads">Salvar como leads</button><span class="meta" id="selCount"></span><span class="grow"></span><button class="btn ghost" id="maisRes" hidden>Carregar mais resultados</button></div>
</div>
</section>

<section id="p-ranking" class="page">
<h1>As melhores primeiro.</h1>
<p class="lead">A prioridade combina a nota do Google (60%) e o volume de avaliações (40%).</p>
<div class="row" style="margin-bottom:16px"><select id="rkCidade"></select></div>
<div class="panel scroll"><table><thead><tr><th>#</th><th>Imobiliária</th><th>Nota</th><th>Avaliações</th><th>Prioridade</th><th>Estágio</th></tr></thead><tbody id="rkBody"></tbody></table></div>
</section>

<section id="p-funil" class="page">
<h1>Funil de contato.</h1>
<p class="lead">Mude o estágio pelo seletor do card. Toque no card para abrir a ficha.</p>
<div class="board" id="board"></div>
</section>

<section id="p-agenda" class="page">
<h1>Reuniões marcadas.</h1>
<p class="lead">Tudo que tem data na ficha aparece aqui, por dia.</p>
<div id="agendaList"></div>
</section>

<section id="p-rota" class="page">
<h1>Rota do dia.</h1>
<p class="lead">Escolha a cidade e o dia. O app ordena as visitas pelo menor trajeto saindo de casa e monta os horários a sugerir para cada imobiliária.</p>
<div class="panel">
<div class="row"><select id="rtCidade" class="grow"></select><input type="date" id="rtData"><button class="btn" id="gerarRota">Montar rota</button></div>
<ul class="list" id="rtLeads"></ul>
</div>
<div id="rtOut" style="display:none">
<h2>Resumo</h2>
<div class="stats" id="rtStats"></div>
<div class="split"><div id="map"></div><div class="panel"><ul class="tl" id="timeline"></ul></div></div>
<div class="row" style="margin-top:20px"><button class="btn" id="aplicar">Aplicar horários aos leads</button><button class="btn ghost" id="ics">Baixar para o calendário (.ics)</button></div>
<p class="note">Tempos estimados pela distância em linha reta. Com a Routes API do Google, passam a ser os tempos reais de trânsito.</p>
</div>
</section>

<section id="p-config" class="page">
<h1>Configurações.</h1>
<p class="lead" id="cfgQuem"></p>
<div class="panel">
<h2 style="margin-top:0">Identidade visual</h2>
<div class="seg" id="temaSeg"><button data-t="original">Original</button><button data-t="maiz">MAIZ</button></div>
<h2>Ponto de partida</h2>
<div class="field"><label>Endereço de casa</label><input id="cfEnd" placeholder="Rua, número, bairro, cidade"></div>
<div class="grid2">
<div class="field"><label>Latitude de casa</label><input id="cfLat" type="number" step="any"></div>
<div class="field"><label>Longitude de casa</label><input id="cfLng" type="number" step="any"></div>
</div>
<p class="note">No Google Maps, toque e segure sobre a casa e copie os números que aparecem. Na próxima versão o endereço vira coordenadas sozinho.</p>
<h2>Agenda</h2>
<div class="grid2">
<div class="field"><label>Primeira reunião a partir de</label><input id="cfJIni" type="time"></div>
<div class="field"><label>Primeira reunião no máximo às</label><input id="cfJFim" type="time"></div>
<div class="field"><label>Não sair de casa antes de</label><input id="cfSaida" type="time"></div>
<div class="field"><label>Duração da reunião (min)</label><input id="cfDur" type="number" min="15" step="15"></div>
<div class="field"><label>Almoço: janela começa</label><input id="cfAIni" type="time"></div>
<div class="field"><label>Almoço: janela termina</label><input id="cfAFim" type="time"></div>
<div class="field"><label>Duração do almoço (min)</label><input id="cfADur" type="number" min="15" step="15"></div>
<div class="field"><label>Intervalo mínimo entre compromissos (min)</label><input id="cfFolga" type="number" min="0" step="5"></div>
</div>
<h2>Velocidades médias</h2>
<div class="grid2">
<div class="field"><label>Dentro da cidade (km/h)</label><input id="cfVC" type="number"></div>
<div class="field"><label>Estrada (km/h)</label><input id="cfVE" type="number"></div>
</div>
<div class="row" style="margin-top:12px"><button class="btn" id="salvarCfg">Salvar configurações</button></div>
<h2>Conta</h2>
<div class="row"><button class="btn ghost" id="exportar">Exportar leads (.json)</button><button class="btn ghost" id="sair" style="color:var(--orange)">Sair</button></div>
</div>
</section>
</main>

<dialog id="dlg"><div class="dlg" id="dlgBody"></div></dialog>
<div class="toast" id="toast"></div>

<script>
/* ---------- Supabase ---------- */
const SB_URL='https://uzwgtopkozvnkpihyrow.supabase.co';
const SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV6d2d0b3Brb3p2bmtwaWh5cm93Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyMTQ5MDYsImV4cCI6MjEwODc5MDkwNn0.cr3egXtp2RLRSojvgAcDnoPbRBykrplUkDIUkSgqsew';
const sb=window.supabase.createClient(SB_URL,SB_KEY);

const $=s=>document.querySelector(s);
const local={get(k,d){try{return localStorage.getItem(k)??d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
const DEF={end:'',lat:-23.5505,lng:-46.6333,jIni:'09:30',jFim:'10:00',saida:'06:30',dur:90,aIni:'12:00',aFim:'14:00',aDur:60,folga:15,vc:30,ve:80};
const RMAP={jIni:'janela_ini',jFim:'janela_fim',saida:'saida_min',dur:'dur_reuniao',aIni:'almoco_ini',aFim:'almoco_fim',aDur:'almoco_dur',folga:'folga',vc:'vel_cidade',ve:'vel_estrada'};
let cfg={...DEF},me=null,leads=[],results=[],nextToken=null,rota=null,map=null,page='busca',booted=false;
const ST=[['novo','Novo'],['contatado','Contatado'],['respondeu','Respondeu'],['reuniao_marcada','Reunião marcada'],['reuniao_feita','Reunião feita'],['parceria','Parceria'],['perdido','Perdido']];
const LAB=Object.fromEntries(ST),IDX=Object.fromEntries(ST.map((s,i)=>[s[0],i]));
const UFS='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toMin=s=>{const[h,m]=s.split(':').map(Number);return h*60+m};
const fmt=m=>{m=Math.round(m);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
const up15=m=>Math.ceil(m/15)*15;
const nota=n=>n==null?'–':Number(n).toFixed(1);
const toLocalInput=iso=>{if(!iso)return'';const d=new Date(iso);return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const scoreOf=(n,a)=>Math.round(60*(Number(n)||0)/5+40*Math.min(Math.log10((a||0)+1)/Math.log10(500),1));
function hash(s){let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('on');clearTimeout(el._t);el._t=setTimeout(()=>el.classList.remove('on'),2400)}
function fail(e,ctx){console.error(ctx,e);toast((ctx?ctx+': ':'')+(e?.message||'erro inesperado'))}
const accent=()=>getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()||'#0071e3';

/* ---------- Tema ---------- */
function setTema(t){document.documentElement.dataset.theme=t;local.set('tema',t);document.querySelectorAll('#temaSeg button').forEach(b=>b.classList.toggle('on',b.dataset.t===t))}
setTema(local.get('tema','original'));
$('#temaSeg').onclick=e=>{const b=e.target.closest('button');if(b)setTema(b.dataset.t)};

/* ---------- Login ---------- */
$('#enviarLink').onclick=async()=>{
  const email=$('#email').value.trim();if(!email){$('#loginMsg').textContent='Digite seu e-mail.';return}
  $('#enviarLink').disabled=true;
  const {error}=await sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+location.pathname}});
  $('#enviarLink').disabled=false;
  $('#loginMsg').textContent=error?'Não foi possível enviar: '+error.message:'Link enviado. Abra o e-mail neste mesmo aparelho e toque no link.';
};
$('#email').onkeydown=e=>{if(e.key==='Enter')$('#enviarLink').click()};
$('#sair').onclick=async()=>{await sb.auth.signOut();location.reload()};

async function boot(session){
  if(booted)return;booted=true;
  try{
    const uid=session.user.id;
    const {data:p,error:pe}=await sb.from('perfis').select('id,org_id,papel,nome').eq('id',uid).single();if(pe)throw pe;
    me=p;
    const {data:c}=await sb.from('configuracoes').select('*').eq('user_id',uid).maybeSingle();
    if(c){cfg.end=c.casa_endereco||'';if(c.casa_lat!=null)cfg.lat=c.casa_lat;if(c.casa_lng!=null)cfg.lng=c.casa_lng;
      const r=c.regras_agenda||{};for(const[k,col]of Object.entries(RMAP))if(r[col]!=null)cfg[k]=r[col]}
    await loadLeads();
    $('#nav').hidden=false;$('#cfgQuem').textContent='Conectado como '+session.user.email+' · '+me.papel+'.';
    show('busca');
  }catch(e){booted=false;fail(e,'Erro ao carregar');showPage('login')}
}
function showPage(id){document.querySelectorAll('.page').forEach(s=>s.classList.toggle('on',s.id==='p-'+id))}

/* ---------- Dados ---------- */
async function loadLeads(){
  const {data,error}=await sb.from('leads').select('id,estagio,score,notas,reuniao_em,imobiliaria_id,imobiliarias(nome,cidade,uf,endereco,lat,lng,telefone,site,nota,avaliacoes,comentarios)').order('score',{ascending:false});
  if(error)throw error;
  leads=data.map(r=>{const i=r.imobiliarias||{};return{id:r.id,imobId:r.imobiliaria_id,score:r.score,estagio:r.estagio,notas:r.notas||'',reuniao:toLocalInput(r.reuniao_em),
    nome:i.nome,cidade:i.cidade||'',uf:i.uf||'',endereco:i.endereco||'',lat:i.lat,lng:i.lng,telefone:i.telefone||'',site:i.site||'',nota:i.nota,avaliacoes:i.avaliacoes||0,comentarios:i.comentarios||[]}});
}
const cities=()=>[...new Set(leads.map(l=>l.cidade))].filter(Boolean).sort();
async function updLead(id,patch){const {error}=await sb.from('leads').update(patch).eq('id',id);if(error)throw error}

/* ---------- Busca ---------- */
$('#uf').innerHTML=UFS.map(u=>`<option ${u==='SP'?'selected':''}>${u}</option>`).join('');
function renderBusca(){
  const ul=$('#resultados');
  if(!results.length){ul.innerHTML='<li class="empty">Digite uma cidade e toque em Buscar.</li>';$('#addRow').style.display='none';return}
  ul.innerHTML=results.map(r=>{const na=r.na_base||leads.some(l=>l.imobId===r.id);return `<li class="item"><input type="checkbox" data-id="${r.id}" ${na?'checked disabled':''} aria-label="Selecionar ${esc(r.nome)}"><div><div class="name">${esc(r.nome)}${na?'<span class="tag">Na base</span>':''}</div><div class="meta"><span class="star">★</span> ${nota(r.nota)} (${r.avaliacoes} avaliações) · prioridade ${scoreOf(r.nota,r.avaliacoes)}</div><div class="meta">${esc(r.endereco)}${r.telefone?' · '+esc(r.telefone):''}</div></div></li>`}).join('');
  $('#addRow').style.display='flex';$('#maisRes').hidden=!nextToken;updSel();
}
function updSel(){const n=document.querySelectorAll('#resultados input:checked:not(:disabled)').length;$('#selCount').textContent=n?n+' selecionada'+(n>1?'s':''):'';$('#addLeads').disabled=!n}
async function buscar(mais){
  const cidade=$('#cidade').value.trim();if(!cidade)return;
  const btn=mais?$('#maisRes'):$('#buscar');btn.disabled=true;const txt=btn.textContent;btn.textContent='Buscando…';$('#buscaErr').hidden=true;
  try{
    const {data,error}=await sb.functions.invoke('places-search',{body:{cidade,uf:$('#uf').value,pageToken:mais?nextToken:undefined}});
    if(error){let msg=error.message;try{const j=await error.context.json();msg=j.erro||msg}catch(_){}throw new Error(msg)}
    results=mais?results.concat(data.resultados):data.resultados;nextToken=data.nextPageToken;
    if(!results.length){$('#buscaErr').textContent='Nenhuma imobiliária encontrada. Confira o nome da cidade e o estado.';$('#buscaErr').hidden=false}
    renderBusca();
  }catch(e){$('#buscaErr').textContent='A busca falhou: '+e.message;$('#buscaErr').hidden=false}
  finally{btn.disabled=false;btn.textContent=txt}
}
$('#buscar').onclick=()=>{nextToken=null;buscar(false)};
$('#maisRes').onclick=()=>buscar(true);
$('#cidade').onkeydown=e=>{if(e.key==='Enter')$('#buscar').click()};
$('#resultados').onchange=updSel;
$('#addLeads').onclick=async()=>{
  const ids=[...document.querySelectorAll('#resultados input:checked:not(:disabled)')].map(i=>i.dataset.id);if(!ids.length)return;
  $('#addLeads').disabled=true;
  const {error}=await sb.from('leads').insert(ids.map(id=>({org_id:me.org_id,imobiliaria_id:id,responsavel_id:me.id})));
  if(error){fail(error,'Não salvou');updSel();return}
  await loadLeads();renderBusca();toast(ids.length+' lead'+(ids.length>1?'s':'')+' salvo'+(ids.length>1?'s':''));
};

/* ---------- Ranking ---------- */
function renderRanking(){
  const sel=$('#rkCidade'),cur=sel.value;
  sel.innerHTML='<option value="">Todas as cidades</option>'+cities().map(c=>`<option ${c===cur?'selected':''}>${esc(c)}</option>`).join('');
  const list=leads.filter(l=>!sel.value||l.cidade===sel.value).sort((a,b)=>b.score-a.score);
  $('#rkBody').innerHTML=list.length?list.map((l,i)=>`<tr class="click" data-id="${l.id}"><td>${i+1}</td><td><div class="name">${esc(l.nome)}</div><div class="meta">${esc(l.cidade)}</div></td><td><span class="star">★</span> ${nota(l.nota)}</td><td>${l.avaliacoes}</td><td><div class="row" style="gap:8px"><div class="scorebar"><i style="width:${l.score}%"></i></div>${l.score}</div></td><td class="meta">${LAB[l.estagio]}</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Nenhum lead ainda. Comece pela Busca.</td></tr>';
}
$('#rkCidade').onchange=renderRanking;
$('#rkBody').onclick=e=>{const tr=e.target.closest('tr[data-id]');if(tr)openFicha(tr.dataset.id)};

/* ---------- Funil ---------- */
function renderFunil(){
  $('#board').innerHTML=ST.map(([k,lab])=>{const it=leads.filter(l=>l.estagio===k);
    return `<div class="col"><h3>${lab}<span>${it.length}</span></h3>${it.map(l=>`<div class="card" data-id="${l.id}"><div class="name">${esc(l.nome)}</div><div class="meta">${esc(l.cidade)} · <span class="star">★</span> ${nota(l.nota)}</div><select data-id="${l.id}" aria-label="Estágio">${ST.map(([x,xl])=>`<option value="${x}" ${x===k?'selected':''}>${xl}</option>`).join('')}</select></div>`).join('')}</div>`}).join('');
}
$('#board').onclick=e=>{if(e.target.tagName==='SELECT')return;const c=e.target.closest('.card');if(c)openFicha(c.dataset.id)};
$('#board').onchange=async e=>{const l=leads.find(x=>x.id===e.target.dataset.id);const old=l.estagio;l.estagio=e.target.value;renderFunil();
  try{await updLead(l.id,{estagio:l.estagio})}catch(err){l.estagio=old;renderFunil();fail(err,'Não salvou')}};

/* ---------- Ficha ---------- */
async function openFicha(id){
  const l=leads.find(x=>x.id===id);if(!l)return;
  const tel=l.telefone.replace(/\D/g,'');
  const gm='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(l.nome+' '+l.endereco);
  const {data:hist}=await sb.from('interacoes').select('texto,canal,criado_em').eq('lead_id',id).order('criado_em',{ascending:false});
  const coms=(l.comentarios||[]).map(c=>typeof c==='string'?c:(c.texto||c.text||'')).filter(Boolean);
  $('#dlgBody').innerHTML=`<h2>${esc(l.nome)}</h2>
  <div class="meta"><span class="star">★</span> ${nota(l.nota)} (${l.avaliacoes} avaliações) · prioridade ${l.score}</div>
  <p>${esc(l.endereco)}<br>${esc(l.telefone||'Sem telefone no Google')}</p>
  <div class="links">${tel?`<a href="https://wa.me/55${tel}" target="_blank" rel="noopener">WhatsApp</a><a href="tel:${tel}">Ligar</a>`:''}<a href="${gm}" target="_blank" rel="noopener">Ver no mapa</a>${l.site?`<a href="${esc(l.site)}" target="_blank" rel="noopener">Site</a>`:''}</div>
  ${coms.map(c=>`<p class="quote">${esc(c)}</p>`).join('')}
  <div class="field"><label>Estágio</label><select id="fEst">${ST.map(([x,xl])=>`<option value="${x}" ${x===l.estagio?'selected':''}>${xl}</option>`).join('')}</select></div>
  <div class="field"><label>Reunião</label><input type="datetime-local" id="fReu" value="${l.reuniao||''}"></div>
  <div class="field"><label>Anotações</label><textarea id="fNot">${esc(l.notas)}</textarea></div>
  <div class="field"><label>Registrar contato</label><div class="row"><select id="fCanal"><option value="whatsapp">WhatsApp</option><option value="ligacao">Ligação</option><option value="email">E-mail</option><option value="visita">Visita</option></select><input id="fHist" class="grow" placeholder="Ex.: Pediu retorno na sexta"><button class="btn ghost" id="fAdd">Registrar</button></div></div>
  <ul class="list">${(hist||[]).map(h=>`<li class="meta" style="padding:6px 0">${new Date(h.criado_em).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}: ${esc(h.texto)}</li>`).join('')}</ul>
  <div class="row" style="justify-content:space-between;margin-top:20px">${me.papel==='admin'?'<button class="btn ghost" id="fDel" style="color:var(--orange)">Remover lead</button>':'<span></span>'}<div class="row"><button class="btn ghost" id="fClose">Cancelar</button><button class="btn" id="fSave">Salvar</button></div></div>`;
  $('#fAdd').onclick=async()=>{const t=$('#fHist').value.trim();if(!t)return;
    const {error}=await sb.from('interacoes').insert({lead_id:id,org_id:me.org_id,autor_id:me.id,canal:$('#fCanal').value,texto:t});
    if(error)return fail(error,'Não registrou');openFicha(id)};
  $('#fClose').onclick=()=>$('#dlg').close();
  if($('#fDel'))$('#fDel').onclick=async()=>{if(!confirm('Remover '+l.nome+'?'))return;const {error}=await sb.from('leads').delete().eq('id',id);if(error)return fail(error,'Não removeu');await loadLeads();$('#dlg').close();refresh()};
  $('#fSave').onclick=async()=>{const reu=$('#fReu').value;
    try{await updLead(id,{estagio:$('#fEst').value,notas:$('#fNot').value,reuniao_em:reu?new Date(reu).toISOString():null});
      if(reu&&reu!==l.reuniao)await sb.from('interacoes').insert({lead_id:id,org_id:me.org_id,autor_id:me.id,canal:'sistema',texto:'Reunião marcada para '+new Date(reu).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})});
      await loadLeads();$('#dlg').close();refresh();toast('Ficha salva')}catch(e){fail(e,'Não salvou')}};
  if(!$('#dlg').open)$('#dlg').showModal();
}

/* ---------- Agenda ---------- */
function renderAgenda(){
  const it=leads.filter(l=>l.reuniao).sort((a,b)=>a.reuniao.localeCompare(b.reuniao));
  if(!it.length){$('#agendaList').innerHTML='<div class="panel empty">Nenhuma reunião marcada. Marque pela ficha da imobiliária ou pela Rota do dia.</div>';return}
  const days={};it.forEach(l=>{(days[l.reuniao.slice(0,10)]??=[]).push(l)});
  $('#agendaList').innerHTML=Object.entries(days).map(([d,ls])=>`<div class="day"><h3>${new Date(d+'T12:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})}</h3><div class="panel"><ul class="list">${ls.map(l=>`<li class="item" style="cursor:pointer" data-id="${l.id}"><div style="font-variant-numeric:tabular-nums;font-weight:600;width:56px">${l.reuniao.slice(11,16)}</div><div><div class="name">${esc(l.nome)}</div><div class="meta">${esc(l.endereco)}</div></div></li>`).join('')}</ul></div></div>`).join('');
}
$('#agendaList').onclick=e=>{const li=e.target.closest('[data-id]');if(li)openFicha(li.dataset.id)};

/* ---------- Rota do dia ---------- */
function km(a,b){const R=6371,t=x=>x*Math.PI/180,dl=t(b.lat-a.lat),dg=t(b.lng-a.lng);const h=Math.sin(dl/2)**2+Math.cos(t(a.lat))*Math.cos(t(b.lat))*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(h))*1.3}
function mins(a,b){const d=km(a,b);return d/(d>25?cfg.ve:cfg.vc)*60}
function renderRotaSel(){
  const sel=$('#rtCidade'),cur=sel.value;
  sel.innerHTML=cities().map(c=>`<option ${c===cur?'selected':''}>${esc(c)}</option>`).join('')||'<option value="">Salve leads primeiro</option>';
  if(!$('#rtData').value){const d=new Date();d.setDate(d.getDate()+7);$('#rtData').value=d.toISOString().slice(0,10)}
  const date=$('#rtData').value;
  const ls=leads.filter(l=>l.cidade===sel.value&&l.lat!=null).sort((a,b)=>b.score-a.score);
  const pre=ls.filter(l=>l.reuniao.startsWith(date)||l.estagio==='reuniao_marcada');
  const marc=pre.length?pre.map(l=>l.id):ls.slice(0,4).map(l=>l.id);
  $('#rtLeads').innerHTML=ls.map(l=>`<li class="item"><input type="checkbox" value="${l.id}" ${marc.includes(l.id)?'checked':''} aria-label="Incluir ${esc(l.nome)}"><div><div class="name">${esc(l.nome)}</div><div class="meta">${LAB[l.estagio]} · prioridade ${l.score}</div></div></li>`).join('');
}
$('#rtCidade').onchange=renderRotaSel;$('#rtData').onchange=renderRotaSel;
function buildRoute(sel){
  const home={lat:+cfg.lat,lng:+cfg.lng};
  const left=[...sel],ord=[];let cur=home;
  while(left.length){let bi=0;left.forEach((l,i)=>{if(km(cur,l)<km(cur,left[bi]))bi=i});cur=left.splice(bi,1)[0];ord.push(cur)}
  const ev=[],dur=+cfg.dur,folga=+cfg.folga,aI=toMin(cfg.aIni),aF=toMin(cfg.aFim);
  const ida=mins(home,ord[0]);
  let t=toMin(cfg.jIni);
  if(t-ida-folga<toMin(cfg.saida))t=toMin(cfg.jFim);
  if(t-ida-folga<toMin(cfg.saida))t=up15(toMin(cfg.saida)+ida+folga);
  const sai=Math.floor((t-ida-folga)/5)*5;
  ev.push({k:'viagem',ini:sai,fim:sai+ida,tit:'Viagem de ida até '+ord[0].cidade,loc:cfg.end||'Casa'});
  let almoco=false,prev=null;
  ord.forEach(l=>{
    if(prev){const d=mins(prev,l);
      if(!almoco&&(t>=aI||t+folga+d+dur>aF)){const li=Math.max(t,aI);ev.push({k:'almoco',ini:li,fim:li+(+cfg.aDur),tit:'Almoço'});t=li+(+cfg.aDur);almoco=true}
      ev.push({k:'deslocamento',ini:t,fim:t+d,tit:'Deslocamento até '+l.nome});t=up15(t+d+folga)}
    ev.push({k:'reuniao',ini:t,fim:t+dur,tit:'Reunião: '+l.nome,loc:l.endereco,id:l.id});t+=dur;prev=l});
  const volta=mins(prev,home);ev.push({k:'volta',ini:t,fim:t+volta,tit:'Volta para casa',loc:cfg.end||'Casa'});
  let tot=km(home,ord[0])+km(prev,home);for(let i=1;i<ord.length;i++)tot+=km(ord[i-1],ord[i]);
  return {home,ord,ev,tot};
}
const LBL={viagem:'Viagem',deslocamento:'Deslocamento',reuniao:'Reunião',almoco:'Almoço',volta:'Volta'};
$('#gerarRota').onclick=()=>{
  const ids=[...document.querySelectorAll('#rtLeads input:checked')].map(i=>i.value);
  if(!ids.length){toast('Selecione ao menos uma imobiliária');return}
  rota=buildRoute(leads.filter(l=>ids.includes(l.id)));rota.data=$('#rtData').value;
  const ev=rota.ev;
  $('#rtStats').innerHTML=`<div><b>${fmt(ev[0].ini)}</b><span>Saída de casa</span></div><div><b>${rota.ord.length}</b><span>Reuniões</span></div><div><b>${fmt(ev.at(-1).fim)}</b><span>Chegada em casa</span></div><div><b>${Math.round(rota.tot)} km</b><span>Total estimado</span></div>`;
  $('#timeline').innerHTML=ev.map(e=>`<li><div class="t">${fmt(e.ini)} – ${fmt(e.fim)}</div><div><div class="k ${e.k}">${LBL[e.k]}</div><div>${esc(e.tit.replace(/^Reunião: /,''))}</div>${e.loc&&e.k==='reuniao'?`<div class="meta">${esc(e.loc)}</div>`:''}</div></li>`).join('');
  $('#rtOut').style.display='block';drawMap();
};
function drawMap(){
  const el=$('#map');
  if(!window.L){el.innerHTML='<div class="empty">Mapa indisponível.</div>';return}
  if(map){map.remove();map=null}
  map=L.map(el,{scrollWheelZoom:false});
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap',maxZoom:19}).addTo(map);
  const cor=accent(),pts=rota.ord.map(l=>[l.lat,l.lng]);
  rota.ord.forEach((l,i)=>L.marker([l.lat,l.lng],{icon:L.divIcon({className:'',html:`<div style="background:${cor};color:#fff;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font:600 13px sans-serif;border:2px solid #fff">${i+1}</div>`,iconSize:[26,26]})}).addTo(map).bindPopup(esc(l.nome)));
  L.polyline(pts,{color:cor,weight:3,dashArray:'6 6'}).addTo(map);
  map.fitBounds(L.latLngBounds(pts).pad(.25));
}
$('#aplicar').onclick=async()=>{
  try{await Promise.all(rota.ev.filter(e=>e.k==='reuniao').map(e=>{const l=leads.find(x=>x.id===e.id);const patch={reuniao_em:new Date(rota.data+'T'+fmt(e.ini)).toISOString()};if(IDX[l.estagio]<3)patch.estagio='reuniao_marcada';return updLead(l.id,patch)}));
    await loadLeads();toast('Horários aplicados à agenda')}catch(e){fail(e,'Não aplicou')}};
$('#ics').onclick=()=>{
  const d=rota.data.replace(/-/g,''),T=m=>d+'T'+fmt(m).replace(':','')+'00',x=s=>String(s).replace(/([,;\\])/g,'\\$1');
  const st=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
  let s='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Prospeccao Imobiliarias//PT-BR\r\nCALSCALE:GREGORIAN\r\n';
  rota.ev.forEach((e,i)=>{s+=`BEGIN:VEVENT\r\nUID:${d}-${i}-${hash(e.tit)}@prospeccao\r\nDTSTAMP:${st}\r\nDTSTART:${T(e.ini)}\r\nDTEND:${T(e.fim)}\r\nSUMMARY:${x(e.tit)}\r\n${e.loc?'LOCATION:'+x(e.loc)+'\r\n':''}END:VEVENT\r\n`});
  s+='END:VCALENDAR\r\n';
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type:'text/calendar'}));a.download='rota-'+rota.data+'.ics';a.click();
};

/* ---------- Configurações ---------- */
const CF={cfEnd:'end',cfLat:'lat',cfLng:'lng',cfJIni:'jIni',cfJFim:'jFim',cfSaida:'saida',cfDur:'dur',cfAIni:'aIni',cfAFim:'aFim',cfADur:'aDur',cfFolga:'folga',cfVC:'vc',cfVE:'ve'};
function renderCfg(){Object.entries(CF).forEach(([id,k])=>$('#'+id).value=cfg[k])}
$('#salvarCfg').onclick=async()=>{
  Object.entries(CF).forEach(([id,k])=>{const v=$('#'+id).value;cfg[k]=typeof DEF[k]==='number'?+v:v});
  const regras={};for(const[k,col]of Object.entries(RMAP))regras[col]=cfg[k];
  const {error}=await sb.from('configuracoes').upsert({user_id:me.id,casa_endereco:cfg.end,casa_lat:cfg.lat,casa_lng:cfg.lng,regras_agenda:regras});
  error?fail(error,'Não salvou'):toast('Configurações salvas');
};
$('#exportar').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(leads,null,2)],{type:'application/json'}));a.download='leads-prospeccao.json';a.click()};

/* ---------- Navegação ---------- */
const R={busca:renderBusca,ranking:renderRanking,funil:renderFunil,agenda:renderAgenda,rota:renderRotaSel,config:renderCfg};
function show(p){page=p;showPage(p);document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.p===p));R[p]();scrollTo(0,0)}
function refresh(){R[page]()}
$('#nav').onclick=e=>{const b=e.target.closest('button');if(b)show(b.dataset.p)};

sb.auth.onAuthStateChange((ev,session)=>{if(session)setTimeout(()=>boot(session),0)});
sb.auth.getSession().then(({data:{session}})=>{session?boot(session):showPage('login')});
</script>
</body>
</html>

```
