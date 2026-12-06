// =====================================================================
//  CHAMADAS (interface) — chamada em grupo (até 4 pessoas): tocar,
//  atender, recusar, chamar mais gente, microfone, câmera, tela
//  compartilhada COM ÁUDIO, volumes separados (vozes × transmissão),
//  tela cheia e minimizar. A parte de rede está em services/chamadas.js.
// =====================================================================
import { $, icone, escapar, toast } from "../../ui/ui.js";
import { avatarHtml, nomeDe } from "../../ui/avatar.js";
import { tocar, tocarChamando } from "../../ui/sons.js";
import { abrirConversa } from "../../services/conversas.js";
import {
  iniciarChamada, entrarNaChamada, recusarChamada, sairDaChamada, convidarParaChamada, participantesDaChamada,
  buscarChamada, aoMudarChamadas, SessaoChamada, podeCompartilharTela, QUALIDADES, MAX_PESSOAS, meuConvitePendente,
} from "../../services/chamadas.js";

let app, camada;
let sessao = null;        // chamada em andamento
let info = null;          // { id, tipo, souQuemLigou, status, inicio, jaTeveAlguem }
let recebendo = null;     // convite tocando para mim { chamada, pararSom }
let pararSom = () => {}, timerRelogio = null, timerSozinho = null, timerParticipantes = null;
let pessoas = new Map();  // perfilId → { perfil, status (banco), midia, estado, conexao }
let presentes = [];       // quem está conectado no canal agora
const FIM = ["recusada", "cancelada", "perdida", "encerrada"];
const jaTocou = new Set();   // convites que já tocaram aqui (não tocam de novo)
let verificando = false;

const pref = {
  get audioTela() { return localStorage.getItem("cdi.telaAudio") !== "0"; },
  set audioTela(v) { localStorage.setItem("cdi.telaAudio", v ? "1" : "0"); },
  get qualidade() { return localStorage.getItem("cdi.telaQualidade") || "auto"; },
  set qualidade(v) { localStorage.setItem("cdi.telaQualidade", v); },
  get volVozes() { return Number(localStorage.getItem("cdi.volVozes") ?? 100); },
  set volVozes(v) { localStorage.setItem("cdi.volVozes", v); },
  get volTela() { return Number(localStorage.getItem("cdi.volTela") ?? 100); },
  set volTela(v) { localStorage.setItem("cdi.volTela", v); },
};

// atalhos (Alt + letra: não brigam com os atalhos do Chrome/Edge no Windows)
const ATALHOS = [
  ["M", "Ligar/desligar o microfone"],
  ["V", "Ligar/desligar a câmera"],
  ["S", "Compartilhar a tela / parar"],
  ["O", "Pausar/voltar o som da transmissão (ou adicionar o som do PC)"],
  ["N", "Minimizar/expandir a chamada"],
  ["X", "Sair da chamada"],
  ["A", "Atender (quando estiver tocando)"],
  ["R", "Recusar (quando estiver tocando)"],
];

const perfilDe = (id) => pessoas.get(id)?.perfil || app.contatos.find((c) => c.perfil_id === id) || app.conversas.find((c) => c.perfil_id === id) || { nick: "alguém" };
const pessoa = (id) => { if (!pessoas.has(id)) pessoas.set(id, { perfil: perfilDe(id), status: "na_chamada", midia: null, estado: { mic: true, cam: false, tela: false, telaAudio: false }, conexao: "new" }); return pessoas.get(id); };
const ativos = () => [...pessoas.entries()].filter(([id, p]) => id !== app.usuario.id && ["na_chamada", "chamando"].includes(p.status));

// ---------- ligar ----------
async function ligarNaConversa(conversaId, tipo) {
  if (sessao || recebendo) return toast("Você já está em uma chamada.", "erro");
  const conv = app.conversas.find((c) => c.conversa_id === conversaId);
  if (!conv) return toast("Conversa não encontrada.", "erro");
  if (app.statusDe(conv.perfil_id) === "offline") toast(nomeDe(conv) + " parece offline. Vamos tentar mesmo assim.", "info");
  info = { id: null, tipo, souQuemLigou: true, status: "preparando" };
  pessoas = new Map([[conv.perfil_id, { perfil: conv, status: "chamando", midia: null, estado: { mic: true, cam: false, tela: false }, conexao: "new" }]]);
  desenharPainel();
  try {
    info.id = await iniciarChamada(conversaId, tipo);
    sessao = criarSessao(info.id, tipo);
    await sessao.preparar();
    info.status = "chamando";
    pararSom = tocarChamando(false);
    carregarParticipantes();
    pintarTudo();
  } catch (e) {
    if (info?.id) sairDaChamada(info.id).catch(() => {});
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

// ---------- convite tocando ----------
async function mostrarRecebendo(chamada, convidadoPor) {
  if (jaTocou.has(chamada.id) || recebendo || sessao) return;
  jaTocou.add(chamada.id);
  let lista = [];
  try { lista = await participantesDaChamada(chamada.id); } catch {}
  if (recebendo || sessao) return;
  const quem = lista.find((p) => p.perfil_id === convidadoPor) || { ...perfilDe(convidadoPor) };
  const outros = lista.filter((p) => p.status === "na_chamada" && p.perfil_id !== convidadoPor && p.perfil_id !== app.usuario.id);
  recebendo = { chamada, pararSom: app.ocupado() ? () => {} : tocarChamando(true) };
  const div = document.createElement("div");
  div.className = "chamadaEntrando";
  div.id = "chamadaEntrando";
  div.setAttribute("role", "alertdialog");
  div.setAttribute("aria-label", "Chamada recebida");
  div.innerHTML = `<div class="cartaoEntrando">
      <div class="anelChamada">${avatarHtml(quem, { tam: 88 })}</div>
      <h2>${escapar(nomeDe(quem))}</h2>
      <p>${chamada.tipo === "video" ? "Chamada de vídeo" : "Chamada de voz"}${outros.length ? " em grupo, com " + escapar(outros.map(nomeDe).join(", ")) : " recebida"}…</p>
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
    if (r === "recusar") return recusarChamada(ch.id).catch(() => {});
    await atender(ch, r === "video" ? "video" : "voz");
  });
  setTimeout(() => { if (recebendo?.chamada.id === chamada.id) fecharRecebendo(); }, 45000);
}
function fecharRecebendo() {
  recebendo?.pararSom();
  recebendo = null;
  document.getElementById("chamadaEntrando")?.remove();
}
async function atender(chamada, tipo) {
  info = { id: chamada.id, tipo, souQuemLigou: false, status: "conectando" };
  pessoas = new Map();
  desenharPainel();
  try {
    await entrarNaChamada(chamada.id);
    sessao = criarSessao(chamada.id, tipo);
    await sessao.preparar();
    carregarParticipantes();
  } catch (e) {
    sairDaChamada(chamada.id).catch(() => {});
    sessao?.encerrarLocal(null); limparTudo();
    toast(e.message, "erro", 6000);
  }
}

// ---------- quem está na chamada (banco) ----------
function carregarParticipantes() {
  clearTimeout(timerParticipantes);
  timerParticipantes = setTimeout(async () => {
    if (!info?.id) return;
    try {
      const lista = await participantesDaChamada(info.id);
      for (const p of lista) {
        if (p.perfil_id === app.usuario.id) continue;
        const x = pessoa(p.perfil_id);
        x.perfil = p;
        // quem está conectado na malha conta como "na chamada" mesmo antes do banco atualizar
        x.status = presentes.includes(p.perfil_id) ? "na_chamada" : p.status;
      }
      pintarTudo();
    } catch {}
  }, 150);
}

// ---------- sessão (eventos da rede) ----------
function criarSessao(id, tipo) {
  return new SessaoChamada({
    id, tipo, meuId: app.usuario.id,
    eventos: {
      midiaLocal: () => { pintarPessoas(); pintarTelas(); pintarControles(); },
      entrou: (pid) => { const p = pessoa(pid); p.status = "na_chamada"; p.midia = null; p.conexao = "connecting"; pintarTudo(); },
      saiu: (pid) => {
        const p = pessoas.get(pid);
        if (p && p.status === "na_chamada") { p.status = "saiu"; toast(nomeDe(p.perfil) + " saiu da chamada.", "info"); tocar("saiu"); }
        removerAudios(pid); pintarTudo(); carregarParticipantes(); vigiarSozinho();
      },
      midiaRemota: (pid, midia) => { pessoa(pid).midia = midia; ligarAudios(pid); pintarTudo(); },
      estadoRemoto: (pid, estado) => { pessoa(pid).estado = estado; pintarTudo(); },
      presentes: (lista) => { presentes = lista; vigiarSozinho(); carregarParticipantes(); },
      conexao: (pid, estado) => {
        const p = pessoa(pid); p.conexao = estado;
        if (estado === "connected" && info) {
          if (info.status !== "conectada") { info.status = "conectada"; info.inicio ||= Date.now(); pararSom(); iniciarRelogio(); }
          if (!p.avisado) { p.avisado = true; tocar("entrou"); }
        }
        pintarTudo();
      },
      transmissao: (m) => {
        const el = document.getElementById("infoTransmissao");
        if (!el) return;
        el.hidden = !m;
        if (m) el.textContent = `Transmitindo ${m.largura}×${m.altura} · ${m.fps} FPS${sessao?.local.telaAudio ? (sessao.estado.telaAudio ? " · com áudio" : " · áudio pausado") : " · sem áudio"}`;
      },
      erro: (msg) => toast(msg, "erro", 7000),
      fim: (motivo) => { if (motivo) toast(motivo, "info", 5000); tocar("saiu"); limparTudo(); },
    },
  });
}

/** Ficou sozinho (ninguém atendeu ou todo mundo saiu) por 45 s: sai.
 *  "Sozinho" = ninguém no canal do Supabase E ninguém com a conexão direta de pé.
 *  (O canal pode cair sozinho — ex.: o login venceu com a aba em segundo plano —
 *  e a conversa continua normal pela conexão direta: isso não é ficar sozinho.) */
const temAlguem = () => presentes.some((id) => id !== app.usuario.id) || (sessao?.conectados().length > 0);
function vigiarSozinho() {
  if (!sessao) return;
  if (temAlguem()) {
    if (presentes.some((id) => id !== app.usuario.id)) { info.jaTeveAlguem = true; pararSom(); }
    clearTimeout(timerSozinho); timerSozinho = null; return;
  }
  if (timerSozinho) return;
  timerSozinho = setTimeout(() => {
    timerSozinho = null;
    if (!sessao) return;
    if (temAlguem()) return vigiarSozinho();
    const motivo = info?.jaTeveAlguem ? "Todo mundo saiu da chamada." : "Ninguém atendeu.";
    sessao.desligar().then(() => toast(motivo, "info", 5000));
  }, 45000);
}

// ---------- áudio: vozes e transmissões em elementos separados ----------
function ligarAudios(pid) {
  const caixa = document.getElementById("audiosChamada");
  const midia = pessoas.get(pid)?.midia;
  if (!caixa || !midia) return;
  removerAudios(pid);
  for (const [tipo, faixa, vol] of [["voz", midia.audio, pref.volVozes], ["som", midia.telaAudio, pref.volTela]]) {
    const a = document.createElement("audio");
    a.autoplay = true; a.dataset[tipo] = pid; a.volume = vol / 100;
    a.srcObject = new MediaStream([faixa]);
    caixa.appendChild(a);
    a.play().catch(() => {});
  }
}
function removerAudios(pid) {
  document.querySelectorAll(`#audiosChamada [data-voz="${pid}"], #audiosChamada [data-som="${pid}"]`).forEach((a) => { a.srcObject = null; a.remove(); });
}
function aplicarVolumes() {
  document.querySelectorAll("#audiosChamada [data-voz]").forEach((a) => { a.volume = pref.volVozes / 100; });
  document.querySelectorAll("#audiosChamada [data-som]").forEach((a) => { a.volume = pref.volTela / 100; });
}

// ---------- painel ----------
function desenharPainel() {
  if (document.getElementById("painelChamada")) return pintarTudo();
  const p = document.createElement("div");
  p.id = "painelChamada"; p.className = "painelChamada";
  p.innerHTML = `
    <div class="topoChamada">
      <span class="quemChamada"><span class="pilhaAvatares" id="pilhaChamada"></span><span><b id="tituloChamada"></b><small id="statusChamada"></small></span></span>
      <span class="infoTransmissao" id="infoTransmissao" hidden></span>
      <span class="espaco"></span>
      <button class="icBtn" data-c="mini" title="Minimizar (Alt+N)" aria-label="Minimizar chamada">${icone("telaCheia", 18)}</button>
    </div>
    <div class="palcoVideos" id="palcoChamada">
      <div class="areaTelas" id="areaTelas"></div>
      <div class="gradePessoas" id="gradePessoas"></div>
    </div>
    <div id="audiosChamada" hidden></div>
    <div class="avisoSomTela" id="avisoSomTela" hidden>
      ${icone("mudo", 18)}<span><b>Sua tela está indo sem som.</b><small>O Chrome não pega o som de uma janela sozinha. Escolha <b>Tela inteira</b> e ligue <b>Compartilhar áudio do sistema</b>: só o som é usado, a imagem continua a do jogo.</small></span>
      <button class="btn pequeno" data-c="somPc">Adicionar o som do PC</button>
    </div>
    <div class="controlesChamada">
      <button class="controle" data-c="mic" aria-label="Microfone"></button>
      <button class="controle" data-c="cam" aria-label="Câmera"></button>
      <span class="grupoControle">
        <button class="controle" data-c="tela" aria-label="Compartilhar tela"></button>
        <button class="controle" data-c="somTela" aria-label="Áudio da transmissão" hidden></button>
      </span>
      <button class="controle" data-c="adicionar" title="Chamar mais alguém" aria-label="Chamar mais alguém">${icone("addPessoa", 22)}</button>
      <button class="controle" data-c="volumes" title="Volumes" aria-label="Volumes">${icone("ajustes", 22)}</button>
      <button class="controle desligarCh" data-c="desligar" title="Sair da chamada (Alt+X)" aria-label="Sair da chamada">${icone("desligar", 22)}</button>
    </div>
    <div class="popChamada" id="popTela" hidden>
      <b>Compartilhar tela</b>
      <label class="linhaOpcao"><input type="checkbox" id="optAudioTela"> <span>Compartilhar áudio<small>Som do jogo, vídeo ou aba vai junto, separado do seu microfone.</small></span></label>
      <span class="rotuloPop">Qualidade</span>
      <div class="segmentos" role="radiogroup" aria-label="Qualidade">
        ${Object.entries(QUALIDADES).map(([k, q]) => `<label><input type="radio" name="qualidadeTela" value="${k}"><span>${k === "auto" ? "Automática" : q.nome}</span></label>`).join("")}
      </div>
      <small class="dicaPop">Automática começa em 1080p 60 e baixa sozinha se a internet não aguentar. Para som de jogo no Windows, escolha <b>Tela inteira</b> ou a <b>janela</b> do jogo; para vídeo, uma <b>aba</b>.</small>
      <button class="btn primario" data-c="comecarTela">Escolher o que compartilhar</button>
    </div>
    <div class="popChamada" id="popVolumes" hidden>
      <b>Volumes</b>
      <label class="linhaVolume">${icone("mic", 16)}<span>Vozes</span><input type="range" min="0" max="100" id="volVozes" aria-label="Volume das vozes"><output id="volVozesTxt"></output></label>
      <label class="linhaVolume">${icone("tela", 16)}<span>Transmissão</span><input type="range" min="0" max="100" id="volTela" aria-label="Volume da transmissão"><output id="volTelaTxt"></output></label>
      <small class="dicaPop">Cada um é independente: dá para abaixar o jogo sem perder as vozes.</small>
      <span class="rotuloPop">Atalhos do teclado</span>
      <div class="listaAtalhos">${ATALHOS.map(([tecla, texto]) => `<span><kbd>Alt</kbd>+<kbd>${tecla}</kbd></span><small>${texto}</small>`).join("")}</div>
    </div>
    <div class="popChamada" id="popAdicionar" hidden>
      <b>Chamar para a chamada</b>
      <div id="listaAdicionar" class="listaAdicionar"></div>
    </div>`;
  camada.appendChild(p);
  p.addEventListener("click", aoClicarPainel);
  p.querySelector("#optAudioTela").checked = pref.audioTela;
  p.querySelector("#optAudioTela").addEventListener("change", (e) => { pref.audioTela = e.target.checked; });
  const q = p.querySelector(`input[name="qualidadeTela"][value="${pref.qualidade}"]`) || p.querySelector('input[name="qualidadeTela"]');
  q.checked = true;
  p.querySelectorAll('input[name="qualidadeTela"]').forEach((r) => r.addEventListener("change", () => { pref.qualidade = r.value; }));
  for (const [id, chave] of [["volVozes", "volVozes"], ["volTela", "volTela"]]) {
    const r = p.querySelector("#" + id), txt = p.querySelector("#" + id + "Txt");
    r.value = pref[chave]; txt.textContent = r.value + "%";
    r.addEventListener("input", () => { pref[chave] = r.value; txt.textContent = r.value + "%"; aplicarVolumes(); });
  }
  pintarTudo();
}

function pintarTudo() { pintarTopo(); pintarPessoas(); pintarTelas(); pintarControles(); pintarStatus(); }

function pintarTopo() {
  if (!document.getElementById("painelChamada")) return;
  const lista = ativos().map(([, p]) => p.perfil);
  $("#pilhaChamada").innerHTML = lista.slice(0, 3).map((p) => avatarHtml(p, { tam: 28 })).join("");
  $("#tituloChamada").textContent = lista.length ? lista.map(nomeDe).join(", ") : "Chamada";
}

function pintarStatus() {
  const s = document.getElementById("statusChamada");
  if (!s || !info) return;
  const textos = { preparando: "Preparando…", chamando: "Chamando…", conectando: "Conectando…" };
  const n = presentes.length || 1;
  if (textos[info.status]) s.textContent = textos[info.status];
  else if (info.inicio) { const t = Math.floor((Date.now() - info.inicio) / 1000); s.textContent = String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0") + ` · ${n} ${n === 1 ? "pessoa" : "pessoas"}`; }
  document.getElementById("painelChamada")?.classList.toggle("tocando", info.status === "chamando");
}
function iniciarRelogio() { clearInterval(timerRelogio); timerRelogio = setInterval(pintarStatus, 1000); }

function tileHtml(id, perfil) {
  return `<div class="tile tilePessoa" data-pessoa="${id}">
    <video autoplay playsinline muted hidden></video>
    <div class="semVideo">${avatarHtml(perfil, { tam: 84 })}</div>
    <span class="rotuloTile"><span class="nomeTile"></span><span class="micTile" hidden>${icone("micOff", 14)}</span></span>
    <span class="estadoTile"></span>
  </div>`;
}

/** Um quadro por pessoa: câmera (ou foto), nome, microfone, conexão. */
function pintarPessoas() {
  const grade = document.getElementById("gradePessoas");
  if (!grade || !info) return;
  const eu = app.usuario.id;
  const lista = [[eu, { perfil: app.perfil, status: "na_chamada" }], ...ativos()];
  const ids = new Set(lista.map(([id]) => id));
  grade.querySelectorAll("[data-pessoa]").forEach((t) => { if (!ids.has(t.dataset.pessoa)) t.remove(); });
  for (const [id, p] of lista) {
    let t = grade.querySelector(`[data-pessoa="${id}"]`);
    if (!t) { grade.insertAdjacentHTML("beforeend", tileHtml(id, p.perfil)); t = grade.lastElementChild; }
    const v = t.querySelector("video");
    let faixa = null, mic = true, estadoTxt = "";
    if (id === eu) {
      faixa = sessao?.local.cam || null;
      mic = sessao ? sessao.estado.mic : true;
      v.classList.add("espelho");
      t.querySelector(".nomeTile").textContent = "Você";
    } else {
      faixa = p.estado?.cam ? p.midia?.cam : null;
      mic = p.estado?.mic !== false;
      t.querySelector(".nomeTile").textContent = nomeDe(p.perfil);
      if (p.status === "chamando") estadoTxt = "Chamando…";
      else if (!p.midia || ["new", "connecting"].includes(p.conexao)) estadoTxt = "Conectando…";
      else if (p.conexao === "disconnected") estadoTxt = "Reconectando…";
      else if (p.conexao === "failed") estadoTxt = "Sem conexão";
    }
    if (faixa) { if (v.srcObject?.getTracks()[0] !== faixa) { v.srcObject = new MediaStream([faixa]); v.play().catch(() => {}); } }
    else if (v.srcObject) v.srcObject = null;
    v.hidden = !faixa;
    t.querySelector(".semVideo").hidden = Boolean(faixa);
    t.querySelector(".micTile").hidden = mic;
    t.querySelector(".estadoTile").textContent = estadoTxt;
    t.classList.toggle("tocandoTile", p.status === "chamando");
  }
  grade.dataset.qtd = String(lista.length);
}

/** Telas compartilhadas (minha e dos outros) ficam em destaque. */
function pintarTelas() {
  const area = document.getElementById("areaTelas");
  if (!area || !info) return;
  const telas = [];
  if (sessao?.local.telaVideo) telas.push({ id: "eu", faixa: sessao.local.telaVideo, rotulo: "Sua tela (é isso que os outros veem)" });
  for (const [id, p] of ativos()) if (p.estado?.tela && p.midia?.telaVideo) telas.push({ id, faixa: p.midia.telaVideo, rotulo: "Tela de " + nomeDe(p.perfil) + (p.estado.telaAudio ? " · com áudio" : "") });
  const ids = new Set(telas.map((x) => x.id));
  area.querySelectorAll("[data-tela]").forEach((t) => { if (!ids.has(t.dataset.tela)) t.remove(); });
  for (const x of telas) {
    let t = area.querySelector(`[data-tela="${x.id}"]`);
    if (!t) {
      area.insertAdjacentHTML("beforeend", `<div class="tile tileTela" data-tela="${x.id}" id="tela-${x.id}"><video autoplay playsinline muted></video><span class="rotuloTile"></span><button class="icBtn tileCheia" data-c="cheia" data-alvo="tela-${x.id}" title="Tela cheia" aria-label="Tela cheia">${icone("telaCheia", 18)}</button></div>`);
      t = area.lastElementChild;
    }
    const v = t.querySelector("video");
    if (v.srcObject?.getTracks()[0] !== x.faixa) { v.srcObject = new MediaStream([x.faixa]); v.play().catch(() => {}); }
    t.querySelector(".rotuloTile").textContent = x.rotulo;
  }
  area.dataset.qtd = String(telas.length);
  document.getElementById("painelChamada")?.classList.toggle("comTela", telas.length > 0);
}

function pintarControles() {
  const p = document.getElementById("painelChamada");
  if (!p || !info) return;
  const e = sessao?.estado || { mic: true, cam: info.tipo === "video", tela: false, telaAudio: false };
  const def = (c, ativo, icOn, icOff, tOn, tOff, realce) => {
    const b = p.querySelector(`[data-c="${c}"]`);
    b.innerHTML = icone(ativo ? icOn : icOff, 22); b.title = ativo ? tOn : tOff;
    b.classList.toggle("desligado", !ativo && !realce); b.classList.toggle("ligado", ativo && Boolean(realce));
    b.setAttribute("aria-pressed", String(ativo));
  };
  def("mic", e.mic, "mic", "micOff", "Silenciar microfone (Alt+M)", "Ativar microfone (Alt+M)");
  def("cam", e.cam, "video", "videoOff", "Desligar câmera (Alt+V)", "Ligar câmera (Alt+V)");
  def("tela", e.tela, "telaParar", "tela", "Parar de compartilhar (Alt+S)", "Compartilhar tela, janela ou aba (Alt+S)", true);
  def("somTela", e.telaAudio, "volume", "mudo", "Pausar o áudio da transmissão (Alt+O)", "Voltar o áudio da transmissão (Alt+O)");
  p.querySelector('[data-c="tela"]').hidden = !podeCompartilharTela();
  p.querySelector('[data-c="somTela"]').hidden = !sessao?.local.telaAudio;
  p.querySelector('[data-c="adicionar"]').disabled = !sessao;
  p.querySelector("#avisoSomTela").hidden = !(sessao?.local.telaVideo && !sessao.local.telaAudio && pref.audioTela && !/Mac/i.test(navigator.platform));
}

async function adicionarSomDoPc() {
  const r = await sessao.adicionarSomDoPc();
  if (r.aviso) toast(r.aviso, "erro", 9000);
  else if (r.ok) toast("Som do PC adicionado à transmissão.", "ok");
  pintarControles();
}

function abrirPop(id) {
  document.querySelectorAll("#painelChamada .popChamada").forEach((x) => { x.hidden = x.id !== id || !x.hidden; });
  if (id === "popAdicionar" && !document.getElementById(id).hidden) pintarAdicionar();
}
function fecharPops() { document.querySelectorAll("#painelChamada .popChamada").forEach((x) => { x.hidden = true; }); }

function pintarAdicionar() {
  const caixa = document.getElementById("listaAdicionar");
  const naChamada = new Set(ativos().map(([id]) => id));
  const cheia = naChamada.size + 1 >= MAX_PESSOAS;
  const amigos = app.contatos.filter((c) => c.situacao === "amigo" && !naChamada.has(c.perfil_id))
    .sort((a, b) => (app.statusDe(a.perfil_id) === "offline") - (app.statusDe(b.perfil_id) === "offline"));
  if (cheia) { caixa.innerHTML = `<p class="vazioPop">A chamada já tem ${MAX_PESSOAS} pessoas (o máximo).</p>`; return; }
  if (!amigos.length) { caixa.innerHTML = `<p class="vazioPop">Todos os seus amigos já estão aqui.</p>`; return; }
  caixa.innerHTML = amigos.map((c) => `<div class="linhaAdicionar">
      ${avatarHtml(c, { tam: 32, status: app.statusDe(c.perfil_id) })}
      <span><b>${escapar(nomeDe(c))}</b><small>@${escapar(c.nick)}</small></span>
      <button class="btn pequeno" data-c="convidar" data-id="${c.perfil_id}">Chamar</button>
    </div>`).join("");
}

async function aoClicarPainel(e) {
  const b = e.target.closest("[data-c]");
  if (!b) { if (!e.target.closest(".popChamada")) fecharPops(); return; }
  const c = b.dataset.c;
  if (c === "mini") return document.getElementById("painelChamada").classList.toggle("mini");
  if (c === "cheia") {
    const alvo = document.getElementById(b.dataset.alvo);
    if (document.fullscreenElement) return document.exitFullscreen();
    return (alvo.requestFullscreen || alvo.webkitRequestFullscreen)?.call(alvo);
  }
  if (c === "desligar") {
    if (sessao) await sessao.desligar();
    else { if (info?.id) sairDaChamada(info.id).catch(() => {}); limparTudo(); }
    return;
  }
  if (c === "volumes") return abrirPop("popVolumes");
  if (c === "adicionar") return abrirPop("popAdicionar");
  if (!sessao) return;
  try {
    if (c === "mic") sessao.alternarMicrofone();
    if (c === "cam") await sessao.alternarCamera();
    if (c === "somTela") sessao.alternarAudioTela();
    if (c === "somPc") await adicionarSomDoPc();
    if (c === "tela") {
      if (sessao.local.telaVideo) await sessao.pararTela();
      else abrirPop("popTela");
    }
    if (c === "comecarTela") {
      fecharPops();
      const r = await sessao.compartilharTela({ audio: pref.audioTela, qualidade: pref.qualidade });
      if (r.ok && r.aviso && !(r.superficie === "window" && !r.comAudio)) toast(r.aviso, "erro", 12000);
      else if (r.ok) toast(r.comAudio ? "Transmitindo a tela com áudio." : "Transmitindo a tela (sem áudio).", r.comAudio ? "ok" : "info");
    }
    if (c === "convidar") {
      b.disabled = true;
      await convidarParaChamada(info.id, b.dataset.id);
      const p = pessoa(b.dataset.id); p.status = "chamando"; p.perfil = perfilDe(b.dataset.id);
      toast("Chamando " + nomeDe(p.perfil) + "…", "ok");
      fecharPops(); pintarTudo(); carregarParticipantes();
    }
  } catch (erro) { toast(erro.message, "erro", 7000); if (c === "convidar") b.disabled = false; }
  pintarControles();
}

// ---------- conferência direta: alguém está me ligando? ----------
// O tempo real avisa na hora; isto é a garantia caso ele falhe ou caia
// (a chamada tocaria só para quem ligou e viraria "perdida").
async function verificarConvites() {
  if (verificando || sessao || recebendo || !app.usuario) return;
  verificando = true;
  try {
    const c = await meuConvitePendente(app.usuario.id);
    if (!c || jaTocou.has(c.chamada_id) || info?.id === c.chamada_id) return;
    // convite esquecido (ex.: quem ligou fechou o navegador no meio). Margem
    // larga porque o relógio do PC pode estar diferente do servidor.
    if (Date.now() - new Date(c.criado_em) > 10 * 60000) return;
    const chamada = await buscarChamada(c.chamada_id);
    if (chamada && !FIM.includes(chamada.status)) await mostrarRecebendo(chamada, c.convidado_por);
  } catch {} finally { verificando = false; }
}

// ---------- atalhos do teclado ----------
async function aoApertarTecla(e) {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
  const tecla = e.code.replace("Key", "");
  if (recebendo && (tecla === "A" || tecla === "R")) {
    e.preventDefault();
    const ch = recebendo.chamada;
    fecharRecebendo();
    if (tecla === "R") return recusarChamada(ch.id).catch(() => {});
    return atender(ch, ch.tipo === "video" ? "video" : "voz");
  }
  if (!info || !"MVSONX".includes(tecla) || tecla.length !== 1) return;
  e.preventDefault();
  if (tecla === "N") return document.getElementById("painelChamada")?.classList.toggle("mini");
  if (tecla === "X") {
    if (sessao) await sessao.desligar();
    else { if (info?.id) sairDaChamada(info.id).catch(() => {}); limparTudo(); }
    return;
  }
  if (!sessao) return;
  try {
    if (tecla === "M") { sessao.alternarMicrofone(); toast(sessao.estado.mic ? "Microfone ligado." : "Microfone desligado.", "info", 1500); }
    if (tecla === "V") await sessao.alternarCamera();
    if (tecla === "O" && sessao.local.telaAudio) { sessao.alternarAudioTela(); toast(sessao.estado.telaAudio ? "Som da transmissão ligado." : "Som da transmissão pausado.", "info", 1500); }
    else if (tecla === "O" && sessao.local.telaVideo) await adicionarSomDoPc();
    if (tecla === "S") {
      if (sessao.local.telaVideo) await sessao.pararTela();
      else if (podeCompartilharTela()) {
        fecharPops();
        const r = await sessao.compartilharTela({ audio: pref.audioTela, qualidade: pref.qualidade });
        if (r.ok && r.aviso && !(r.superficie === "window" && !r.comAudio)) toast(r.aviso, "erro", 12000);
        else if (r.ok) toast(sessao.local.telaAudio ? "Transmitindo a tela com áudio." : "Transmitindo a tela (sem áudio).", "ok");
      }
    }
  } catch (erro) { toast(erro.message, "erro", 7000); }
  pintarControles();
}

function limparTudo() {
  pararSom(); pararSom = () => {};
  clearInterval(timerRelogio); clearTimeout(timerSozinho); clearTimeout(timerParticipantes); timerSozinho = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  document.querySelectorAll("#audiosChamada audio").forEach((a) => { a.srcObject = null; });
  document.getElementById("painelChamada")?.remove();
  sessao = null; info = null; pessoas = new Map(); presentes = [];
}

// ---------- mudanças vindas do banco (tempo real) ----------
async function aoMudarParticipante(evento, nova, velha) {
  if (!nova?.chamada_id) return;
  const eu = app.usuario.id;
  if (nova.perfil_id === eu) {
    if (nova.status === "chamando" && (evento === "INSERT" || velha?.status !== "chamando") && info?.id !== nova.chamada_id) {
      if (sessao || recebendo) { recusarChamada(nova.chamada_id).catch(() => {}); return; }   // já estou em outra chamada
      const chamada = await buscarChamada(nova.chamada_id).catch(() => null);
      if (chamada && !FIM.includes(chamada.status)) mostrarRecebendo(chamada, nova.convidado_por);
    } else if (nova.status !== "chamando" && recebendo?.chamada.id === nova.chamada_id) fecharRecebendo();
    return;
  }
  if (info?.id !== nova.chamada_id) return;
  const p = pessoas.get(nova.perfil_id);
  if (nova.status === "recusou" && p?.status === "chamando") toast(nomeDe(p.perfil) + " recusou a chamada.", "info");
  if (nova.status === "perdida" && p?.status === "chamando") toast(nomeDe(p.perfil) + " não atendeu.", "info");
  carregarParticipantes();
}

function aoMudarChamada(evento, nova) {
  if (!nova?.id || evento !== "UPDATE") return;
  if (recebendo?.chamada.id === nova.id && FIM.includes(nova.status)) fecharRecebendo();
  if (info?.id !== nova.id) return;
  if (nova.status === "aceita" && info.status === "chamando") { info.status = "conectando"; pararSom(); pintarStatus(); }
  const fim = { recusada: "A chamada foi recusada.", cancelada: "A chamada foi cancelada.", perdida: "Chamada não atendida.", encerrada: "Chamada encerrada." };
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
  aoMudarChamadas({ chamada: aoMudarChamada, participante: aoMudarParticipante });
  verificarConvites();
  setInterval(verificarConvites, 3000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) verificarConvites(); });
  app.ouvir("notificacao", (n) => { if (n?.tipo === "chamada") verificarConvites(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") fecharPops(); });
  addEventListener("keydown", aoApertarTecla);
  // fechou a aba no meio da chamada: sai (os outros continuam)
  addEventListener("pagehide", () => { if (sessao) sessao.desligar(); else if (info?.id) sairDaChamada(info.id).catch(() => {}); });
}

/** Tem uma chamada em andamento (ou tocando) neste aparelho? */
export function emChamada() { return !!(sessao || recebendo); }

export async function encerrarTudo() {
  fecharRecebendo();
  if (sessao) await sessao.desligar().catch(() => {});
  limparTudo();
}
