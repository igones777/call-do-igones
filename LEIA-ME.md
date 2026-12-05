# CALL DO IGONES

Plataforma de comunicação com identidade própria (preto profundo e azul elétrico). Esta versão tem:
- **contas:** cadastro com **@nick único**, login com e-mail e senha, **verificação de e-mail obrigatória**, recuperação de senha, sair (deste aparelho ou de todos) e sessão segura;
- **perfil público:** foto, nome de exibição, bio e identificador próprio (`#000123`).

Amigos, conversas, chamadas de voz e vídeo, compartilhamento de tela e notificações já têm a estrutura preparada (veja [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md)), mas **ainda não foram implementados**.

Backend: **[Supabase](https://supabase.com)** (Auth + Postgres + Storage). Frontend: HTML, CSS e JavaScript com **Vite**.

> **Já tinha configurado a versão anterior?** Só falta rodar o arquivo `supabase/migrations/002_perfil_publico.sql` no SQL Editor (passo 1.3) e colar de novo os modelos de e-mail, que agora estão azuis (passo 2). A 002 **não apaga nada**: só acrescenta colunas e o armazenamento de fotos. Sem ela, o login continua funcionando, e o app avisa que foto e bio ainda não estão disponíveis.

---

## 1. Criar o projeto no Supabase (grátis, ~5 min)

1. Crie uma conta em https://supabase.com e clique em **New project**. Guarde a senha do banco.
2. Quando terminar de criar, vá em **SQL Editor → New query**, cole o arquivo inteiro [`supabase/migrations/001_perfis.sql`](supabase/migrations/001_perfis.sql) e clique em **Run**. Ele cria:
   - a tabela `perfis` com o **nick único** (sem diferenciar maiúsculas e minúsculas);
   - as regras de acesso (**RLS**);
   - o gatilho que cria o perfil no cadastro;
   - a função `nick_disponivel`.
3. Em seguida, numa nova query, cole e rode [`supabase/migrations/002_perfil_publico.sql`](supabase/migrations/002_perfil_publico.sql). Ele acrescenta:
   - bio, foto de perfil e o identificador sequencial (`#000123`);
   - o bucket de fotos `avatares` no **Storage** (até 2 MB, só imagens), com regras para que cada pessoa só altere a própria pasta;
   - permissão para o dono editar **só** nome, bio e foto (o nick e o número não mudam).

   Os dois arquivos podem ser rodados de novo sem estragar nada.

## 2. Configurar a autenticação (painel do Supabase)

**Authentication → Sign In / Providers → Email**
- **Enable Email provider**: ligado.
- **Confirm email**: **LIGADO**. É isso que impede o login de quem não confirmou o e-mail.
- **Minimum password length**: `8`. **Password requirements**: *Letters and digits*.

**Authentication → URL Configuration**
- **Site URL**: `http://localhost:5173` (em produção, troque pelo endereço do site).
- **Redirect URLs**: adicione `http://localhost:5173/**` (e depois o endereço de produção com `/**`).

**Authentication → Emails → Templates** (os modelos já estão em português)
- **Confirm signup**:
  - assunto: `Confirme seu e-mail no CALL DO IGONES`;
  - corpo: cole [`supabase/templates/confirmar-cadastro.html`](supabase/templates/confirmar-cadastro.html).
- **Reset password**:
  - assunto: `Redefinir sua senha do CALL DO IGONES`;
  - corpo: cole [`supabase/templates/redefinir-senha.html`](supabase/templates/redefinir-senha.html).

> Esses modelos usam links com `token_hash`, que funcionam mesmo se a pessoa abrir o e-mail em outro aparelho (por exemplo, cadastrou no PC e abriu o e-mail no celular).

## 3. Envio de e-mails (SMTP)

O servidor de e-mail **embutido** do Supabase serve **só para testes**:
- só entrega para os e-mails dos membros do seu time no Supabase (o seu, por exemplo);
- envia poucos e-mails por hora.

**Para qualquer pessoa receber os e-mails**, configure um SMTP próprio. Exemplo grátis com o **Brevo** (300 e-mails/dia):

1. Crie uma conta em https://www.brevo.com e confirme o e-mail que será o remetente (**Senders**).
2. Em **SMTP & API → SMTP**, gere uma **chave SMTP**.
3. No Supabase, em **Authentication → Emails → SMTP Settings**, ligue o **Custom SMTP**:
   - Host: `smtp-relay.brevo.com`; Port: `587`;
   - Username: o login SMTP do Brevo;
   - Password: a chave SMTP;
   - Sender email: o remetente confirmado; Sender name: `CALL DO IGONES`.
4. Em **Authentication → Rate Limits**, ajuste o limite de e-mails por hora (ex.: 30).

> A senha do SMTP fica **guardada no Supabase**, nunca no código nem no `.env` do site.

## 4. Variáveis de ambiente e rodar no PC

1. No Supabase, vá em **Project Settings → API Keys** (ou **Data API**) e copie:
   - a **Project URL**;
   - a chave **anon / publishable** (a pública).
2. Na pasta do projeto, copie `.env.example` para `.env` e preencha:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ... (ou sb_publishable_...)
   ```
3. Rode:
   ```
   npm install
   npm run dev
   ```
   e abra http://localhost:5173

> ⚠️ **Nunca** use a chave `service_role` / `secret` no site: ela passa por cima de todas as regras de segurança. O `.env` está no `.gitignore` e não vai para o GitHub.

## 5. Roteiro de teste

| # | O que fazer | Resultado esperado |
|---|---|---|
| 1 | Criar conta com um @nick novo | Aparece "Confirme seu e-mail" e o e-mail chega |
| 2 | Tentar entrar **antes** de confirmar | "Você ainda não confirmou seu e-mail" + botão de reenviar |
| 3 | Clicar no link do e-mail | "E-mail confirmado!" e entra no app |
| 4 | Criar outra conta com o **mesmo nick** (até com maiúsculas, ex.: `IGONES`) | Aviso de nick em uso enquanto digita, e o cadastro é recusado |
| 5 | Entrar com senha errada | "E-mail ou senha incorretos." |
| 6 | **Esqueci minha senha** → abrir o link do e-mail → criar nova senha | Volta para o login com "Senha alterada!"; a senha antiga para de funcionar |
| 7 | Abrir o mesmo link de recuperação de novo | "Link inválido" (o link é de uso único) |
| 8 | Entrar com "Manter conectado" **desmarcado** e fechar o navegador | Ao abrir de novo, pede login |
| 9 | Entrar em dois navegadores → **Sair de todos os aparelhos** | O outro navegador perde a sessão no máximo quando o token expirar (até 1 h) ou ao recarregar |
| 10 | Abrir `app.html` sem estar logado | Vai para a tela de entrar |
| 11 | No app, **Trocar foto** e escolher uma imagem | A foto aparece no perfil e no canto inferior; aviso "Foto de perfil atualizada!" |
| 12 | Editar nome de exibição e bio → **Salvar** | Perfil atualizado na hora e mantido ao recarregar |
| 13 | Ver o card do perfil | `@nick · #000001` (identificador); e-mail marcado como **privado** |

No painel do Supabase dá para conferir:
- em **Authentication → Users**, a coluna *Confirmed*;
- em **Table Editor → perfis**, os nicks.

## 6. Segurança: como cada requisito é atendido

- **Senhas:** nunca são guardadas em texto. O Supabase Auth guarda só o hash **bcrypt** e tudo trafega por HTTPS.
- **E-mail verificado:** o servidor recusa o login (`Confirm email` ligado). O app também confere `email_confirmed_at` e derruba a sessão se não estiver confirmado.
- **Nick único:** restrição `UNIQUE` no banco, com `citext` para ignorar maiúsculas e minúsculas, e formato validado no banco e no app. Mesmo que duas pessoas cadastrem o mesmo nick no mesmo segundo, o banco aceita só uma.
- **Sessão:**
  - o token de acesso (JWT) vale 1 hora e é renovado com um *refresh token* de uso único, com rotação e detecção de reuso;
  - as páginas internas validam a sessão **no servidor** (`getUser`) antes de mostrar qualquer coisa;
  - "Manter conectado" desmarcado guarda a sessão só até fechar o navegador.
- **Sair:** encerra a sessão deste aparelho ou de todos. Ao trocar a senha, as sessões dos outros aparelhos são derrubadas.
- **Dados:**
  - RLS ligado em `perfis`. Só usuários logados leem os perfis, e cada um só altera o próprio nome, bio e foto; o nick e o número não mudam.
  - O e-mail fica só no Supabase Auth, nunca na tabela pública.
  - As fotos ficam no Storage, na pasta de cada usuário. Antes do envio, a imagem é recortada e convertida no navegador, o que também remove dados escondidos como a localização. O banco só aceita foto que esteja no armazenamento do próprio projeto.
- **Proteção contra descoberta de e-mails:** cadastro e "esqueci a senha" respondem igual, exista ou não a conta.
- **Content-Security-Policy** em todas as páginas: o navegador só executa scripts do próprio site, o que reduz o risco de alguém roubar a sessão via XSS.

## 7. Estrutura

```
index.html, entrar.html, cadastro.html, confirmar.html,
esqueci-senha.html, redefinir-senha.html, app.html   ← páginas
public/logo.svg
src/lib/supabase.js        ← cliente do backend (lê o .env)
src/services/auth.js       ← TUDO de conta passa por aqui
src/services/perfis.js     ← perfil público (nick, #id, nome, bio, foto)
src/app/modulos.js         ← menu do app; é aqui que os módulos futuros são ligados
src/ui/ui.js, protecao.js  ← componentes (mensagens, toasts, transições) e proteção
src/paginas/*.js           ← lógica de cada tela
src/styles/estilo.css      ← identidade visual (preto + azul)
src/funcionalidades/       ← onde entram amigos, mensagens, chamadas, notificações
docs/ARQUITETURA.md        ← plano técnico das próximas etapas
supabase/migrations/       ← banco versionado (001, 002...)
supabase/templates/        ← modelos de e-mail
```

## 8. Publicar (depois)

Rode `npm run build` e hospede a pasta `dist/` (GitHub Pages, Netlify, Vercel...). Na hospedagem, defina as mesmas variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. No Supabase:
- troque o **Site URL** pelo endereço do site;
- adicione esse endereço nas **Redirect URLs**.
