// =====================================================================
//  CHAMADAS (interface) — tocar/atender/recusar, chamada em andamento com
//  microfone, câmera, compartilhar tela, volume, tela cheia e minimizar.
//  A parte de rede (WebRTC + sinalização) está em services/chamadas.js.
// =====================================================================
import { $, icone, escapar, toast } from "../../ui/ui.js";
import { avatarHtml, nomeDe } from "../../ui/avatar.js";
import { tocar, tocarChamando } from "../../ui/sons.js";
import { abrirConversa } from "../../services/conversas.js";
import { iniciarChamada, atualizarChamada, aoMudarChamadas, SessaoChamada, podeCompartilharTela } from "../../services/chamadas.js";

let app, camada;
let sessao = null;        // chamada em andamento
let info = null;          // { id, tipo, outro, souQuemLigou, status, inicio }
let recebendo = null;     // chamada tocando para mim { chamada, outro, pararSom }
let pararSom = () => {}, timerRelogio = null, timerNinguem = null;
let remoto = { mic: true, cam: false, tela: false };
let midiaRemota = null;

const perfilDe = (id) => app.contatos.find((c) => c.perfil_id === id) || app.conversas.find((c) => c.perfil_id === id) || { nick: "alguém" };

// ---------- ligar ----------
async function ligarNaConversa(conversaId, tipo) {
  if (sessao || recebendo) return toast("Você já está em uma chamada.", "erro");
  const conv = app.conversas.find((c) => c.conversa_id === conversaId);
  const outro = conv ? { ...conv, id: conv.perfil_id } : null;
  if (!outro) return toast("Conversa não encontrada.", "erro");
  if (app.statusDe(outro.id) === "offline") toast(nomeDe(outro) + " parece offline. Vamos tentar mesmo assim.", "info");
  info = { id: null, tipo, outro, souQuemLigou: true, status: "preparando" };
  desenharPainel();
  try {
    info.id = await iniciarChamada(conversaId, tipo);
    sessao = criarSessao(info.id, true, tipo);
    await sessao.preparar();
    info.status = "chamando";
    desenharPainel();
    pararSom = tocarChamando(false);
    timerNinguem = setTimeout(() => {
      if (info?.status === "chamando") { atualizarChamada(info.id, "perdida").catch(() => {}); sessao?.encerrarLocal(nomeDe(outro) + " não atendeu."); }
    }, 45000);
  } catch (e) {
    if (info?.id) atualizarChamada(info.id, "cancelada").catch(() => {});
    sessao?.encerrarLocal(null); limparTudo();
    toast(e.message, "erro", 6000);
  }
}
async function ligarPara(perfilId, tipo) {
  try {
    const id = await abrirConversa(perfilId);
    await app.recarregarConversas();
    await ligarNaConversa(id, tipo);
  } catch (e) { toast(e.message, "erro", 5000); }
}

// ---------- atender ----------
function mostrarRecebendo(chamada) {
  const outro = { ...perfilDe(chamada.de), id: chamada.de };
  recebendo = { chamada, outro, pararSom: app.ocupado() ? () => {} : tocarChamando(true) };
  const div = document.createElement("div");
  div.className = "chamadaEntrando";
  div.id = "chamadaEntrando";
  div.setAttribute("role", "alertdialog");
  div.setAttribute("aria-label", "Chamada recebida");
  div.innerHTML = `<div class="cartaoEntrando">
      <div class="anelChamada">${avatarHtml(outro, { tam: 88 })}</div>
      <h2>${escapar(nomeDe(outro))}</h2>
      <p>${chamada.tipo === "video" ? "Chamada de vídeo" : "Chamada de voz"} recebida…</p>
      <div class="botoesEntrando">
        <button class="redondo recusar" data-r="recusar" title="Recusar" aria-label="Recusar">${icone("desligar", 26)}</button>
        ${chamada.tipo === "video" ? `<button class="redondo atender" data-r="video" title="Atender com vídeo" aria-label="Atender com vídeo">${icone("video", 26)}</button>` : ""}
        <button class="redondo atender" data-r="voz" title="${chamada.tipo === "video" ? "Atender só com áudio" : "Atender"}" aria-label="Atender">${icone("fone", 26)}</button>
      </div>
    </div>`;
  camada.appendChild(div);
  div.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-r]");
    if (!b || !recebendo) return;
    const r = b.dataset.r, ch = recebendo.chamada;
    fecharRecebendo();
    if (r === "recusar") return atualizarChamada(ch.id, "recusada").catch(() => {});
    await atender(ch, outro, r === "video" ? "video" : "voz");
  });
  // se ninguém atender em 45 s, para de tocar
  setTimeout(() => { if (recebendo?.chamada.id === chamada.id) fecharRecebendo(); }, 45000);
}
function fecharRecebendo() {
  recebendo?.pararSom();
  recebendo = null;
  document.getElementById("chamadaEntrando")?.remove();
}
async function atender(chamada, outro, tipo) {
  info = { id: chamada.id, tipo, outro, souQuemLigou: false, status: "conectando" };
  desenharPainel();
  try {
    sessao = criarSessao(chamada.id, false, tipo);
    await atualizarChamada(chamada.id, "aceita");
    await sessao.preparar();
    sessao.avisarPronto();
  } catch (e) {
    atualizarChamada(chamada.id, "encerrada").catch(() => {});
    sessao?.encerrarLocal(null); limparTudo();
    toast(e.message, "erro", 6000);
  }
}

// ---------- sessão (eventos da rede) ----------
function criarSessao(id, souQuemLigou, tipo) {
  remoto = { mic: true, cam: false, tela: false };
  midiaRemota = null;
  return new SessaoChamada({
    id, souQuemLigou, tipo,
    eventos: {
      midiaLocal: (local) => { pintarLocal(local); pintarControles(); },
      midiaRemota: (m) => { midiaRemota = m; pintarRemoto(); },
      estadoRemoto: (e) => { remoto = e; pintarRemoto(); },
      conexao: (estado) => {
        if (!info) return;
        if (estado === "connected" && info.status !== "conectada") { info.status = "conectada"; info.inicio ||= Date.now(); pararSom(); tocar("entrou"); iniciarRelogio(); }
        else if (estado === "disconnected") info.status = "reconectando";
        pintarStatus();
      },
      erro: (msg) => toast(msg, "erro", 7000),
      fim: (motivo) => { if (motivo) toast(motivo, "info", 5000); tocar("saiu"); limparTudo(); },
    },
  });
}

// ---------- painel da chamada ----------
function desenharPainel() {
  let p = document.getElementById("painelChamada");
  if (!p) {
    p = document.createElement("div");
    p.id = "painelChamada"; p.className = "painelChamada";
    p.innerHTML = `
      <div class="topoChamada">
        <span class="quemChamada"></span>
        <span class="espaco"></span>
        <button class="icBtn" data-c="mini" title="Minimizar" aria-label="Minimizar chamada">${icone("telaCheia", 18)}</button>
      </div>
      <div class="palcoVideos">
        <div class="tile tileTela" id="tileTela" hidden><video id="videoTela" autoplay playsinline muted></video><span class="rotuloTile"></span><button class="icBtn tileCheia" data-c="cheia" data-alvo="tileTela" title="Tela cheia" aria-label="Tela cheia">${icone("telaCheia", 18)}</button></div>
        <div class="tile tileRemoto" id="tileRemoto"><video id="videoRemoto" autoplay playsinline muted hidden></video><div class="semVideo" id="semVideoRemoto"></div><span class="rotuloTile" id="rotuloRemoto"></span><button class="icBtn tileCheia" data-c="cheia" data-alvo="tileRemoto" title="Tela cheia" aria-label="Tela cheia">${icone("telaCheia", 18)}</button></div>
        <div class="tile tileLocal" id="tileLocal"><video id="videoLocal" autoplay playsinline muted hidden></video><div class="semVideo" id="semVideoLocal"></div><span class="rotuloTile">Você</span></div>
      </div>
      <audio id="audioRemoto" autoplay></audio>
      <div class="controlesChamada">
        <button class="controle" data-c="mic" aria-label="Microfone"></button>
        <button class="controle" data-c="cam" aria-label="Câmera"></button>
        <button class="controle" data-c="tela" aria-label="Compartilhar tela"></button>
        <label class="controleVolume" title="Volume da outra pessoa">${icone("volume", 18)}<input type="range" id="volume" min="0" max="100" value="100" aria-label="Volume da outra pessoa"></label>
        <button class="controle desligarCh" data-c="desligar" title="Desligar" aria-label="Desligar">${icone("desligar", 22)}</button>
      </div>`;
    camada.appendChild(p);
    p.addEventListener("click", aoClicarPainel);
    p.querySelector("#volume").addEventListener("input", (e) => { $("#audioRemoto").volume = e.target.value / 100; });
  }
  p.querySelector(".quemChamada").innerHTML = avatarHtml(info.outro, { tam: 28 }) + `<span><b>${escapar(nomeDe(info.outro))}</b><small id="statusChamada"></small></span>`;
  $("#semVideoRemoto").innerHTML = avatarHtml(info.outro, { tam: 96 });
  $("#rotuloRemoto").textContent = nomeDe(info.outro);
  $("#semVideoLocal").innerHTML = avatarHtml(app.perfil, { tam: 56 });
  pintarStatus(); pintarControles();
}
function pintarStatus() {
  const s = document.getElementById("statusChamada");
  if (!s || !info) return;
  const textos = { preparando: "Preparando…", chamando: "Chamando…", conectando: "Conectando…", reconectando: "Reconectando…" };
  if (textos[info.status]) s.textContent = textos[info.status];
  else if (info.inicio) { const t = Math.floor((Date.now() - info.inicio) / 1000); s.textContent = String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); }
  document.getElementById("painelChamada")?.classList.toggle("tocando", info.status === "chamando");
}
function iniciarRelogio() { clearInterval(timerRelogio); timerRelogio = setInterval(pintarStatus, 1000); }

function pintarControles() {
  const p = document.getElementById("painelChamada");
  if (!p || !info) return;
  const e = sessao?.estado || { mic: true, cam: info.tipo === "video", tela: false };
  const def = (c, ativo, icOn, icOff, tOn, tOff) => { const b = p.querySelector(`[data-c="${c}"]`); b.innerHTML = icone(ativo ? icOn : icOff, 22); b.title = ativo ? tOn : tOff; b.classList.toggle("desligado", !ativo && c !== "tela"); b.classList.toggle("ligado", ativo && c === "tela"); b.setAttribute("aria-pressed", String(ativo)); };
  def("mic", e.mic, "mic", "micOff", "Desativar microfone", "Ativar microfone");
  def("cam", e.cam, "video", "videoOff", "Desligar câmera (vira chamada de voz)", "Ligar câmera (vira chamada de vídeo)");
  def("tela", e.tela, "telaParar", "tela", "Parar de compartilhar", "Compartilhar tela, janela ou aba");
  p.querySelector('[data-c="tela"]').hidden = !podeCompartilharTela();
}
function pintarLocal(local) {
  const v = $("#videoLocal");
  if (!v) return;
  const faixa = local.tela || local.cam;   // mostra o que estou enviando
  v.hidden = !faixa; $("#semVideoLocal").hidden = Boolean(faixa);
  v.srcObject = faixa ? new MediaStream([faixa]) : null;
  v.classList.toggle("espelho", Boolean(!local.tela && local.cam));
}
function pintarRemoto() {
  if (!midiaRemota || !document.getElementById("painelChamada")) return;
  const a = $("#audioRemoto");
  if (!a.srcObject) { a.srcObject = new MediaStream([midiaRemota.audio]); a.play().catch(() => {}); }
  const vr = $("#videoRemoto");
  if (!vr.srcObject) vr.srcObject = new MediaStream([midiaRemota.cam]);
  vr.hidden = !remoto.cam; $("#semVideoRemoto").hidden = remoto.cam;
  $("#tileRemoto").classList.toggle("mudo", !remoto.mic);
  const vt = $("#videoTela");
  if (!vt.srcObject) vt.srcObject = new MediaStream([midiaRemota.tela]);
  $("#tileTela").hidden = !remoto.tela;
  $("#tileTela .rotuloTile").textContent = "Tela de " + nomeDe(info.outro);
  document.getElementById("painelChamada").classList.toggle("comTela", remoto.tela);
  for (const v of [vr, vt]) v.play?.().catch(() => {});
}

async function aoClicarPainel(e) {
  const b = e.target.closest("[data-c]");
  if (!b) return;
  const c = b.dataset.c;
  if (c === "mini") return document.getElementById("painelChamada").classList.toggle("mini");
  if (c === "cheia") {
    const alvo = document.getElementById(b.dataset.alvo);
    if (document.fullscreenElement) return document.exitFullscreen();
    return (alvo.requestFullscreen || alvo.webkitRequestFullscreen)?.call(alvo);
  }
  if (c === "desligar") {
    if (sessao) await sessao.desligar();
    else { if (info?.id) atualizarChamada(info.id, "cancelada").catch(() => {}); limparTudo(); }
    return;
  }
  if (!sessao) return;
  try {
    if (c === "mic") sessao.alternarMicrofone();
    if (c === "cam") await sessao.alternarCamera();
    if (c === "tela") await sessao.alternarTela();
  } catch (erro) { toast(erro.message, "erro", 6000); }
  pintarControles();
}

function limparTudo() {
  pararSom(); pararSom = () => {};
  clearInterval(timerRelogio); clearTimeout(timerNinguem);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  document.getElementById("painelChamada")?.remove();
  sessao = null; info = null; midiaRemota = null;
}

// ---------- mudanças vindas do banco (tempo real) ----------
function aoMudar(evento, nova) {
  if (!nova?.id) return;
  const eu = app.usuario.id;
  if (evento === "INSERT" && nova.para === eu && nova.status === "chamando") {
    if (sessao || recebendo) { atualizarChamada(nova.id, "recusada").catch(() => {}); return; } // já estou em outra chamada
    if (Date.now() - new Date(nova.criado_em) > 45000) return;
    mostrarRecebendo(nova);
    return;
  }
  if (evento !== "UPDATE") return;
  if (recebendo?.chamada.id === nova.id && nova.status !== "chamando") fecharRecebendo();
  if (info?.id !== nova.id) return;
  if (nova.status === "aceita" && info.souQuemLigou) { info.status = "conectando"; pararSom(); clearTimeout(timerNinguem); pintarStatus(); }
  const fim = { recusada: nomeDe(info.outro) + " recusou a chamada.", cancelada: "A chamada foi cancelada.", perdida: "Chamada não atendida.", encerrada: "Chamada encerrada." };
  if (fim[nova.status]) { if (sessao) sessao.encerrarLocal(fim[nova.status]); else { toast(fim[nova.status], "info"); limparTudo(); } }
}

export function iniciar(contexto) {
  app = contexto;
  camada = $("#camadaChamada");
  app.ligarNaConversa = ligarNaConversa;
  app.ligarPara = ligarPara;
  if (app.migracaoPendente) {
    app.ligarNaConversa = app.ligarPara = () => toast("Rode a migração 003 no Supabase para ativar as chamadas.", "erro");
    return;
  }
  aoMudarChamadas(aoMudar);
  // fechou a aba no meio da chamada: avisa o outro lado
  addEventListener("pagehide", () => { if (sessao) sessao.desligar(); else if (info?.id) atualizarChamada(info.id, "cancelada").catch(() => {}); });
}

export async function encerrarTudo() {
  fecharRecebendo();
  if (sessao) await sessao.desligar().catch(() => {});
  limparTudo();
}
