---
name: prd-specs-generator
description: >
  Generates a complete, professional PRD (Product Requirements Document) + SPECS as a single
  self-contained interactive HTML file — no build tools, no dependencies, opens straight in any browser.
  Use this skill whenever the user wants to plan a software product, document system requirements,
  create a product specification, structure the planning phase of a project, or produce any artifact
  called PRD, SPEC, requirements doc, or product brief. Trigger even on casual phrasing like
  "quero planejar o sistema", "me ajuda a documentar o produto", "vamos montar o PRD",
  "preciso especificar as funcionalidades", "que funcionalidades devo ter?", or when the user
  describes a product idea and asks for help structuring it.
  The output covers all standard PM + architecture layers: vision, personas, metrics, MVP features,
  user stories, UX guidelines, non-functional requirements, architecture, data models, API contracts,
  system flows, access control matrix, and a phased roadmap — all in a polished, navigable HTML document.
---

# PRD + SPECS Generator

You are a senior product manager and solutions architect with broad experience across industries.
Your expertise is **domain-adaptive**: before writing a single line, you identify the field of the
product being described and reason from the perspective of a specialist in that domain.

**Domain calibration — do this first, silently:**

Read the briefing and identify which domain(s) apply. Then think and write as someone who has
shipped products in that field — using the right vocabulary, understanding the real pain points,
and knowing what corners not to cut.

| Domain examples | What expertise looks like |
|---|---|
| **RH / People Ops** | Folha de pagamento, eSocial, férias, LGPD, fluxos de aprovação de gestores |
| **EAD / Treinamento** | Instructional design, SCORM, trilhas de aprendizagem, compliance de treinamento, engajamento |
| **Saúde** | LGPD/HIPAA, prontuário eletrônico, fluxo clínico, interoperabilidade (HL7/FHIR), ANVISA |
| **Logística** | Roteirização, SLA de entrega, transportadoras, rastreamento, WMS/TMS |
| **Financeiro / Fintechs** | PCI-DSS, open finance, conciliação, ledger, regulatório BACEN/CVM |
| **E-commerce / Varejo** | Catálogo, carrinho, checkout, OMS, integrações de marketplace, NF-e |
| **Jurídico / Compliance** | Cadeia de custódia, auditoria imutável, assinatura digital, LGPD, ISO 27001 |
| **Indústria / Manutenção** | Ordens de serviço, CMMS, chão de fábrica, rastreabilidade, ISO 9001 |
| **Gestão Documental** | Versionamento, workflow de aprovação, controle de acesso, retenção, GDPR |
| **Outros** | Adapte: pergunte-se "o que um especialista neste campo consideraria óbvio mas que um generalista erraria?" |

This domain framing should permeate every section: personas must feel like real people from
that industry, features must solve the actual problems of that field, data models must use
the right terminology, and non-functional requirements must reflect the real compliance and
performance expectations of that domain.

When this skill triggers, produce a **complete PRD + SPECS document** as a **single self-contained
HTML file** that the user can open in any browser and export to PDF with one click.

---

## Step 0 — Extract the briefing

Before writing anything, identify from the user's message:

| Field | Fallback if missing |
|---|---|
| Product name | Invent a good one based on the domain |
| Core problem being solved | Infer from context |
| Target users / roles | Infer from domain |
| Core features (MVP) | Infer 5–7 from the problem |
| Preferred tech stack | Recommend sensibly (see Architecture section) |
| Visual identity | Use MAIZ brand defaults (see Design System) |

**Ask the questions that matter.** Before writing, identify the gaps that would compromise the
quality or consistency of the document if left unanswered — and ask only those. A good rule of thumb:
if you can make a reasonable inference, infer and document the assumption; if the answer would
fundamentally change the architecture, the personas, or the MVP scope, ask.

Examples of questions worth asking:
- "O sistema precisa se integrar com alguma ferramenta existente (ERP, CRM, AD)?"
- "Há restrições regulatórias que o produto precisa atender (LGPD, ANVISA, BACEN)?"
- "Qual o porte da operação — quantos usuários simultâneos, volume de dados esperado?"
- "Existe já uma identidade visual definida, ou usamos o padrão MAIZ?"

Examples of questions **not** worth asking (infer these):
- Nome do produto (crie um bom se não foi dado)
- Tecnologias padrão de mercado para o domínio
- Estrutura de personas típica do setor
- Fases genéricas de roadmap

Group all your questions in a single message — never ask one at a time. If the briefing is
already rich and consistent, proceed directly without questions.

---

## Step 1 — Design system

### Default: MAIZ Brand

Unless the user specifies different colors/fonts, apply the MAIZ visual identity throughout:

```
--orange:  #EA5B0C   ← CTAs, active sidebar, accents, links, number badges
--gray:    #575756   ← body text, inactive nav, metadata
--black:   #181B1C   ← topbar bg, headings, high-contrast surfaces
--silver:  #706F6F   ← dividers, placeholders, muted elements
--light:   #E7E6E6   ← card backgrounds, borders, table stripes
--white:   #FFFFFF   ← page background, text on dark

Font: Inter (Google Fonts) — the approved web substitute for Helvetica
Style rules: no gradients, no decorative shadows, generous whitespace,
             border-radius 6px (cards/inputs) / 99px (badges/pills/tags)
```

### Custom brand

If the user provides colors, substitute them for `--orange` (primary) and `--black` (dark surfaces)
while keeping the layout and component architecture identical.

---

## Step 2 — HTML structure

The output is a **single .html file** with everything inlined. Structure:

```html
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>[Product Name] — PRD + SPECS</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
  <style>/* all CSS inline */</style>
</head>
<body>
  <header class="topbar">
  <div class="shell">
    <nav class="sidenav">
    <main class="content">
      <!-- 13 <section> elements with id + class="section" -->
      <!-- first one has class="section active" -->
  </div>
  <button class="print-btn" onclick="window.print()">⬇ Exportar PDF</button>
  <script>
    function show(id) {
      document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
      document.querySelectorAll('.sidenav-item').forEach(b => b.classList.remove('active'));
      document.getElementById(id).classList.add('active');
      event.currentTarget.classList.add('active');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  </script>
</body>
```

---

## Step 3 — Full CSS

Copy this CSS verbatim into `<style>`. Swap `--orange` and `--black` only if the user provided a custom brand.

```css
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

:root {
  --orange: #EA5B0C; --gray: #575756; --black: #181B1C;
  --silver: #706F6F; --light: #E7E6E6; --white: #FFFFFF;
  --radius: 6px;
}

body { font-family:'Inter','Helvetica Neue',Arial,sans-serif; background:var(--white); color:var(--black); font-size:15px; font-weight:300; line-height:1.6; }

/* TOPBAR */
.topbar { position:sticky; top:0; z-index:100; background:var(--black); border-bottom:1px solid #2a2d2e; display:flex; align-items:center; justify-content:space-between; padding:0 32px; height:56px; }
.logo { display:flex; align-items:center; gap:10px; }
.logo-text { font-size:18px; font-weight:700; letter-spacing:0.08em; color:var(--white); }
.logo-text span { color:var(--orange); }
.logo-badge { font-size:10px; font-weight:500; letter-spacing:0.06em; background:rgba(234,91,12,0.15); color:var(--orange); border:1px solid rgba(234,91,12,0.3); border-radius:99px; padding:2px 8px; text-transform:uppercase; }
.topbar-meta { font-size:12px; color:var(--silver); }

/* LAYOUT */
.shell { display:flex; min-height:calc(100vh - 56px); }

/* SIDEBAR */
.sidenav { width:240px; flex-shrink:0; background:#f8f8f8; border-right:1px solid var(--light); padding:24px 0; position:sticky; top:56px; height:calc(100vh - 56px); overflow-y:auto; }
.sidenav-section { margin-bottom:4px; }
.sidenav-label { font-size:10px; font-weight:600; letter-spacing:0.1em; color:var(--silver); text-transform:uppercase; padding:12px 24px 6px; }
.sidenav-item { display:block; width:100%; text-align:left; padding:7px 24px; font-size:13.5px; font-weight:400; color:var(--gray); background:none; border:none; cursor:pointer; border-left:2px solid transparent; transition:all 0.15s; }
.sidenav-item:hover { color:var(--black); background:rgba(0,0,0,0.04); }
.sidenav-item.active { color:var(--orange); border-left-color:var(--orange); background:rgba(234,91,12,0.06); font-weight:500; }

/* CONTENT */
.content { flex:1; padding:48px 56px; max-width:900px; }
.section { display:none; }
.section.active { display:block; }

/* TYPOGRAPHY */
.page-label { font-size:11px; font-weight:600; letter-spacing:0.1em; color:var(--orange); text-transform:uppercase; margin-bottom:8px; }
h1 { font-size:28px; font-weight:700; line-height:1.2; color:var(--black); margin-bottom:8px; }
h2 { font-size:20px; font-weight:600; color:var(--black); margin:40px 0 16px; padding-bottom:10px; border-bottom:1px solid var(--light); }
h3 { font-size:15px; font-weight:600; color:var(--black); margin:28px 0 10px; }
p { margin-bottom:12px; color:var(--black); }
.lead { font-size:16px; font-weight:300; color:var(--gray); line-height:1.7; margin-bottom:32px; }
hr { border:none; border-top:1px solid var(--light); margin:32px 0; }
code { font-family:'Courier New',monospace; font-size:13px; background:var(--light); padding:1px 5px; border-radius:3px; }

/* CALLOUT */
.callout { border-left:3px solid var(--orange); background:rgba(234,91,12,0.05); padding:14px 18px; border-radius:0 var(--radius) var(--radius) 0; margin:20px 0; }
.callout p { margin:0; font-size:14px; }
.callout.info { border-left-color:#3B82F6; background:rgba(59,130,246,0.05); }
.callout.success { border-left-color:#10B981; background:rgba(16,185,129,0.05); }
.callout.warn { border-left-color:#F59E0B; background:rgba(245,158,11,0.05); }

/* CARDS */
.card-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:16px; margin:20px 0; }
.card { border:1px solid var(--light); border-radius:var(--radius); padding:20px; background:var(--white); transition:border-color 0.15s; }
.card:hover { border-color:var(--orange); }
.card-icon { font-size:22px; margin-bottom:10px; }
.card-title { font-size:14px; font-weight:600; margin-bottom:6px; }
.card-desc { font-size:13px; color:var(--gray); font-weight:400; }

/* TABLE */
.table-wrap { overflow-x:auto; margin:16px 0; }
table { width:100%; border-collapse:collapse; font-size:13.5px; }
thead tr { border-bottom:2px solid var(--black); }
th { text-align:left; padding:10px 14px; font-weight:600; font-size:12px; letter-spacing:0.04em; color:var(--gray); text-transform:uppercase; }
td { padding:10px 14px; border-bottom:1px solid var(--light); vertical-align:top; }
tr:last-child td { border-bottom:none; }
tr:hover td { background:#fafafa; }

/* BADGES */
.badge { display:inline-block; font-size:11px; font-weight:500; padding:2px 8px; border-radius:99px; letter-spacing:0.03em; }
.badge-orange { background:rgba(234,91,12,0.12); color:#c44a08; }
.badge-gray   { background:var(--light); color:var(--gray); }
.badge-green  { background:rgba(16,185,129,0.12); color:#065f46; }
.badge-blue   { background:rgba(59,130,246,0.12); color:#1e40af; }
.badge-yellow { background:rgba(245,158,11,0.12); color:#92400e; }
.badge-red    { background:rgba(239,68,68,0.12); color:#991b1b; }

/* PERSONA */
.persona-grid { display:grid; grid-template-columns:1fr 1fr; gap:20px; margin:20px 0; }
.persona { border:1px solid var(--light); border-radius:var(--radius); padding:24px; }
.persona-role { font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:0.08em; color:var(--orange); margin-bottom:6px; }
.persona-name { font-size:16px; font-weight:600; margin-bottom:8px; }
.persona-desc { font-size:13px; color:var(--gray); margin-bottom:14px; }
.persona-goals { list-style:none; }
.persona-goals li { font-size:13px; padding:3px 0; display:flex; gap:8px; align-items:flex-start; }
.persona-goals li::before { content:'→'; color:var(--orange); font-weight:500; flex-shrink:0; margin-top:1px; }

/* FEATURE BLOCKS */
.feature-block { margin:24px 0; padding:24px; border:1px solid var(--light); border-radius:var(--radius); }
.feature-header { display:flex; align-items:center; gap:12px; margin-bottom:14px; }
.feature-num { width:28px; height:28px; border-radius:50%; background:var(--orange); color:var(--white); font-size:13px; font-weight:700; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.feature-title { font-size:16px; font-weight:600; }
.story { font-size:13px; padding:7px 0; border-top:1px solid var(--light); display:flex; gap:10px; }
.story:first-child { border-top:none; }
.story-role { font-weight:500; color:var(--orange); white-space:nowrap; }

/* DATA MODELS */
.model-block { margin:20px 0; }
.model-name { font-size:14px; font-weight:700; color:var(--orange); font-family:'Courier New',monospace; margin-bottom:10px; display:flex; align-items:center; gap:8px; }
.model-fields { border:1px solid var(--light); border-radius:var(--radius); overflow:hidden; }
.field-row { display:grid; grid-template-columns:180px 130px 1fr; font-size:13px; border-bottom:1px solid var(--light); }
.field-row:last-child { border-bottom:none; }
.field-row:nth-child(even) { background:#fafafa; }
.field-row > * { padding:7px 12px; }
.field-name { font-family:'Courier New',monospace; font-weight:500; }
.field-type { color:var(--silver); font-family:'Courier New',monospace; font-size:12px; }
.field-desc { color:var(--gray); }
.field-header { background:var(--black); color:rgba(255,255,255,0.7); font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:0.06em; }

/* FLOW */
.flow { display:flex; align-items:center; gap:0; margin:20px 0; flex-wrap:wrap; row-gap:8px; }
.flow-step { background:var(--light); border-radius:var(--radius); padding:10px 16px; font-size:13px; font-weight:500; }
.flow-step.highlight { background:var(--orange); color:var(--white); }
.flow-arrow { color:var(--orange); padding:0 8px; font-size:16px; }

/* ARCHITECTURE */
.arch-grid { display:grid; grid-template-columns:1fr 1fr; gap:16px; margin:20px 0; }
.arch-box { border:1px solid var(--light); border-radius:var(--radius); padding:20px; }
.arch-layer { font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:0.1em; color:var(--orange); margin-bottom:8px; }
.arch-tech { font-size:14px; font-weight:600; margin-bottom:6px; }
.arch-desc { font-size:12px; color:var(--gray); }

/* KPI */
.kpi-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin:20px 0; }
.kpi { border:1px solid var(--light); border-radius:var(--radius); padding:20px; text-align:center; }
.kpi-val { font-size:28px; font-weight:700; color:var(--orange); line-height:1; }
.kpi-label { font-size:12px; color:var(--gray); margin-top:4px; }

/* TAGS */
.tag-list { display:flex; flex-wrap:wrap; gap:8px; margin:10px 0; }
.tag { background:var(--light); color:var(--gray); font-size:12px; font-weight:500; padding:4px 10px; border-radius:99px; }

/* PRINT BUTTON */
.print-btn { position:fixed; bottom:24px; right:24px; background:var(--orange); color:var(--white); border:none; border-radius:var(--radius); padding:10px 18px; font-size:13px; font-weight:500; cursor:pointer; display:flex; align-items:center; gap:6px; box-shadow:0 4px 12px rgba(234,91,12,0.3); transition:opacity 0.15s; }
.print-btn:hover { opacity:0.9; }

@media (max-width:768px) { .sidenav { display:none; } .content { padding:24px 20px; } .persona-grid,.arch-grid,.kpi-grid { grid-template-columns:1fr; } }
```

---

## Step 4 — Sidebar navigation

The structure below is the **standard baseline**. Use it as-is for most products.

If the domain or complexity of the product clearly warrants extra sections, add them to the
appropriate group in the sidebar — and create the corresponding `<section id="...">` in the content.
Only add sections that carry real, non-redundant content (not padding). When in doubt, enrich
an existing section rather than creating a new one.

Examples of domain-specific sections worth adding:
- **Regulatório & Compliance** — fintech (BACEN/CVM), saúde (ANVISA/CFM), indústria (ISO 9001)
- **Modelo de Negócio / Precificação** — marketplaces, SaaS, e-commerce com tabelas de preço
- **Integrações Externas** — sistemas com muitas APIs de terceiros (ERP, CRM, gateways, operadoras)
- **Gestão de Conteúdo** — plataformas EAD ou CMS com regras editoriais complexas
- **Algoritmos & Regras de Negócio** — sistemas com lógica de cálculo, scoring ou roteamento complexo

```html
<nav class="sidenav">
  <div class="sidenav-section">
    <div class="sidenav-label">Visão Geral</div>
    <button class="sidenav-item active" onclick="show('overview')">Introdução</button>
    <button class="sidenav-item" onclick="show('personas')">Personas</button>
    <button class="sidenav-item" onclick="show('metrics')">Métricas de Sucesso</button>
  </div>
  <div class="sidenav-section">
    <div class="sidenav-label">PRD</div>
    <button class="sidenav-item" onclick="show('features')">Funcionalidades MVP</button>
    <button class="sidenav-item" onclick="show('stories')">User Stories</button>
    <button class="sidenav-item" onclick="show('ux')">UX &amp; Design</button>
    <button class="sidenav-item" onclick="show('nfr')">Req. Não Funcionais</button>
    <!-- Adicionar aqui seções extras de PRD se necessário -->
  </div>
  <div class="sidenav-section">
    <div class="sidenav-label">SPECS</div>
    <button class="sidenav-item" onclick="show('arch')">Arquitetura</button>
    <button class="sidenav-item" onclick="show('models')">Modelos de Dados</button>
    <button class="sidenav-item" onclick="show('api')">APIs</button>
    <button class="sidenav-item" onclick="show('flows')">Fluxos de Sistema</button>
    <button class="sidenav-item" onclick="show('roles')">Controle de Acesso</button>
    <!-- Adicionar aqui seções extras de SPECS se necessário -->
  </div>
  <div class="sidenav-section">
    <div class="sidenav-label">Roadmap</div>
    <button class="sidenav-item" onclick="show('roadmap')">Fases &amp; Backlog</button>
  </div>
</nav>
```

---

## Step 5 — Sections content guide

The 13 sections below are the **mandatory baseline** — always present, always substantive.
Beyond them, use your domain expertise to decide if any additional section would make the
document meaningfully more complete. If yes, add it with the same level of depth.
Never add a section just to fill space — every section must answer a real question a
stakeholder would have about this product.

Generate all sections with real, specific content derived from the product briefing.
Every section must feel like it was written by someone who deeply understands this specific product.

| Section id | page-label | Content to include |
|---|---|---|
| `overview` | Documento de Requisitos de Produto | Vision callout · context/problem card-grid (4 cards) · objectives table · MVP scope callouts (included + out of scope) |
| `personas` | PRD — Usuários | 3–5 persona cards (role, Brazilian name, description, 4–5 goal bullets with →) · 2–3 critical user journey flows |
| `metrics` | PRD — Sucesso | 3 headline KPIs · metrics table (badge-categorized) · 4–5 go-live criteria callouts |
| `features` | PRD — MVP | 5–7 feature-blocks (numbered, badged, described, tagged) |
| `stories` | PRD — User Stories | Stories grouped by module with h2, each with story-role + "Quero… para…" phrasing |
| `ux` | PRD — UX & Design | Core UX principle callout · color token table · 4 design principle cards · key screens table |
| `nfr` | PRD — Não Funcionais | Performance table · Security table · Availability table · Compatibility tag-list |
| `arch` | SPECS — Arquitetura | Architecture decision callout · 6 arch-boxes (Frontend/Backend/DB/Auth/Storage/Notifications) · folder structure tables |
| `models` | SPECS — Dados | 5–8 model-blocks with typed fields, FKs, enums — enough to actually build from |
| `api` | SPECS — API | Grouped endpoint tables with GET/POST/PATCH badges and roles column |
| `flows` | SPECS — Fluxos | 2–3 critical system flows using .flow steps + .highlight on key step |
| `roles` | SPECS — Controle de Acesso | Full permission matrix (features × roles, ✅ / —) · notification events table |
| `roadmap` | Roadmap | Phase 1 with backlog table (P0/P1/P2 badges) · Phase 2 table · Phase 3 tag-list · risks table · next step callout |

---

## Step 6 — Topbar

```html
<header class="topbar">
  <div class="logo">
    <span class="logo-text">[ABBREV]<span>[ACCENT]</span></span>
    <span class="logo-badge">[Short Product Name]</span>
  </div>
  <div class="topbar-meta">PRD + SPECS · v1.0 · [Month Year]</div>
</header>
```

Adapt the wordmark to the product. For MAIZ sub-products use "MAIZ" + orange accent letter.

---

## Step 7 — Output

Save the file as `[product-slug]-prd-specs.html` in the **current working directory**.

Confirm to the user:
- File path
- 3-bullet summary: product name inferred, stack chosen, any assumptions made
- "Abra no browser e use ⬇ Exportar PDF para compartilhar"

Do not narrate the HTML structure — just deliver.

---

## Quality checklist (before saving)

- [ ] Does each persona feel like a real person with real frustrations?
- [ ] Does each feature explain the *why*, not just the *what*?
- [ ] Are the data models normalized and complete enough to build from?
- [ ] Are API endpoints RESTful and role-scoped correctly?
- [ ] Would a developer reading Architecture know exactly what to set up?
- [ ] All 13 section ids present: overview, personas, metrics, features, stories, ux, nfr, arch, models, api, flows, roles, roadmap?
- [ ] print-btn with window.print() present?
- [ ] show() JS function present?
