> **Histórico.** Este é o passo a passo da primeira versão (Netlify + login por e-mail do Supabase). Hoje o app roda em https://gr10.com.br/prospec/ com o login do gr10 e um backend próprio: veja `DEPLOY-VPS.md` e `README.md`.

# Passo a passo: GitHub + Netlify

## 1. Criar o repositório no GitHub
1. Entre em github.com e faça login.
2. Clique no "+" no canto superior direito e depois em "New repository".
3. Em "Repository name", digite `prospeccao.imobiliario` (o GitHub não aceita ç nem acentos).
4. Escolha "Private" se não quiser o código público e marque "Add a README file".
5. Clique em "Create repository".

## 2. Subir os arquivos do projeto
1. Dentro do repositório, clique em "Add file" e depois em "Upload files".
2. Arraste `index.html`, `README.md` e `PASSO-A-PASSO.md`.
3. Clique em "Commit changes".

Para atualizar depois: repita o "Upload files" com o arquivo novo, que ele substitui o antigo.

## 3. Publicar no Netlify
1. Entre em app.netlify.com.
2. Clique em "Add new site" e depois em "Import an existing project".
3. Escolha GitHub e autorize o acesso.
4. Selecione o repositório `prospeccao.imobiliario`.
5. Deixe o comando de build em branco e o diretório de publicação vazio (raiz).
6. Clique em "Deploy".
7. Opcional: em "Site configuration" > "Change site name", troque para `prospeccao-imobiliaria`.

A partir daí, toda atualização no GitHub atualiza o site automaticamente.

## 4. Chave do Google (próxima etapa)
1. Entre em console.cloud.google.com e crie o projeto "Prospecção Imobiliárias".
2. Ative o faturamento (há crédito mensal gratuito).
3. Em "APIs e serviços", ative a **Places API (New)** e a **Routes API**.
4. Em "Credenciais", gere uma chave de API e restrinja às duas APIs acima e ao domínio do site no Netlify.

## 5. Supabase (próxima etapa)
1. Entre em supabase.com e crie o projeto "prospeccao-imobiliaria".
2. Guarde a URL do projeto e a chave pública (anon/publishable).
3. A tabela de leads e o login serão criados na próxima sessão.

## 6. Liberar o login no Supabase (depois de publicar no Netlify)
1. Copie o endereço do site no Netlify (ex.: `https://prospeccao-imobiliaria.netlify.app`).
2. No Supabase, abra o projeto `prospeccao-imobiliaria`.
3. Vá em **Authentication → URL Configuration**.
4. Em **Site URL**, cole o endereço do Netlify e salve.
5. Em **Redirect URLs**, clique em **Add URL**, cole o mesmo endereço e salve.
6. Abra o site, digite seu e-mail, toque em "Enviar link de acesso" e abra o link no mesmo aparelho.

Observação: o envio de e-mail padrão do Supabase tem limite baixo por hora. Para uso em equipe, configure um SMTP próprio depois.
