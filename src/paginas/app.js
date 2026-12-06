// =====================================================================
//  APP (área logada) — esqueleto: login obrigatório, menu lateral,
//  conversas, status/presença, contadores e navegação entre as telas.
//  Cada tela fica em src/funcionalidades/<nome>/index.js.
// =====================================================================
import { $, iniciarPagina, pintarIcones, icone, escapar, toast, irPara, comCarregando } from "../ui/ui.js";
import { sair } from "../services/auth.js";
import { meuPerfil, meuStatus } from "../services/perfis.js";
import { exigirLogin } from "../ui/protecao.js";
import { MODULOS } from "../app/modulos.js";
import { meusContatos, entrarNaPresenca, salvarStatus, aoMudarAmizades } from "../services/social.js";
import { minhasConversas, abrirConversa, aoChegarMensagem } from "../services/conversas.js";
import { contarNaoLidas, aoMudarNotificacoes } from "../services/notificacoes.js";
import { avatarHtml, nomeDe, TEXTO_STATUS } from "../ui/avatar.js";
import { tocar, sonsLigados, ligarSons } from "../ui/sons.js";
import * as telaAmigos from "../funcionalidades/amigos/index.js";
import * as telaMensagens from "../funcionalidades/mensagens/index.js";
import * as telaNotificacoes from "../funcionalidades/notificacoes/index.js";
import * as telaConta from "../funcionalidades/conta/index.js";
import * as chamadas from "../funcionalidades/chamadas/index.js";

iniciarPagina();

// ---------- estado compartilhado entre as telas ----------
const app = {
  usuario: null, perfil: null,
  presenca: new Map(),          // id → "online" | "ocupado" (quem não está aqui = offline)
  contatos: [], conversas: [],
  contadores: { pedidos: 0, notificacoes: 0 },
  vista: null, conversaAberta: null,
  migracaoPendente: false,
  bus: new EventTarget(),
  emitir(nome, detalhe) { this.bus.dispatchEvent(new CustomEvent(nome, { detail: detalhe })); },
  ouvir(nome, fn) { this.bus.addEventListener(nome, (e) => fn(e.detail)); },
  statusDe(id) {
    if (id === this.usuario.id) return this.perfil.status_preferido === "invisivel" ? "offline" : this.perfil.status_preferido;
    return this.presenca.get(id) || "offline";
  },
  ehAmigo(id) { return this.contatos.some((c) => c.perfil_id === id && c.situacao === "amigo"); },
  ocupado() { return this.perfil.status_preferido === "ocupado"; },
};

// ---------- navegação (o endereço guarda a tela: #amigos, #conversa/<id>...) ----------
const TELAS = { amigos: telaAmigos, conversa: telaMensagens, notificacoes: telaNotificacoes, conta: telaConta };
function mostrar(vista, param) {
  if (!TELAS[vista]) vista = "amigos";
  if (app.vista === "conversa" && vista !== "conversa") telaMensagens.fechar?.();
  app.vista = vista;
  app.conversaAberta = vista === "conversa" ? param : null;
  for (const v of Object.keys(TELAS)) $("#vista-" + v).hidden = v !== vista;
  TELAS[vista].mostrar($("#vista-" + vista), app, param);
  document.body.classList.remove("menuAberto");
  pintarMenu();
  pintarConversas();
}
app.ir = (vista, param) => {
  const hash = "#" + vista + (param ? "/" + param : "");
  if (location.hash === hash) mostrar(vista, param);
  else location.hash = hash;
};
addEventListener("hashchange", () => { const [v, p] = location.hash.slice(1).split("/"); mostrar(v, p); });

app.abrirConversaCom = async (perfilId) => {
  const existente = app.conversas.find((c) => c.perfil_id === perfilId);
  if (existente) return app.ir("conversa", existente.conversa_id);
  try {
    const id = await abrirConversa(perfilId);
    await app.recarregarConversas();
    app.ir("conversa", id);
  } catch (e) { toast(e.message, "erro", 5000); }
};

// ---------- recarregar dados ----------
app.recarregarContatos = async () => {
  try {
    app.contatos = await meusContatos();
    app.contadores.pedidos = app.contatos.filter((c) => c.situacao === "recebido").length;
    app.migracaoPendente = false;
  } catch (e) { app.migracaoPendente = /migração 003/.test(e.message); if (!app.migracaoPendente) toast(e.message, "erro", 5000); app.contatos = []; }
  pintarContadores();
  app.emitir("contatos");
};
app.recarregarConversas = async () => {
  if (app.migracaoPendente) return;
  try { app.conversas = await minhasConversas(); } catch { app.conversas = []; }
  pintarConversas();
  pintarContadores();
  app.emitir("conversas");
};
app.recarregarNotificacoes = async () => {
  if (app.migracaoPendente) return;
  try { app.contadores.notificacoes = await contarNaoLidas(); } catch { /* sem 003 */ }
  pintarContadores();
};

// ---------- menu lateral ----------
function pintarMenu() {
  $("#menuModulos").innerHTML = MODULOS.map((m) => {
    const n = m.contador ? app.contadores[m.contador] : 0;
    return `<button class="canal ${app.vista === m.id ? "ativo" : ""}" data-ir="${m.id}">${icone(m.icone, 19)}<span>${escapar(m.nome)}</span>${n ? `<b class="contadorMenu">${n > 99 ? "99+" : n}</b>` : ""}</button>`;
  }).join("");
}
function pintarConversas() {
  const lista = $("#listaConversas");
  if (app.migracaoPendente) { lista.innerHTML = `<p class="vazioLateral">Rode a migração 003 para ativar as conversas.</p>`; return; }
  if (!app.conversas.length) { lista.innerHTML = `<p class="vazioLateral">Suas conversas aparecem aqui. Abra uma pela lista de amigos.</p>`; return; }
  lista.innerHTML = app.conversas.map((c) => {
    const previa = c.ultimo_autor ? (c.ultimo_autor === app.usuario.id ? "Você: " : "") + (c.ultima_imagem ? "📷 Imagem" : c.ultimo_texto || "") : "Conversa nova";
    return `<button class="itemDm ${app.conversaAberta === c.conversa_id ? "ativo" : ""} ${c.nao_lidas ? "naoLida" : ""}" data-conversa="${c.conversa_id}">
      ${avatarHtml(c, { tam: 34, status: app.statusDe(c.perfil_id) })}
      <span class="dmTexto"><b>${escapar(nomeDe(c))}</b><small>${escapar(previa)}</small></span>
      ${c.nao_lidas ? `<i class="naoLidas">${c.nao_lidas > 99 ? "99+" : c.nao_lidas}</i>` : ""}
    </button>`;
  }).join("");
}
function pintarContadores() {
  const naoLidasMsg = app.conversas.reduce((s, c) => s + (c.nao_lidas || 0), 0);
  for (const el of document.querySelectorAll("[data-contador]")) {
    const n = app.contadores[el.dataset.contador];
    el.hidden = !n; el.textContent = n > 99 ? "99+" : n;
  }
  pintarMenu();
  const total = app.contadores.notificacoes;
  document.title = (total ? `(${total}) ` : "") + (naoLidasMsg ? "💬 " : "") + "CALL DO IGONES";
}
function pintarEu() {
  const st = app.statusDe(app.usuario.id);
  $("#avatarMini").outerHTML = avatarHtml(app.perfil, { tam: 34, status: st }).replace('class="avatar ', 'id="avatarMini" class="avatar ');
  $("#nomeMini").textContent = nomeDe(app.perfil);
  $("#statusMini").textContent = TEXTO_STATUS[app.perfil.status_preferido] || "Online";
  for (const b of document.querySelectorAll("#menuStatus [data-status]")) b.classList.toggle("ativo", b.dataset.status === app.perfil.status_preferido);
}
app.ouvir("perfil", pintarEu);

function pintarBotaoSons() {
  $("#botaoSons").innerHTML = icone(sonsLigados() ? "volume" : "mudo", 18);
  $("#botaoSons").title = sonsLigados() ? "Sons ligados (clique para silenciar)" : "Sons desligados (clique para ligar)";
}

// ---------- início ----------
(async () => {
  const usuario = await exigirLogin(() => !chamadas.emChamada());
  if (!usuario) return;
  app.usuario = usuario;

  try { app.perfil = await meuPerfil(usuario.id); }
  catch (erro) {
    $("#carregando").innerHTML = `<div class="cartao"><div class="estado"><div class="icGrande erro">${icone("alerta", 34)}</div><h1>Não consegui carregar seu perfil</h1><p>${escapar(erro.message)}</p><div class="acoes"><a class="btn" href="app.html">Tentar de novo</a></div></div></div>`;
    return;
  }
  app.perfil.status_preferido = await meuStatus(usuario.id);

  await app.recarregarContatos();
  await Promise.all([app.recarregarConversas(), app.recarregarNotificacoes()]);

  pintarEu(); pintarBotaoSons(); pintarIcones();
  telaConta.preparar($("#vista-conta"), app);
  chamadas.iniciar(app);
  $("#carregando").remove();
  $("#app").hidden = false;
  const [v, p] = location.hash.slice(1).split("/");
  mostrar(v || "amigos", p);

  if (app.migracaoPendente) return; // sem a 003, só a conta funciona

  // presença (online/ocupado/offline em tempo real)
  const presenca = entrarNaPresenca(usuario.id, app.perfil.status_preferido, (mapa) => {
    app.presenca = mapa; app.presenca.delete(usuario.id);
    pintarConversas(); app.emitir("presenca");
  });

  // tempo real: amizades, mensagens e notificações
  aoMudarAmizades(() => { app.recarregarContatos(); app.recarregarConversas(); });
  aoChegarMensagem((msg) => {
    app.emitir("mensagem", msg);
    app.recarregarConversas();
  });
  aoMudarNotificacoes(usuario.id, ({ eventType, new: n }) => {
    app.recarregarNotificacoes();
    app.emitir("notificacao", n);
    if (eventType !== "INSERT" || app.ocupado()) return;
    if (n.tipo === "mensagem") {
      const vendo = app.conversaAberta === n.dados?.conversa && document.hasFocus();
      if (!vendo) tocar("mensagem");
    } else if (n.tipo === "pedido" || n.tipo === "aceito") {
      tocar("notificacao");
      toast(n.tipo === "pedido" ? "Novo pedido de amizade!" : "Seu pedido de amizade foi aceito!", "info");
    }
  });
  // ao voltar para a aba, confere se perdeu algo
  addEventListener("focus", () => { app.recarregarConversas(); app.recarregarNotificacoes(); });

  // ---------- status ----------
  const menuStatus = $("#menuStatus"), botaoStatus = $("#botaoStatus");
  const abrirStatus = (abrir) => { menuStatus.hidden = !abrir; botaoStatus.setAttribute("aria-expanded", String(abrir)); };
  botaoStatus.addEventListener("click", (e) => { e.stopPropagation(); abrirStatus(menuStatus.hidden); });
  document.addEventListener("click", (e) => { if (!menuStatus.contains(e.target)) abrirStatus(false); });
  menuStatus.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-status]");
    if (!b) return;
    abrirStatus(false);
    const anterior = app.perfil.status_preferido;
    app.perfil.status_preferido = b.dataset.status;
    pintarEu(); presenca.mudarStatus(b.dataset.status);
    try { await salvarStatus(usuario.id, b.dataset.status); }
    catch (erro) { app.perfil.status_preferido = anterior; pintarEu(); presenca.mudarStatus(anterior); toast(erro.message, "erro"); }
  });
})();

// ---------- cliques gerais ----------
document.addEventListener("click", (e) => {
  const ir = e.target.closest("[data-ir]");
  if (ir) return app.ir(ir.dataset.ir);
  const dm = e.target.closest("[data-conversa]");
  if (dm && dm.closest("#listaConversas")) return app.ir("conversa", dm.dataset.conversa);
  if (e.target.closest(".abrirMenu")) document.body.classList.add("menuAberto");
  if (e.target.closest("#veu")) document.body.classList.remove("menuAberto");
});
$("#buscaRapida").addEventListener("click", () => { app.ir("amigos", "adicionar"); });
$("#botaoSons").addEventListener("click", () => { ligarSons(!sonsLigados()); pintarBotaoSons(); if (sonsLigados()) tocar("notificacao"); });
$("#sairRapido").addEventListener("click", () => comCarregando($("#sairRapido"), async () => { await chamadas.encerrarTudo(); await sair("local"); irPara("entrar.html?aviso=saiu"); }));
app.sairDaConta = async (escopo) => { await chamadas.encerrarTudo(); await sair(escopo); irPara("entrar.html?aviso=saiu"); };
