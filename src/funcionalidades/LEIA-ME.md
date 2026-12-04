# Funcionalidades futuras

Cada funcionalidade nova entra como uma pasta própria aqui, sem mexer no login:

```
src/funcionalidades/
  amigos/      → amigos.js (serviço) + telas
  mensagens/   → mensagens.js (serviço, Supabase Realtime) + telas
  chamadas/    → chamadas.js (WebRTC; sinalização via Supabase Realtime) + telas
```

## Regras da arquitetura

1. **Backend só nos serviços.** As telas nunca chamam o `supabase` direto: usam funções de um arquivo de serviço (como `src/services/auth.js` e `src/services/perfis.js`).
2. **Identidade = `perfis.id`** (o mesmo id de `auth.users`). Amigos, mensagens e chamadas referenciam `perfis(id)`, e a busca é feita pelo `@nick` (que é único).
3. **Banco versionado.** Cada mudança vira um arquivo novo em `supabase/migrations/`: `002_amigos.sql`, `003_mensagens.sql`… Sempre com RLS ligado e políticas do tipo "só participantes leem".
4. **Páginas protegidas** começam com `await exigirLogin()` (de `src/ui/protecao.js`).

## Esboço do que vem (referência)

- `002_amigos.sql`: tabela `amizades (de uuid, para uuid, status 'pendente'|'aceita', criado_em)` com RLS "só os dois envolvidos".
- `003_mensagens.sql`: `conversas`, `participantes`, `mensagens`; Realtime ligado na tabela `mensagens`.
- Chamadas: WebRTC no navegador. A sinalização (oferta/resposta/ICE) vai por um canal do Supabase Realtime, e o servidor TURN fica para produção.
