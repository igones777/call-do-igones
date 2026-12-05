// =====================================================================
//  AMIGOS — lista (online / todos), pedidos pendentes e adicionar pelo
//  @nick com busca enquanto digita. Atualiza sozinho em tempo real.
// =====================================================================
import { $, icone, escapar, toast, pintarIcones } from "../../ui/ui.js";
import { avatarHtml, nomeDe, TEXTO_STATUS } from "../../ui/avatar.js";
import { enviarPedido, responderPedido, cancelarPedido, removerAmigo, buscarPorNick } from "../../services/social.js";

let el, app, aba = "online", filtro = "", ligado = false;

const ABAS = [["online", "Online"], ["todos", "Todos"], ["pendentes", "Pendentes"]];

function cabecalho() {
  const pend = app.contatos.filter((c) => c.situacao !== "amigo").length;
  return `<div class="cab cabAbas">
    <button class="icBtn abrirMenu" aria-label="Abrir menu">${icone("menu", 20)}</button>
    <span class="tituloCab">${icone("amigos", 20)}Amigos</span>
    <span class="divisorCab"></span>
    <nav class="abas" role="tablist">
      ${ABAS.map(([id, nome]) => `<button role="tab" class="aba ${aba === id ? "ativa" : ""}" data-aba="${id}" aria-selected="${aba === id}">${nome}${id === "pendentes" && pend ? ` <b class="contadorMenu">${pend}</b>` : ""}</button>`).join("")}
      <button role="tab" class="aba abaDestaque ${aba === "adicionar" ? "ativa" : ""}" data-aba="adicionar" aria-selected="${aba === "adicionar"}">Adicionar amigo</button>
    </nav>
  </div>`;
}

function linha(c, acoes) {
  const st = c.situacao === "amigo" ? app.statusDe(c.perfil_id) : null;
  const sub = c.situacao === "amigo" ? TEXTO_STATUS[st] : c.situacao === "recebido" ? "Pedido de amizade recebido" : "Pedido enviado";
  return `<div class="linhaAmigo" data-perfil="${c.perfil_id}">
    ${avatarHtml(c, { tam: 40, status: st })}
    <div class="quemAmigo"><b>${escapar(nomeDe(c))} <small>@${escapar(c.nick)}</small></b><span class="sub ${st || ""}">${sub}</span></div>
    <div class="acoesAmigo">${acoes}</div>
  </div>`;
}
const botao = (acao, ic, titulo, extra = "") => `<button class="icRedondo ${extra}" data-acao="${acao}" title="${titulo}" aria-label="${titulo}">${icone(ic, 18)}</button>`;

function vazio(ic, titulo, texto, acao = "") {
  return `<div class="vazioGrande">${icone(ic, 42)}<h3>${titulo}</h3><p>${texto}</p>${acao}</div>`;
}

function corpo() {
  if (app.migracaoPendente) {
    return `<div class="mensagem info">${icone("alerta", 18)}<span>Para ativar amigos, conversas, notificações e chamadas, rode o arquivo <b>supabase/migrations/003_social.sql</b> no SQL Editor do Supabase (veja o LEIA-ME).</span></div>`;
  }
  const amigos = app.contatos.filter((c) => c.situacao === "amigo");
  const termo = filtro.toLowerCase();
  const filtrar = (l) => (termo ? l.filter((c) => (c.nick + " " + (c.nome_exibicao || "")).toLowerCase().includes(termo)) : l);
  const acoesAmigo = botao("mensagem", "mensagem", "Mensagem") + botao("voz", "fone", "Chamada de voz") + botao("video", "video", "Chamada de vídeo") + botao("remover", "x", "Remover amigo", "perigo");

  if (aba === "online" || aba === "todos") {
    let lista = aba === "online" ? amigos.filter((c) => app.statusDe(c.perfil_id) !== "offline") : amigos;
    // online primeiro, depois ocupados, depois offline
    const ordem = { online: 0, ocupado: 1, offline: 2 };
    lista = filtrar(lista).sort((a, b) => ordem[app.statusDe(a.perfil_id)] - ordem[app.statusDe(b.perfil_id)]);
    if (!amigos.length) return vazio("addAmigo", "Ninguém por aqui ainda", "Adicione seus amigos pelo @nick para conversar e fazer chamadas.", `<button class="btn" data-aba="adicionar">${icone("addAmigo", 18)}Adicionar amigo</button>`);
    return `<div class="buscaLista"><div class="entrada"><i data-ic="busca" data-tam="17"></i><input id="filtroAmigos" placeholder="Buscar entre seus amigos" value="${escapar(filtro)}"></div></div>
      <div class="rotuloLista">${aba === "online" ? "Online" : "Todos os amigos"} — ${lista.length}</div>
      ${lista.length ? lista.map((c) => linha(c, acoesAmigo)).join("") : `<p class="vazioLateral">${aba === "online" ? "Nenhum amigo online agora." : "Nenhum amigo com esse nome."}</p>`}`;
  }
  if (aba === "pendentes") {
    const rec = app.contatos.filter((c) => c.situacao === "recebido"), env = app.contatos.filter((c) => c.situacao === "enviado");
    if (!rec.length && !env.length) return vazio("sino", "Nenhum pedido pendente", "Quando alguém te adicionar, o pedido aparece aqui.");
    return (rec.length ? `<div class="rotuloLista">Recebidos — ${rec.length}</div>` + rec.map((c) => linha(c, botao("aceitar", "check", "Aceitar", "ok") + botao("recusar", "x", "Recusar", "perigo"))).join("") : "")
      + (env.length ? `<div class="rotuloLista">Enviados — ${env.length}</div>` + env.map((c) => linha(c, botao("cancelar", "x", "Cancelar pedido", "perigo"))).join("") : "");
  }
  // adicionar
  return `<div class="adicionarBox">
      <h2>Adicionar amigo</h2>
      <p>Digite o @nick da pessoa. Ela recebe o pedido na hora.</p>
      <form id="formAdicionar" class="linhaAdicionar" novalidate>
        <div class="entrada comPrefixo"><i data-ic="usuario" data-tam="18"></i><b class="prefixo">@</b>
          <input id="nickAdicionar" maxlength="21" placeholder="nick do seu amigo" autocomplete="off" spellcheck="false" autocapitalize="off"></div>
        <button class="btn" id="botaoAdicionar" type="submit">Enviar pedido</button>
      </form>
      <div class="mensagem" id="msgAdicionar" hidden role="alert"></div>
    </div>
    <div class="rotuloLista" id="rotuloBusca" hidden>Pessoas encontradas</div>
    <div id="resultadosBusca"></div>`;
}

function desenhar() {
  const foco = document.activeElement?.id, pos = document.activeElement?.selectionStart;
  el.innerHTML = cabecalho() + `<div class="conteudo largo">${corpo()}</div>`;
  pintarIcones(el);
  if (foco && el.querySelector("#" + foco)) { const i = el.querySelector("#" + foco); i.focus(); try { i.setSelectionRange(pos, pos); } catch {} }
}

// ---------- busca enquanto digita (na aba Adicionar) ----------
let esperaBusca, ultimaBusca = 0;
async function buscar(termo) {
  const n = ++ultimaBusca;
  const caixa = el.querySelector("#resultadosBusca");
  if (!caixa) return;
  if (termo.replace("@", "").trim().length < 2) { caixa.innerHTML = ""; el.querySelector("#rotuloBusca").hidden = true; return; }
  try {
    const achados = await buscarPorNick(termo, app.usuario.id);
    if (n !== ultimaBusca) return;
    el.querySelector("#rotuloBusca").hidden = false;
    caixa.innerHTML = achados.length ? achados.map((p) => {
      const rel = app.contatos.find((c) => c.perfil_id === p.id);
      const acao = !rel ? `<button class="btn pequeno" data-acao="pedir" data-nick="${escapar(p.nick)}">${icone("addAmigo", 16)}Adicionar</button>`
        : rel.situacao === "amigo" ? `<span class="selinho ok">Amigos</span>`
        : rel.situacao === "enviado" ? `<span class="selinho">Pedido enviado</span>`
        : `<button class="btn pequeno" data-acao="aceitar">${icone("check", 16)}Aceitar pedido</button>`;
      return linha({ ...p, perfil_id: p.id, situacao: rel?.situacao || "busca" }, acao).replace(/<span class="sub[^"]*">[^<]*<\/span>/, `<span class="sub">#${String(p.numero ?? "").padStart(6, "0")}</span>`);
    }).join("") : `<p class="vazioLateral">Ninguém com um @nick começando por “${escapar(termo.replace("@", ""))}”.</p>`;
    pintarIcones(caixa);
  } catch (e) { caixa.innerHTML = `<p class="vazioLateral">${escapar(e.message)}</p>`; }
}

async function pedir(nick, botaoEl) {
  const msg = el.querySelector("#msgAdicionar");
  botaoEl?.classList.add("carregando");
  try {
    const r = await enviarPedido(nick);
    toast(r === "aceito" ? "@" + nick + " já tinha te adicionado: agora vocês são amigos!" : "Pedido enviado para @" + nick + "!");
    if (msg) { msg.hidden = true; }
    const campo = el.querySelector("#nickAdicionar"); if (campo) campo.value = "";
    await app.recarregarContatos();
  } catch (e) {
    if (msg) { msg.className = "mensagem erro"; msg.hidden = false; msg.innerHTML = icone("alerta", 18) + "<span></span>"; msg.querySelector("span").textContent = e.message; }
    else toast(e.message, "erro");
  } finally { botaoEl?.classList.remove("carregando"); }
}

function ligarEventos() {
  el.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-aba]");
    if (a) { aba = a.dataset.aba; filtro = ""; desenhar(); if (aba === "adicionar") el.querySelector("#nickAdicionar")?.focus(); return; }
    const b = e.target.closest("[data-acao]");
    if (!b) return;
    const perfilId = b.closest("[data-perfil]")?.dataset.perfil;
    const c = app.contatos.find((x) => x.perfil_id === perfilId);
    try {
      switch (b.dataset.acao) {
        case "pedir": return pedir(b.dataset.nick, b);
        case "mensagem": return app.abrirConversaCom(perfilId);
        case "voz": case "video": return app.ligarPara(perfilId, b.dataset.acao);
        case "aceitar": b.classList.add("carregando"); await responderPedido(c.amizade_id, true); toast("Agora vocês são amigos!"); break;
        case "recusar": b.classList.add("carregando"); await responderPedido(c.amizade_id, false); toast("Pedido recusado.", "info"); break;
        case "cancelar": b.classList.add("carregando"); await cancelarPedido(c.amizade_id); toast("Pedido cancelado.", "info"); break;
        case "remover":
          if (!b.classList.contains("confirmar")) { b.classList.add("confirmar"); b.title = "Clique de novo para remover"; setTimeout(() => b.classList.remove("confirmar"), 3000); toast("Clique de novo no ✕ para remover " + nomeDe(c) + ".", "info"); return; }
          b.classList.add("carregando"); await removerAmigo(perfilId); toast(nomeDe(c) + " foi removido dos amigos.", "info"); break;
      }
      await app.recarregarContatos();
    } catch (erro) { toast(erro.message, "erro", 5000); b.classList.remove("carregando"); }
  });
  el.addEventListener("input", (e) => {
    if (e.target.id === "filtroAmigos") { filtro = e.target.value; desenhar(); }
    if (e.target.id === "nickAdicionar") { clearTimeout(esperaBusca); const v = e.target.value; esperaBusca = setTimeout(() => buscar(v), 300); }
  });
  el.addEventListener("submit", (e) => {
    if (e.target.id !== "formAdicionar") return;
    e.preventDefault();
    const nick = el.querySelector("#nickAdicionar").value.trim().replace(/^@/, "");
    if (!nick) return;
    pedir(nick, el.querySelector("#botaoAdicionar"));
  });
  const redesenhar = () => { if (app.vista === "amigos" && aba !== "adicionar") desenhar(); };
  app.ouvir("contatos", () => { if (app.vista !== "amigos") return; if (aba === "adicionar") { el.querySelector(".abas") && (el.querySelector(".cabAbas").outerHTML = cabecalho()); buscar(el.querySelector("#nickAdicionar")?.value || ""); } else desenhar(); });
  app.ouvir("presenca", redesenhar);
}

export function mostrar(elemento, contexto, param) {
  el = elemento; app = contexto;
  if (param === "adicionar") aba = "adicionar";
  else if (!ligado && app.contadores.pedidos) aba = "pendentes";
  if (!ligado) { ligarEventos(); ligado = true; }
  desenhar();
}
