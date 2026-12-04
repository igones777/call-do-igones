# Funcionalidades futuras

Cada funcionalidade nova entra como uma pasta própria aqui, sem mexer no login:

```
src/funcionalidades/
  amigos/         → lista de amigos + solicitações (aceitar/recusar)
  mensagens/      → conversas privadas em tempo real (Supabase Realtime)
  chamadas/       → voz, vídeo e compartilhar tela (WebRTC)
  notificacoes/   → avisos em tempo real
```

Cada pasta terá um `index.js` exportando `montar(elemento, { usuario, perfil })`. Para aparecer no app, basta ativar o módulo em `src/app/modulos.js`.

O plano completo (tabelas, regras de segurança, tempo real, WebRTC) está em [`docs/ARQUITETURA.md`](../../docs/ARQUITETURA.md).

**Ainda não implementado:** por enquanto essas funcionalidades aparecem no app apenas como "em breve".
