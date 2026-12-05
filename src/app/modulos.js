// =====================================================================
//  REGISTRO DE TELAS DO APP
//  A barra lateral do app.html é montada a partir desta lista. Cada tela
//  é uma pasta em src/funcionalidades/<id>/ com um index.js que exporta
//  montar(elemento, contexto). As conversas aparecem abaixo, em
//  "Mensagens diretas", e as chamadas abrem por cima de tudo.
// =====================================================================

export const MODULOS = [
  { id: "amigos", nome: "Amigos", icone: "amigos", contador: "pedidos" },
  { id: "notificacoes", nome: "Notificações", icone: "sino", contador: "notificacoes" },
  { id: "conta", nome: "Minha conta", icone: "usuario" },
];
