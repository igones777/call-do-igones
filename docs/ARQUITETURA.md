# Arquitetura do CALL DO IGONES

Este documento descreve a estrutura atual e **como cada funcionalidade futura vai se encaixar**. Nada daqui para baixo da seção 3 está implementado: é o plano, para crescer sem reescrever o que já funciona.

## 1. Camadas

```
páginas (*.html)  →  src/paginas/*.js         (telas: só cuidam da interface)
                         │
                         ▼
                   src/services/*.js           (única camada que fala com o backend)
                         │
                         ▼
                   src/lib/supabase.js         (cliente; chaves vêm do .env)
                         │
                         ▼
          Supabase: Auth · Postgres (RLS) · Storage · Realtime
```

Regras:
1. **Telas nunca chamam o `supabase` direto**, só funções dos serviços.
2. **Toda tabela nova tem RLS ligado** e políticas de "só quem participa lê/escreve".
3. **Banco versionado**: cada mudança é um arquivo novo e **não destrutivo** em `supabase/migrations/` (`003_…`, `004_…`).
4. **Identidade única**: tudo referencia `perfis(id)` (= `auth.users.id`). Busca de pessoas é pelo `@nick`.
5. **Dados privados** (e-mail, sessões) ficam só em `auth.users`. Nunca são copiados para tabelas públicas.

## 2. O que existe hoje

| Parte | Onde |
|---|---|
| Cadastro, login, verificação, recuperação, sair | `src/services/auth.js` |
| Perfil público (nick, #número, nome, bio, foto) | `src/services/perfis.js` + migrations 001 e 002 |
| Proteção de páginas | `src/ui/protecao.js` (`exigirLogin`) |
| Menu de módulos do app | `src/app/modulos.js` |
| Componentes de interface | `src/ui/ui.js` (mensagens, toasts, transições, ícones) |

## 3. Como ligar um módulo novo

1. Criar `src/funcionalidades/<id>/index.js` exportando `montar(elemento, { usuario, perfil })`.
2. Criar o serviço em `src/services/<id>.js`.
3. Rodar a migração SQL nova no Supabase.
4. Em `src/app/modulos.js`, trocar `status: "em-breve"` por `"ativo"` e apontar `carregar: () => import(...)`.

## 4. Plano por funcionalidade (ainda não implementado)

### 4.1 Amizades e solicitações — `003_amizades.sql`
```
amizades (
  id uuid pk, de uuid → perfis, para uuid → perfis,
  status text check (status in ('pendente','aceita','recusada')),
  criado_em, respondido_em,
  unique (least(de,para), greatest(de,para))   -- um par só
)
```
- RLS: só `de` e `para` leem; só `de` cria (status pendente); só `para` muda para aceita/recusada; qualquer um dos dois apaga (desfazer amizade).
- Lista de amigos = `amizades` com `status = 'aceita'` e o usuário em `de` ou `para`.
- Serviço: `enviarPedido(nick)`, `responderPedido(id, aceitar)`, `listarAmigos()`, `listarPedidos()`, `desfazerAmizade(id)`.

### 4.2 Conversas privadas e mensagens em tempo real — `004_conversas.sql`
```
conversas      (id, tipo 'privada'|'grupo', criado_em)
participantes  (conversa_id, perfil_id, entrou_em, lido_ate)
mensagens      (id, conversa_id, autor_id, texto ≤ 4000, criado_em, editado_em, apagado_em)
```
- RLS: só participantes leem e escrevem; só o autor edita/apaga a própria mensagem.
- Conversa privada só entre amigos (checado por função `security definer`).
- Tempo real: **Supabase Realtime** (`postgres_changes` na tabela `mensagens`, filtrado por `conversa_id`).
- Paginação por `criado_em` (carrega 50 por vez).

### 4.3 Chamadas de voz, vídeo e compartilhamento de tela
- Mídia: **WebRTC** direto no navegador.
  - `getUserMedia({audio})` para voz;
  - `getUserMedia({video})` para vídeo;
  - `getDisplayMedia()` para compartilhar tela.
- Sinalização (oferta, resposta, candidatos ICE): **canal Realtime "broadcast"** por chamada (`chamada:<id>`), autorizado só para os participantes.
- `005_chamadas.sql`: `chamadas (id, conversa_id, iniciada_por, inicio, fim, tipo)` para histórico.
- Produção: servidor **TURN** (ex.: coturn ou serviço gerenciado) para quem está atrás de redes restritivas. As credenciais do TURN ficam numa Edge Function, nunca no `.env` do site.
- Grupos maiores (5+ pessoas): avaliar um SFU (ex.: LiveKit) no lugar de conexões ponto a ponto.

### 4.4 Notificações — `006_notificacoes.sql`
```
notificacoes (id, perfil_id, tipo 'pedido'|'mensagem'|'chamada', dados jsonb, lida_em, criado_em)
```
- Criadas por **gatilhos** no banco (novo pedido, nova mensagem, chamada perdida). Assim ninguém consegue forjar notificação para outra pessoa.
- RLS: cada um lê e marca como lida só as suas.
- Tempo real via Realtime; depois, notificações do navegador (Web Push) com uma Edge Function.

### 4.5 Presença (online/offline)
- **Realtime Presence** num canal global, mostrando só para amigos. Não precisa de tabela.

## 5. Segurança que vale para tudo
- A chave `service_role` **nunca** vai para o site; tarefas privilegiadas ficam em Edge Functions.
- Toda entrada do usuário é exibida com `textContent`/`escapar()` (contra XSS), e a CSP das páginas só permite scripts do próprio site.
- Limites de tamanho em todas as colunas de texto (`check`) e de arquivos no Storage.
