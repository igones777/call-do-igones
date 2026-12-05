// =====================================================================
//  NOTIFICAÇÕES — pedidos de amizade, mensagens e chamadas, com contador
//  de não lidas (no menu e no título da aba) e atualização em tempo real.
// =====================================================================
import { icone, escapar, toast, pintarIcones } from "../../ui/ui.js";
import { avatarHtml, nomeDe, tempoRelativo } from "../../ui/avatar.js";
import { minhasNotificacoes, marcarTodasLidas, apagarNotificacao, limparLidas } from "../../services/notificacoes.js";
import { responderPedido } from "../../services/social.js";

let el, app, ligado = false, lista = [];

const ICONE = { pedido: "addAmigo", aceito: "amigos", mensagem: "mensagem", chamada: "fone", chamada_perdida: "desligar" };

function textoDe(n) {
  const quem = `<b>${escapar(nomeDe({ nick: n.autor_nick, nome_exibicao: n.autor_nome }))}</b>`;
  const tipoCh = n.dados?.tipo === "video" ? "de vídeo" : "de voz";
  switch (n.tipo) {
    case "pedido": return `${quem} te enviou um pedido de amizade.`;
    case "aceito": return `${quem} aceitou seu pedido de amizade. Agora vocês são amigos!`;
    case "mensagem": return `${quem}: ${escapar(n.dados?.previa || "nova mensagem")}`;
    case "chamada": return `${quem} te ligou (chamada ${tipoCh}).`;
    case "chamada_perdida": return `Chamada ${tipoCh} perdida de ${quem}.`;
    default: return "Notificação";
  }
}

function acoes(n) {
  const pendente = app.contatos.find((c) => c.perfil_id === n.autor_id && c.situacao === "recebido");
  if (n.tipo === "pedido" && pendente) return `<button class="btn pequeno" data-acao="aceitar" data-amizade="${pendente.amizade_id}">${icone("check", 16)}Aceitar</button><button class="btn sec pequeno" data-acao="recusar" data-amizade="${pendente.amizade_id}">Recusar</button>`;
  if (n.tipo === "mensagem") return `<button class="btn sec pequeno" data-acao="abrir" data-conversa="${escapar(n.dados?.conversa || "")}">${icone("mensagem", 16)}Abrir conversa</button>`;
  if (n.tipo === "aceito" && app.ehAmigo(n.autor_id)) return `<button class="btn sec pequeno" data-acao="conversar" data-perfil="${n.autor_id}">${icone("mensagem", 16)}Mandar mensagem</button>`;
  if (n.tipo === "chamada_perdida" && app.ehAmigo(n.autor_id)) return `<button class="btn sec pequeno" data-acao="retornar" data-perfil="${n.autor_id}" data-tipo="${n.dados?.tipo === "video" ? "video" : "voz"}">${icone("fone", 16)}Ligar de volta</button>`;
  return "";
}

function desenhar() {
  const naoLidas = lista.filter((n) => !n.lida_em).length;
  el.innerHTML = `<div class="cab">
      <button class="icBtn abrirMenu" aria-label="Abrir menu">${icone("menu", 20)}</button>
      <span class="tituloCab">${icone("sino", 20)}Notificações</span>
      <span class="espaco"></span>
      ${naoLidas ? `<button class="btn sec pequeno" data-acao="lerTodas">${icone("check", 16)}Marcar como lidas</button>` : ""}
      ${lista.some((n) => n.lida_em) ? `<button class="btn sec pequeno" data-acao="limpar">${icone("lixo", 16)}Limpar lidas</button>` : ""}
    </div>
    <div class="conteudo largo">
      ${app.migracaoPendente ? `<div class="mensagem info">${icone("alerta", 18)}<span>Rode a migração 003 no Supabase para ativar as notificações.</span></div>`
        : lista.length ? `<div class="listaNotif">${lista.map((n) => `
          <div class="notif ${n.lida_em ? "" : "nova"}" data-id="${n.id}">
            <div class="icNotif ${n.tipo}">${avatarHtml({ nick: n.autor_nick, nome_exibicao: n.autor_nome, avatar_url: n.autor_avatar }, { tam: 42 })}<i>${icone(ICONE[n.tipo] || "sino", 13)}</i></div>
            <div class="textoNotif"><p>${textoDe(n)}</p><time>${tempoRelativo(n.criado_em)}</time><div class="acoesNotif">${acoes(n)}</div></div>
            <button class="icBtn apagarNotif" data-acao="apagar" title="Apagar" aria-label="Apagar notificação">${icone("x", 16)}</button>
          </div>`).join("")}</div>`
        : `<div class="vazioGrande">${icone("sino", 42)}<h3>Tudo em dia</h3><p>Pedidos de amizade, mensagens e chamadas aparecem aqui.</p></div>`}
    </div>`;
  pintarIcones(el);
}

async function recarregar() {
  if (app.migracaoPendente) { lista = []; return desenhar(); }
  try { lista = await minhasNotificacoes(); } catch (e) { toast(e.message, "erro"); }
  desenhar();
}

function ligarEventos() {
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const id = b.closest("[data-id]")?.dataset.id;
    try {
      switch (b.dataset.acao) {
        case "lerTodas": await marcarTodasLidas(); break;
        case "limpar": await limparLidas(); break;
        case "apagar": await apagarNotificacao(id); break;
        case "aceitar": b.classList.add("carregando"); await responderPedido(b.dataset.amizade, true); toast("Agora vocês são amigos!"); await app.recarregarContatos(); break;
        case "recusar": b.classList.add("carregando"); await responderPedido(b.dataset.amizade, false); toast("Pedido recusado.", "info"); await app.recarregarContatos(); break;
        case "abrir": return app.ir("conversa", b.dataset.conversa);
        case "conversar": return app.abrirConversaCom(b.dataset.perfil);
        case "retornar": return app.ligarPara(b.dataset.perfil, b.dataset.tipo);
      }
      await recarregar(); app.recarregarNotificacoes();
    } catch (erro) { toast(erro.message, "erro"); b.classList.remove("carregando"); }
  });
  app.ouvir("notificacao", () => { if (app.vista === "notificacoes") recarregar(); });
  app.ouvir("contatos", () => { if (app.vista === "notificacoes") desenhar(); });
}

export async function mostrar(elemento, contexto) {
  el = elemento; app = contexto;
  if (!ligado) { ligarEventos(); ligado = true; }
  await recarregar();
  // abriu a tela = viu: zera o contador (o destaque "nova" fica até sair)
  if (lista.some((n) => !n.lida_em)) marcarTodasLidas().then(() => app.recarregarNotificacoes()).catch(() => {});
}
