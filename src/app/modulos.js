// =====================================================================
//  REGISTRO DE MÓDULOS DO APP
//  A barra lateral do app.html é montada a partir desta lista.
//
//  Para ligar uma funcionalidade nova no futuro:
//    1. crie a pasta em src/funcionalidades/<id>/ com um index.js que
//       exporte  montar(elemento, { usuario, perfil })  e, se quiser,
//       desmontar()
//    2. troque  status: "em-breve"  por  status: "ativo"  e preencha
//       carregar: () => import("../funcionalidades/<id>/index.js")
//    3. rode a migração SQL correspondente (veja docs/ARQUITETURA.md)
//  O login, o perfil e a proteção de páginas não precisam mudar.
// =====================================================================

export const MODULOS = [
  { id: "conta", grupo: "Geral", nome: "Minha conta", icone: "usuario", status: "ativo", nativo: true },

  { id: "amigos", grupo: "Social", nome: "Amigos", icone: "amigos", status: "em-breve",
    descricao: "Lista de amigos e quem está online" },
  { id: "solicitacoes", grupo: "Social", nome: "Solicitações", icone: "addAmigo", status: "em-breve",
    descricao: "Pedidos de amizade: aceitar ou recusar" },
  { id: "mensagens", grupo: "Social", nome: "Conversas", icone: "mensagem", status: "em-breve",
    descricao: "Conversas privadas em tempo real" },
  { id: "notificacoes", grupo: "Social", nome: "Notificações", icone: "sino", status: "em-breve",
    descricao: "Avisos de pedidos, mensagens e chamadas" },

  { id: "voz", grupo: "Chamadas", nome: "Chamada de voz", icone: "fone", status: "em-breve",
    descricao: "Áudio em tempo real com os amigos" },
  { id: "video", grupo: "Chamadas", nome: "Chamada de vídeo", icone: "video", status: "em-breve",
    descricao: "Câmera ligada, cara a cara" },
  { id: "tela", grupo: "Chamadas", nome: "Compartilhar tela", icone: "tela", status: "em-breve",
    descricao: "Mostre sua tela durante a chamada" },
];

/** Agrupa os módulos para desenhar a barra lateral. */
export function modulosPorGrupo() {
  const grupos = new Map();
  for (const m of MODULOS) {
    if (!grupos.has(m.grupo)) grupos.set(m.grupo, []);
    grupos.get(m.grupo).push(m);
  }
  return grupos;
}
