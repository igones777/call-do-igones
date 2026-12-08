# CALL DO IGONES

Plataforma de comunicação com identidade própria (preto profundo e azul elétrico). Esta versão tem:
- **contas:** cadastro com **@nick único**, login com e-mail e senha, **verificação de e-mail obrigatória**, recuperação de senha, sair (deste aparelho ou de todos) e sessão segura;
- **perfil público:** foto, nome de exibição, bio e identificador próprio (`#000123`).

- **amigos:** busca por @nick, pedidos (enviar, aceitar, recusar, cancelar), remover, status online/ocupado/invisível;
- **conversas privadas** em tempo real com imagens, emojis, "digitando…" e contador de não lidas;
- **notificações** com som e contador;
- **chamadas em grupo (até 4 pessoas)** de voz e vídeo, com **tela compartilhada COM ÁUDIO** (jogo, vídeo ou aba), em até 1080p 60 FPS, e volumes separados para vozes e transmissão.
- **app para baixar** (Chrome/Edge no PC) e **atalhos de teclado** na chamada.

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

4. Depois rode [`supabase/migrations/003_social.sql`](supabase/migrations/003_social.sql) (amigos, conversas, notificações, chamadas) e [`supabase/migrations/004_chamadas_grupo.sql`](supabase/migrations/004_chamadas_grupo.sql) (chamadas em grupo).

   Todos os arquivos podem ser rodados de novo sem estragar nada, e nenhum apaga dados.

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

### 5.1 Testes automáticos

| Comando | O que testa |
|---|---|
| `npm run testar-conexao` | URL/chave, configurações de login e se as migrações 001–004 foram aplicadas |
| `npm run testar-duas-contas` | amizade, mensagens em tempo real, imagem, notificações, chamada e segurança entre 2 contas reais |
| `npm run testar-chamada-grupo` | chamada em grupo com 3 contas reais: convite, entrar, sair, presença e sinalização no Supabase |
| `npm run testar-malha` | (com `npm run dev` aberto) áudio e vídeo de verdade entre 3 participantes no Chrome: microfone, câmera, tela com áudio, mudo independente, sair/entrar no meio |

### 5.2 Tela compartilhada com áudio

- No botão de tela, deixe ligado **Compartilhar áudio** e escolha a qualidade (Automática, 1080p 30 ou 1080p 60).
- **Windows (Chrome/Edge):** tela inteira → ligue "Compartilhar áudio do sistema"; aba → "Compartilhar áudio da aba". **Janela do jogo:** o Chrome não pega o som de uma janela sozinha, então aparece **Adicionar o som do PC** (ou `Alt+O`). Escolha "Tela inteira" e ligue "Compartilhar áudio do sistema": só o som é usado, a imagem continua a da janela do jogo, e as vozes da chamada ficam de fora.
- **macOS:** o sistema só libera o som de **abas** do navegador.
- Silenciar o microfone **não** corta o som da transmissão, e vice-versa. Cada pessoa ajusta em **Volumes** o volume das vozes e o da transmissão separadamente.
- O som da própria chamada não vai junto com o som do sistema (sem eco) no Chrome/Edge atuais; em versões antigas o app avisa para usar fone.
- Chamadas em grupo conectam cada pessoa direto com as outras: com 3 pessoas e transmissão em 1080p 60, quem transmite precisa de uns **10 Mbps de upload**. Se a internet não aguentar, o WebRTC baixa a resolução/FPS sozinho (a etiqueta no topo da chamada mostra o que está saindo de verdade).

### 5.3 Atalhos na chamada

| Atalho | O que faz |
|---|---|
| `Alt+M` | liga/desliga o microfone |
| `Alt+V` | liga/desliga a câmera |
| `Alt+S` | compartilha a tela (com as opções salvas) / para |
| `Alt+O` | pausa/volta o som da transmissão |
| `Alt+N` | minimiza/expande a chamada |
| `Alt+X` | sai da chamada |
| `Alt+A` / `Alt+R` | atende / recusa quando está tocando |

A lista também aparece em **Volumes**, dentro da chamada. Os atalhos funcionam com o site (ou o app instalado) em foco: o navegador não deixa um site ouvir o teclado com outra janela na frente, por exemplo com o jogo aberto.

### 5.4 Baixar o app (PWA)

No Chrome/Edge do computador aparece o botão **Baixar app** (página inicial e trilho da esquerda no app) e o ícone de instalar na barra de endereço. O CALL DO IGONES vira um app com janela própria, ícone no menu Iniciar e na barra de tarefas. As atualizações chegam sozinhas quando o site é publicado de novo.

### 5.5 Servidor TURN (chamadas em qualquer rede)

Sem TURN, a chamada depende de as duas pessoas conseguirem se ligar direto. Isso funciona na maioria das internets de casa, mas pode falhar em 4G, em algumas operadoras e em redes de faculdade ou empresa (fica "Conectando…" para sempre). O TURN repassa o áudio e o vídeo quando a ligação direta não dá.

1. Crie uma conta grátis em https://www.metered.ca/stun-turn (ou outro provedor de TURN).
2. No painel, crie uma credencial e copie as URLs (`turn:...`, `turns:...`), o usuário e a senha.
3. No Supabase (SQL Editor), rode `supabase/migrations/005_turn.sql`.
4. Ainda no SQL Editor, grave a credencial. Este comando **não** vai para o repositório:
   ```sql
   insert into privado.config_turn (id, urls, usuario, senha)
   values (1, array['turn:...:80', 'turn:...:80?transport=tcp', 'turn:...:443', 'turns:...:443?transport=tcp'], '<usuário>', '<senha>')
   on conflict (id) do update set urls = excluded.urls, usuario = excluded.usuario, senha = excluded.senha;
   ```
5. Pronto: não precisa publicar de novo. Cada chamada pede a credencial ao banco (função `credenciais_turn()`, só para quem está logado), então a senha nunca fica no código do site nem no GitHub. O TURN só é usado quando a ligação direta falha, então não gasta a cota à toa.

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

## 8. Publicar

O site está em **https://igones777.github.io/call-do-igones/** (GitHub Pages, branch `gh-pages`). Para publicar de novo: rode `npm run build` e envie o conteúdo de `dist/` para a branch `gh-pages`. Também dá para hospedar a pasta `dist/` em Netlify, Vercel etc. Na hospedagem, defina as mesmas variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. No Supabase:
- troque o **Site URL** pelo endereço do site;
- adicione esse endereço nas **Redirect URLs**.
