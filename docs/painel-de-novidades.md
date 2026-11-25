# Painel de Novidades e versões no estilo iOS

Padrão para numerar versões de um app web e mostrar ao usuário o que mudou depois de cada atualização. Nasceu no app Prospecção e funciona em qualquer projeto com HTML e JavaScript.

Como usar em outro projeto:

1. Cole o componente da seção 3 no app.
2. Copie a seção 4 para o `CLAUDE.md` do projeto, para que o Claude mantenha o padrão a cada publicação.

---

## 1. Como numerar

A versão tem o formato `PRINCIPAL.SECUNDÁRIA.CORREÇÃO`, sem zero no fim: `1.2`, `1.2.1`, `2.0`. Nunca `1.2.0`.

| Parte | Quando sobe | Exemplo |
|---|---|---|
| **Principal** | Nova fase do produto ou mudança grande de fluxo | 1.5 → **2.0** |
| **Secundária** | Recursos novos que o usuário vê | 1.4 → **1.5** |
| **Correção** | Consertos, ajustes visuais e de texto | 1.2 → **1.2.1** |

Regras:

- Quando uma parte sobe, as partes à direita dela zeram e somem: 1.2.1 → 1.3; 1.5 → 2.0.
- Mudança só de documentação ou de código interno, sem efeito para o usuário, não muda a versão.
- Várias mudanças na mesma publicação viram uma só versão. Vale a maior delas: um recurso novo mais uma correção sobem a secundária.

## 2. Como escrever as novidades

- Uma entrada por versão publicada, sempre no **topo** da lista.
- Data no formato `AAAA-MM-DD`, que é o dia da publicação.
- De 1 a 5 itens, em português, voz ativa e frases curtas.
- Escreva para quem usa o app, não para quem programa. Diga o que a pessoa pode fazer agora, não o que mudou no código.
- Comece pela área do app quando ajudar: "Funil: arraste os cards entre as colunas."

| Evite | Prefira |
|---|---|
| "Implementado drag-and-drop com pointer events." | "Funil: arraste os cards entre as colunas." |
| "Correção de bug no cálculo do score." | "A prioridade agora considera as avaliações recentes." |
| "Melhorias de performance." | "A lista abre mais rápido." |

## 3. O componente

Um arquivo, sem dependências. Ele faz três coisas:

- **Lista de novidades:** a primeira entrada é a versão atual.
- **Abertura automática:** o painel abre sozinho **uma vez** depois de cada atualização, mas não no primeiro acesso de quem nunca usou o app.
- **Abertura manual:** `abrirNovidades()` abre o painel quando a pessoa quiser, por exemplo num botão "Ver novidades" em Configurações → Sobre.

Antes de colar, ajuste três coisas: o `NOME_APP`, o prefixo da chave em `CHAVE` (único por app, porque apps no mesmo domínio dividem o `localStorage`) e as cores em `:root`, se quiser seguir a identidade do projeto.

```html
<!-- Painel de Novidades -->
<style>
:root{--nv-bg:#fff;--nv-text:#1d1d1f;--nv-muted:#6e6e73;--nv-soft:#f5f5f7;--nv-accent:#0071e3}
@media (prefers-color-scheme:dark){:root{--nv-bg:#1c1c1e;--nv-text:#f5f5f7;--nv-muted:#98989d;--nv-soft:#2c2c2e;--nv-accent:#2997ff}}
#nvDlg{border:0;border-radius:22px;padding:0;width:min(520px,94vw);background:var(--nv-bg);color:var(--nv-text);font:16px/1.47 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}
#nvDlg::backdrop{background:rgba(0,0,0,.35);backdrop-filter:blur(4px)}
#nvDlg .nv-x{position:absolute;top:14px;right:14px;width:34px;height:34px;border-radius:50%;border:0;background:var(--nv-soft);color:var(--nv-muted);font-size:22px;line-height:1;cursor:pointer}
#nvDlg .nv-corpo{padding:28px;max-height:86vh;overflow:auto}
#nvDlg h2{margin:0 40px 8px 0;font-size:26px}
#nvDlg .nv-v{margin-top:22px}
#nvDlg .nv-nome{font-weight:600}
#nvDlg .nv-tag{font-size:12px;padding:3px 9px;border-radius:980px;background:var(--nv-soft);color:var(--nv-accent);margin-left:6px}
#nvDlg .nv-data{color:var(--nv-muted);font-size:14px}
#nvDlg ul{margin:8px 0 0;padding-left:20px}
#nvDlg .nv-ok{display:block;margin:24px 0 0 auto;font:inherit;border:0;border-radius:980px;padding:11px 22px;background:var(--nv-accent);color:#fff;cursor:pointer}
</style>

<dialog id="nvDlg" aria-labelledby="nvTitulo">
  <button class="nv-x" aria-label="Fechar">×</button>
  <div class="nv-corpo"></div>
</dialog>

<script>
/* Versões no estilo iOS: PRINCIPAL.SECUNDÁRIA.CORREÇÃO (ex.: 1.2.1), sem zero final.
   Principal = nova fase; secundária = recursos novos; correção = ajustes e consertos.
   A primeira entrada é a versão atual. Ao publicar, acrescente uma entrada NO TOPO. */
const NOME_APP='Meu App';
const NOVIDADES=[
  {v:'1.1',data:'2026-11-25',itens:['Exemplo: filtre a lista por cidade.']},
  {v:'1.0',data:'2026-11-01',itens:['Primeira versão.']},
];
const VERSAO=NOVIDADES[0].v;
const CHAVE='meuapp_versao_vista';

function abrirNovidades(){
  const dlg=document.getElementById('nvDlg');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dt=d=>new Date(d+'T12:00').toLocaleDateString('pt-BR',{day:'numeric',month:'long',year:'numeric'});
  dlg.querySelector('.nv-corpo').innerHTML='<h2 id="nvTitulo">Novidades</h2>'+NOVIDADES.map((n,i)=>
    `<div class="nv-v"><div class="nv-nome">${esc(NOME_APP)} ${esc(n.v)}${i===0?'<span class="nv-tag">Atual</span>':''}</div>`+
    `<div class="nv-data">${dt(n.data)}</div><ul>${n.itens.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></div>`).join('')+
    '<button class="nv-ok">Continuar</button>';
  dlg.querySelector('.nv-ok').onclick=()=>dlg.close();
  if(!dlg.open)dlg.showModal();
}
document.querySelector('#nvDlg .nv-x').onclick=()=>document.getElementById('nvDlg').close();

/* Abre uma vez após cada atualização; no primeiro acesso só registra a versão.
   Chame depois que o app carregar (em apps com login, depois do login). */
function verificarNovidades(){
  let vista=null;
  try{vista=localStorage.getItem(CHAVE);localStorage.setItem(CHAVE,VERSAO)}catch(e){return}
  if(vista&&vista!==VERSAO)abrirNovidades();
}
verificarNovidades();
</script>
```

Para mostrar a versão e o botão manual (por exemplo em Configurações → Sobre):

```html
<p>Meu App <b id="verAtual"></b> <button onclick="abrirNovidades()">Ver novidades</button></p>
<script>document.getElementById('verAtual').textContent=VERSAO</script>
```

Observações:

- **Apps com login:** chame `verificarNovidades()` depois que a pessoa entrar, não na tela de login. Remova a chamada solta no fim do script.
- **React, Vue e similares:** a lógica é a mesma. `NOVIDADES` vira um módulo, o painel vira um componente de modal e `verificarNovidades()` roda num efeito de montagem do app.
- **Navegação anônima ou armazenamento bloqueado:** o `try/catch` evita erro; o painel só não abre sozinho.
- **Testar a abertura automática:** no console do navegador, rode `localStorage.setItem('meuapp_versao_vista','0')` e recarregue a página.

## 4. Bloco para o CLAUDE.md do projeto

Copie o bloco abaixo e troque `Meu App` pelo nome do app.

```markdown
## Versões e Novidades (estilo iOS)
- Formato `PRINCIPAL.SECUNDÁRIA.CORREÇÃO`, sem zero final: `1.2`, `1.2.1`, `2.0`.
  - **Principal** (2.0): nova fase do produto ou mudança grande de fluxo.
  - **Secundária** (1.3): recursos novos visíveis ao usuário.
  - **Correção** (1.2.1): consertos, ajustes visuais e de texto.
  - Ao subir uma parte, as da direita zeram e somem (1.2.1 → 1.3). Várias mudanças na mesma publicação viram uma versão, pela maior.
- Fonte única: array `NOVIDADES` no código do app (a primeira entrada é a versão atual, `VERSAO`).
- Toda publicação que o usuário percebe acrescenta uma entrada **no topo**: `{v, data:'AAAA-MM-DD', itens:[...]}`, com 1 a 5 itens em português, voz ativa, frases curtas, escritos para quem usa o app (o que a pessoa pode fazer agora, não o que mudou no código).
- Mudança só de documentação ou interna não muda a versão.
- O app mostra a versão em Configurações → Sobre e abre o painel "Novidades" uma vez após cada atualização (chave própria no `localStorage`; no primeiro acesso não abre).
- Título do PR e do commit de publicação: `Meu App X.Y.Z: resumo`.
```
