// =====================================================================
//  CHAMADAS — voz, vídeo e tela compartilhada (com áudio) em grupo.
//
//  • Até 4 pessoas. Cada par de pessoas tem a sua própria conexão
//    WebRTC direta ("malha"): o áudio e o vídeo vão de navegador para
//    navegador, criptografados pelo próprio WebRTC. Nada passa pelo
//    Supabase além do registro da chamada e da SINALIZAÇÃO.
//  • Sinalização: canal privado chamada:<id> do Supabase Realtime. A
//    "presença" do canal diz quem está na chamada; cada mensagem leva
//    de/para. Só quem foi chamado ou está na chamada entra no canal
//    (regra no banco, migração 004).
//  • Cada conexão tem 4 faixas fixas, na ordem: microfone, câmera,
//    vídeo da tela e ÁUDIO DA TELA. Ligar/desligar qualquer uma só troca
//    a faixa (replaceTrack), sem renegociar. Microfone e áudio da tela
//    são faixas separadas: dá para silenciar um sem mexer no outro, e
//    quem recebe controla o volume de cada um separadamente.
//  • Rede: STUN público do Google + TURN opcional (credencial no banco, migração 005).
// =====================================================================
import { supabase } from "../lib/supabase.js";
import { falhar } from "./social.js";

export const MAX_PESSOAS = 4;

// STUN público sempre; o TURN vem do banco (migração 005), só para quem está
// logado — a senha nunca fica no código do site nem no GitHub.
const STUN = { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] };
let turnDoBanco = null, buscaTurn = null;
/** Busca a credencial do TURN uma vez por sessão. Se falhar, segue só com STUN. */
export function carregarTurn() {
  buscaTurn ||= supabase.rpc("credenciais_turn")
    .then(({ data, error }) => { if (!error && data?.urls?.length) turnDoBanco = data; })
    .catch(() => {})
    .finally(() => { if (!turnDoBanco) buscaTurn = null; });   // tenta de novo na próxima chamada
  return buscaTurn;
}
function servidoresIce() {
  return turnDoBanco ? [STUN, turnDoBanco] : [STUN];
}
export const temTurn = () => servidoresIce().length > 1;
export const podeCompartilharTela = () => Boolean(navigator.mediaDevices?.getDisplayMedia);
const ehMac = () => /Mac/i.test(navigator.userAgentData?.platform || navigator.platform || "");

// ---------------------------------------------------------------------
//  Banco (registro da chamada e participantes)
// ---------------------------------------------------------------------
export async function iniciarChamada(conversaId, tipo) {
  const { data, error } = await supabase.rpc("iniciar_chamada", { p_conversa: conversaId, p_tipo: tipo });
  if (error) falhar(error);
  return data;
}
export async function entrarNaChamada(id) {
  const { error } = await supabase.rpc("entrar_na_chamada", { p_chamada: id });
  if (error) falhar(error);
}
export async function recusarChamada(id) {
  const { error } = await supabase.rpc("recusar_chamada", { p_chamada: id });
  if (error) falhar(error);
}
export async function sairDaChamada(id) {
  const { error } = await supabase.rpc("sair_da_chamada", { p_chamada: id });
  if (error) falhar(error);
}
export async function convidarParaChamada(id, amigoId) {
  const { error } = await supabase.rpc("convidar_para_chamada", { p_chamada: id, p_amigo: amigoId });
  if (error) falhar(error);
}
export async function participantesDaChamada(id) {
  const { data, error } = await supabase.rpc("participantes_da_chamada", { p_chamada: id });
  if (error) falhar(error);
  return data || [];
}
export async function buscarChamada(id) {
  const { data, error } = await supabase.from("chamadas").select("*").eq("id", id).maybeSingle();
  if (error) falhar(error);
  return data;
}
/** Convite tocando para mim agora (consulta direta; não depende do tempo real). */
export async function meuConvitePendente(meuId) {
  const { data, error } = await supabase.from("chamada_participantes")
    .select("chamada_id, convidado_por, criado_em, status")
    .eq("perfil_id", meuId).eq("status", "chamando")
    .order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (error) falhar(error);
  return data;
}
/** Mudanças nas chamadas (estado geral) e nos participantes (convites, entrou, saiu). */
export function aoMudarChamadas({ chamada, participante }) {
  // se o canal cair (rede, servidor reiniciou), assina de novo sozinho
  let canal = null, fechado = false, timer = null;
  const assinar = () => {
    if (fechado) return;
    canal = supabase.channel("chamadas-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "chamadas" }, (p) => chamada?.(p.eventType, p.new, p.old))
      .on("postgres_changes", { event: "*", schema: "public", table: "chamada_participantes" }, (p) => participante?.(p.eventType, p.new, p.old))
      .subscribe((status) => {
        if (status !== "CHANNEL_ERROR" && status !== "TIMED_OUT") return;
        const velho = canal; canal = null;
        supabase.removeChannel(velho).catch(() => {});
        clearTimeout(timer); timer = setTimeout(assinar, 3000);
      });
  };
  assinar();
  return () => { fechado = true; clearTimeout(timer); if (canal) supabase.removeChannel(canal); };
}

// ---------------------------------------------------------------------
//  Microfone, câmera e tela
// ---------------------------------------------------------------------
function erroDeMidia(e, oque) {
  if (e?.name === "NotAllowedError") return new Error(`Permissão de ${oque} negada. Libere no cadeado ao lado do endereço do site.`);
  if (e?.name === "NotFoundError") return new Error(`Nenhum ${oque} encontrado neste aparelho.`);
  if (e?.name === "NotReadableError") return new Error(`O ${oque} está sendo usado por outro programa.`);
  if (!window.isSecureContext) return new Error("Chamadas só funcionam em https:// ou em localhost.");
  return new Error(`Não consegui acessar o ${oque}.`);
}
export async function pegarMicrofone() {
  // cancelamento de eco ligado: o som que sai dos alto-falantes (vozes e
  // transmissões dos outros) não volta pelo seu microfone
  try { return (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0]; }
  catch (e) { throw erroDeMidia(e, "microfone"); }
}
export async function pegarCamera() {
  try { return (await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } })).getVideoTracks()[0]; }
  catch (e) { throw erroDeMidia(e, "câmera"); }
}

/** Perfis de qualidade da transmissão. O WebRTC ajusta sozinho conforme a conexão. */
export const QUALIDADES = {
  auto:    { nome: "Automática", fps: 60, dica: "motion", preferencia: "balanced",            bitrate: 6_000_000 },
  nitidez: { nome: "1080p 30 FPS", fps: 30, dica: "detail", preferencia: "maintain-resolution", bitrate: 4_500_000 },
  fluidez: { nome: "1080p 60 FPS", fps: 60, dica: "motion", preferencia: "maintain-framerate",  bitrate: 8_000_000 },
};

/** Explica por que o áudio da tela não veio, conforme o que foi escolhido. */
function motivoSemAudio(superficie) {
  if (superficie === "browser") return "O áudio não veio: ao escolher a aba, deixe ligada a opção \"Compartilhar áudio da aba\".";
  if (superficie === "window") return ehMac()
    ? "O macOS não deixa o navegador capturar o som de uma janela. Para transmitir com som, compartilhe uma aba do navegador."
    : "O Chrome não pega o som de uma janela sozinha. Clique em \"Adicionar o som do PC\" na chamada para mandar o som do jogo junto.";
  if (ehMac()) return "O macOS não deixa o navegador capturar o som do sistema. Para transmitir com som, compartilhe uma aba do navegador.";
  return "O áudio não veio: na janela de compartilhamento, ligue \"Compartilhar áudio do sistema\".";
}

// estéreo e taxa maior no Opus (melhor para música e jogos)
function sdpComEstereo(sdp) {
  const pt = sdp.match(/a=rtpmap:(\d+) opus\/48000\/2/i)?.[1];
  if (!pt) return sdp;
  return sdp.replace(new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`), (linha, params) =>
    /stereo=1/.test(params) ? linha : `a=fmtp:${pt} ${params};stereo=1;sprop-stereo=1;maxaveragebitrate=192000`);
}

function origemSdp(sdp) {
  const m = sdp.match(/^o=\S+ (\S+) (\d+)/m);
  return { sessao: m?.[1], versao: Number(m?.[2] || 0) };
}

// ---------------------------------------------------------------------
//  Sinalização pelo Supabase Realtime (canal privado + presença)
// ---------------------------------------------------------------------
export function sinalizacaoSupabase(chamadaId, meuId) {
  let canal = null, saiu = false, timer = null, tentativas = 0, handlers = null;

  // Cria (ou recria) o canal. Se ele cair no meio da chamada — token
  // renovado, aba em segundo plano, internet oscilando — assina de novo
  // sozinho e volta a marcar presença. A chamada em si (WebRTC) não cai.
  const abrir = (primeira) => new Promise((ok, erro) => {
    const c = supabase.channel("chamada:" + chamadaId, { config: { private: true, broadcast: { self: false }, presence: { key: meuId } } });
    canal = c;
    let pronto = false;
    c.on("broadcast", { event: "sinal" }, ({ payload }) => handlers.aoMensagem(payload));
    c.on("presence", { event: "sync" }, () => { if (canal === c) handlers.aoPresentes(Object.keys(c.presenceState())); });
    const t = setTimeout(() => { if (!pronto) { pronto = true; erro(new Error("O servidor de tempo real não respondeu.")); if (!primeira) caiu(c); } }, 10000);
    c.subscribe(async (s) => {
      if (saiu || canal !== c) return;
      if (s === "SUBSCRIBED") {
        tentativas = 0;
        await c.track({ desde: Date.now() }).catch(() => {});
        if (!pronto) { pronto = true; clearTimeout(t); ok(); }
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
        if (!pronto && primeira) { pronto = true; clearTimeout(t); erro(new Error("Sem permissão no canal da chamada (confira a migração 004).")); return; }
        caiu(c);
      }
    });
  });

  const caiu = (c) => {
    if (saiu || canal !== c) return;
    canal = null;
    supabase.removeChannel(c).catch(() => {});
    clearTimeout(timer);
    const espera = Math.min(1000 * 2 ** tentativas++, 15000);
    timer = setTimeout(async () => {
      if (saiu) return;
      // garante um token válido antes de entrar de novo no canal privado
      await supabase.auth.getSession().catch(() => {});
      await supabase.realtime.setAuth().catch(() => {});
      abrir(false).catch(() => {});
    }, espera);
  };

  return {
    async entrar(h) { handlers = h; await abrir(true); },
    enviar(m) { return canal?.send({ type: "broadcast", event: "sinal", payload: m }); },
    sair() {
      saiu = true; clearTimeout(timer);
      if (!canal) return;
      const c = canal; canal = null;
      c.untrack().catch(() => {}); supabase.removeChannel(c);
    },
  };
}

// ---------------------------------------------------------------------
//  Uma chamada em andamento (eu + até 3 pessoas)
//  eventos:
//    midiaLocal(local)                local = { audio, cam, telaVideo, telaAudio }
//    entrou(id) / saiu(id)            alguém conectou/desconectou da malha
//    midiaRemota(id, midia)           midia = { audio, cam, telaVideo, telaAudio } (faixas recebidas)
//    estadoRemoto(id, estado)         estado = { mic, cam, tela, telaAudio }
//    conexao(id, estado)              "connecting" | "connected" | "failed" ...
//    presentes(lista)                 ids de quem está no canal agora (inclui eu)
//    transmissao({ largura, altura, fps } | null)
//    erro(msg), fim(motivo)
// ---------------------------------------------------------------------
export class SessaoChamada {
  constructor({ id, meuId, tipo, eventos, sinalizacao }) {
    Object.assign(this, { id, meuId, tipo, eventos });
    this.sinal = sinalizacao || sinalizacaoSupabase(id, meuId);
    this.local = { audio: null, cam: null, telaVideo: null, telaAudio: null };
    this.estado = { mic: true, cam: false, tela: false, telaAudio: false };
    this.qualidade = "auto";
    this.pares = new Map();     // id → { pc, t:{audio,cam,telaVideo,telaAudio}, ofertante, filaIce, negociado }
    this.acabou = false;
  }

  async preparar() {
    const turn = carregarTurn();   // em paralelo com o microfone
    this.local.audio = await pegarMicrofone();
    await Promise.race([turn, new Promise((r) => setTimeout(r, 4000))]);   // não trava a chamada se o banco demorar
    if (this.tipo === "video") {
      try { this.local.cam = await pegarCamera(); this.estado.cam = true; }
      catch (e) { this.eventos.erro?.(e.message + " A chamada continua só com áudio."); }
    }
    this.eventos.midiaLocal?.(this.local);
    // tudo que mexe nas conexões roda em fila, um de cada vez (evita duas
    // ofertas/respostas ao mesmo tempo na mesma conexão)
    await this.sinal.entrar({
      aoMensagem: (m) => this.emFila(() => this.tratar(m)),
      aoPresentes: (lista) => this.emFila(() => this.aoPresentes(lista)),
    });
    this.timerStats = setInterval(() => this.medirTransmissao(), 2000);
  }

  emFila(tarefa) {
    this.fila = (this.fila || Promise.resolve()).then(tarefa).catch((e) => { if (!this.acabou) this.eventos.erro?.("Falha na conexão: " + e.message); });
    return this.fila;
  }

  // ---------- quem está na chamada ----------
  async aoPresentes(lista) {
    if (this.acabou) return;
    const outros = lista.filter((id) => id !== this.meuId);
    this.presentes = outros;
    for (const id of outros) if (!this.pares.has(id)) await this.conectarCom(id);
    // sumiu da presença: pode ser só a internet oscilando. Espera um pouco e
    // só derruba se a pessoa não voltou E a conexão direta também caiu.
    for (const id of [...this.pares.keys()]) if (!outros.includes(id)) this.conferirSaida(id, 0);
    this.eventos.presentes?.(lista);
  }

  conferirSaida(id, tentativa) {
    const par = this.pares.get(id);
    if (!par || par.conferindo && tentativa === 0) return;
    par.conferindo = true;
    setTimeout(() => this.emFila(() => {
      const atual = this.pares.get(id);
      if (atual !== par || this.acabou) return;
      if (this.presentes?.includes(id)) { par.conferindo = false; return; }
      // a presença é só o canal de sinalização; se a conexão direta com a
      // pessoa continua de pé, ela continua na chamada (o canal volta sozinho)
      const estado = par.pc.connectionState;
      const viva = ["connected", "connecting", "new"].includes(estado);
      if (viva || (estado === "disconnected" && tentativa < 8)) { par.conferindo = false; this.conferirSaida(id, tentativa + 1); return; }
      this.removerPar(id, true);
    }), 4000);
  }

  criarPar(id, ofertante) {
    const pc = new RTCPeerConnection({ iceServers: servidoresIce() });
    const par = { id, pc, t: null, ofertante, filaIce: [], negociado: false, criadoEm: performance.now() };
    pc.onicecandidate = (e) => { if (e.candidate) this.enviar({ tipo: "ice", para: id, c: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      this.eventos.conexao?.(id, s);
      clearTimeout(par.timerQueda);
      if (s === "connected") { par.reinicios = 0; par.conectouAlgumaVez = true; return; }
      // oscilou: dá alguns segundos para voltar sozinha; senão reinicia o ICE
      if (s === "disconnected") par.timerQueda = setTimeout(() => this.reconectar(par), 5000);
      if (s === "failed") this.reconectar(par);
    };
    this.pares.set(id, par);
    this.eventos.entrou?.(id);
    return par;
  }

  /** O de menor id faz a oferta: assim nunca os dois ofertam ao mesmo tempo. */
  async conectarCom(id) {
    if (this.pares.has(id)) return;
    const ofertante = this.meuId < id;
    const par = this.criarPar(id, ofertante);
    if (!ofertante) { this.enviar({ tipo: "oi", para: id }); return; }
    const l = this.local;
    par.t = {
      audio: par.pc.addTransceiver(l.audio || "audio", { direction: "sendrecv" }),
      cam: par.pc.addTransceiver(l.cam || "video", { direction: "sendrecv" }),
      telaVideo: par.pc.addTransceiver(l.telaVideo || "video", { direction: "sendrecv" }),
      telaAudio: par.pc.addTransceiver(l.telaAudio || "audio", { direction: "sendrecv" }),
    };
    await this.ofertar(par);
  }

  async ofertar(par, reiniciarIce = false) {
    const oferta = await par.pc.createOffer(reiniciarIce ? { iceRestart: true } : undefined);
    await par.pc.setLocalDescription({ type: "offer", sdp: sdpComEstereo(oferta.sdp) });
    this.enviar({ tipo: "sdp", para: par.id, sdp: par.pc.localDescription.toJSON(), reinicio: reiniciarIce });
  }

  /** Refaz o caminho de rede (ICE restart) sem derrubar a chamada. Pode repetir. */
  reconectar(par) {
    if (this.acabou || this.pares.get(par.id) !== par) return;
    const s = par.pc.connectionState;
    if (s === "connected" || s === "closed") return;
    par.reinicios = (par.reinicios || 0) + 1;
    if (par.reinicios === 4 && !par.conectouAlgumaVez && !temTurn())
      this.eventos.erro?.("Não foi possível conectar com uma das pessoas (rede bloqueando). Veja no LEIA-ME como configurar um servidor TURN.");
    // só quem oferta reinicia (evita os dois ofertarem juntos); o outro lado pede
    if (par.ofertante) this.emFila(() => this.reofertar(par));
    else this.enviar({ tipo: "reiniciar", para: par.id });
    // se ainda não voltou, tenta de novo (espera cada vez maior, até 30 s)
    clearTimeout(par.timerQueda);
    par.timerQueda = setTimeout(() => this.reconectar(par), Math.min(5000 * par.reinicios, 30000));
  }

  /** Nova oferta com ICE restart; se uma oferta anterior se perdeu (canal caído), descarta ela antes. */
  async reofertar(par) {
    if (this.acabou || this.pares.get(par.id) !== par || !par.t) return;
    if (par.pc.signalingState === "have-local-offer") await par.pc.setLocalDescription({ type: "rollback" }).catch(() => {});
    if (par.pc.signalingState === "stable") await this.ofertar(par, true);
  }

  removerPar(id, avisar) {
    const par = this.pares.get(id);
    if (!par) return;
    clearTimeout(par.timerQueda);
    try { par.pc.close(); } catch {}
    this.pares.delete(id);
    if (avisar) this.eventos.saiu?.(id);
  }

  /** Pessoas com a conexão direta (WebRTC) de pé — vale mesmo se o canal do Supabase caiu. */
  conectados() {
    return [...this.pares.values()].filter((p) => ["connected", "connecting", "disconnected"].includes(p.pc.connectionState)).map((p) => p.id);
  }

  enviar(dados) { return this.sinal.enviar({ ...dados, de: this.meuId }); }

  async tratar(m) {
    if (this.acabou || !m || m.de === this.meuId || (m.para && m.para !== this.meuId)) return;
    let par = this.pares.get(m.de);
    if (m.tipo === "oi") {
      // o outro lado chegou depois de mim e ainda não recebeu a oferta
      if (par?.ofertante && !par.negociado && par.pc.localDescription) this.enviar({ tipo: "sdp", para: m.de, sdp: par.pc.localDescription.toJSON() });
      else if (!par && this.meuId < m.de) await this.conectarCom(m.de);
    } else if (m.tipo === "sdp" && m.sdp?.type === "offer") {
      // a linha "o=" identifica a sessão de quem ofertou e a versão da oferta
      const nova = origemSdp(m.sdp.sdp), atual = par?.pc.remoteDescription && origemSdp(par.pc.remoteDescription.sdp);
      if (atual && nova.sessao === atual.sessao && nova.versao <= atual.versao) return;   // oferta repetida
      if (par && (par.ofertante || (atual && nova.sessao !== atual.sessao))) {
        // a outra pessoa recarregou a página: recomeça a conexão com ela
        this.removerPar(m.de, false); par = null;
      }
      par ||= this.criarPar(m.de, false);
      await par.pc.setRemoteDescription(m.sdp);
      if (!par.t) {
        const [audio, cam, telaVideo, telaAudio] = par.pc.getTransceivers();
        par.t = { audio, cam, telaVideo, telaAudio };
        for (const t of Object.values(par.t)) t.direction = "sendrecv";
        await this.colocarFaixas(par);
      }
      const resposta = await par.pc.createAnswer();
      await par.pc.setLocalDescription({ type: "answer", sdp: sdpComEstereo(resposta.sdp) });
      this.enviar({ tipo: "sdp", para: m.de, sdp: par.pc.localDescription.toJSON() });
      await this.depoisDeNegociar(par);
    } else if (m.tipo === "sdp" && m.sdp?.type === "answer") {
      if (!par || par.pc.signalingState !== "have-local-offer") return;
      await par.pc.setRemoteDescription(m.sdp);
      await this.depoisDeNegociar(par);
    } else if (m.tipo === "ice") {
      if (!par) return;
      if (par.pc.remoteDescription) await par.pc.addIceCandidate(m.c).catch(() => {});
      else par.filaIce.push(m.c);
    } else if (m.tipo === "reiniciar") {
      // o outro lado perdeu a conexão comigo e pediu um novo caminho de rede
      if (par?.ofertante && par.pc.connectionState !== "connected") await this.reofertar(par);
    } else if (m.tipo === "estado") {
      this.eventos.estadoRemoto?.(m.de, m.estado);
    } else if (m.tipo === "desligar") {
      this.removerPar(m.de, true);
    }
  }

  async colocarFaixas(par) {
    const l = this.local;
    await Promise.all([
      par.t.audio.sender.replaceTrack(l.audio),
      par.t.cam.sender.replaceTrack(l.cam),
      par.t.telaVideo.sender.replaceTrack(l.telaVideo),
      par.t.telaAudio.sender.replaceTrack(l.telaAudio),
    ]);
  }

  async depoisDeNegociar(par) {
    for (const c of par.filaIce.splice(0)) await par.pc.addIceCandidate(c).catch(() => {});
    if (!par.negociado) {
      par.negociado = true;
      const r = par.t;
      this.eventos.midiaRemota?.(par.id, { audio: r.audio.receiver.track, cam: r.cam.receiver.track, telaVideo: r.telaVideo.receiver.track, telaAudio: r.telaAudio.receiver.track });
    }
    await this.aplicarQualidade(par).catch(() => {});
    this.enviar({ tipo: "estado", para: par.id, estado: { ...this.estado } });
  }

  enviarEstado() { this.enviar({ tipo: "estado", estado: { ...this.estado } }); }

  async trocarFaixa(qual, faixa) {
    await Promise.all([...this.pares.values()].filter((p) => p.t).map((p) => p.t[qual].sender.replaceTrack(faixa).catch(() => {})));
  }

  // ---------- controles ----------
  /** Silencia só o microfone; o áudio da transmissão continua indo. */
  alternarMicrofone() {
    this.estado.mic = !this.estado.mic;
    if (this.local.audio) this.local.audio.enabled = this.estado.mic;
    this.enviarEstado();
    return this.estado.mic;
  }

  async alternarCamera() {
    if (this.local.cam) {
      this.local.cam.stop(); this.local.cam = null; this.estado.cam = false;
      await this.trocarFaixa("cam", null);
    } else {
      this.local.cam = await pegarCamera(); this.estado.cam = true;
      await this.trocarFaixa("cam", this.local.cam);
    }
    this.eventos.midiaLocal?.(this.local);
    this.enviarEstado();
    return this.estado.cam;
  }

  /**
   * Compartilhar tela inteira, janela ou aba, com ou sem áudio.
   * Devolve { ok, aviso } — aviso explica quando o áudio não pôde ser capturado.
   */
  async compartilharTela({ audio = true, qualidade = "auto", estaAba = false } = {}) {
    if (!podeCompartilharTela()) throw new Error("Este navegador não permite compartilhar a tela (no celular isso não é suportado).");
    if (this.local.telaVideo) await this.pararTela();
    const q = QUALIDADES[qualidade] || QUALIDADES.auto;
    const opcoes = {
      video: { width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 }, frameRate: { ideal: q.fps, max: q.fps } },
      audio: audio ? {
        // som de jogo/vídeo: sem filtros de voz (eles estragariam a música)
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 },
        suppressLocalAudioPlayback: false,   // você continua ouvindo o seu jogo
        restrictOwnAudio: !estaAba,          // não captura o som desta aba (as vozes da chamada) → sem eco
      } : false,
      systemAudio: audio ? "include" : "exclude",
      windowAudio: audio ? "window" : "exclude",
      selfBrowserSurface: estaAba ? "include" : "exclude",  // não compartilhar a própria chamada (evita eco e espelho infinito)
      preferCurrentTab: estaAba,
      surfaceSwitching: "include",
      monitorTypeSurfaces: "include",
    };
    let fluxo;
    try { fluxo = await navigator.mediaDevices.getDisplayMedia(opcoes); }
    catch (e) {
      if (e?.name === "NotAllowedError") return { ok: false };
      if (e?.name === "NotReadableError") throw new Error("O sistema bloqueou a captura da tela. No Windows, confira as permissões de privacidade; no macOS, libere o navegador em Ajustes > Privacidade > Gravação de Tela.");
      throw new Error("Não consegui compartilhar a tela: " + (e?.message || e));
    }
    const video = fluxo.getVideoTracks()[0];
    const somTela = fluxo.getAudioTracks()[0] || null;
    video.contentHint = q.dica;
    if (somTela) somTela.contentHint = "music";
    video.onended = () => this.pararTela();   // parou pelo botão "Parar" do próprio navegador
    this.local.telaVideo = video; this.local.telaAudio = somTela;
    this.qualidade = qualidade in QUALIDADES ? qualidade : "auto";
    this.estado.tela = true; this.estado.telaAudio = Boolean(somTela);
    await this.trocarFaixa("telaVideo", video);
    await this.trocarFaixa("telaAudio", somTela);
    for (const p of this.pares.values()) await this.aplicarQualidade(p).catch(() => {});
    this.eventos.midiaLocal?.(this.local);
    this.enviarEstado();

    const superficie = video.getSettings().displaySurface;
    this.superficieTela = superficie;
    let aviso = null;
    if (audio && !somTela) aviso = motivoSemAudio(superficie);
    else if (somTela && superficie === "monitor" && !navigator.mediaDevices.getSupportedConstraints?.().restrictOwnAudio)
      aviso = "Seu navegador não separa o som da chamada do som do sistema: as outras pessoas podem ouvir a própria voz de volta. Use fone de ouvido, atualize o Chrome/Edge ou compartilhe uma janela/aba.";
    return { ok: true, aviso, superficie, comAudio: Boolean(somTela) };
  }

  /**
   * O Chrome no Windows não captura o som de UMA janela (ex.: o jogo). Aqui a
   * imagem continua sendo a da janela e o som vem de uma segunda captura, da
   * tela inteira com "Compartilhar áudio do sistema", da qual só o áudio é
   * usado. O som da própria chamada fica de fora (restrictOwnAudio): sem eco.
   */
  async adicionarSomDoPc({ estaAba = false } = {}) {
    if (!this.local.telaVideo) throw new Error("Comece a compartilhar a tela primeiro.");
    if (this.local.telaAudio) return { ok: true };
    let fluxo;
    try {
      fluxo = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false, noiseSuppression: false, autoGainControl: false,
          channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 },
          suppressLocalAudioPlayback: false, restrictOwnAudio: !estaAba,
        },
        systemAudio: "include",
        selfBrowserSurface: estaAba ? "include" : "exclude",
        preferCurrentTab: estaAba,
        monitorTypeSurfaces: "include",
        surfaceSwitching: "exclude",
      });
    } catch (e) {
      if (e?.name === "NotAllowedError") return { ok: false };
      throw new Error("Não consegui pegar o som do PC: " + (e?.message || e));
    }
    const som = fluxo.getAudioTracks()[0] || null;
    fluxo.getVideoTracks().forEach((v) => v.stop());   // dessa captura só interessa o som
    if (!som) return { ok: false, aviso: "O som não veio: escolha \"Tela inteira\" e ligue \"Compartilhar áudio do sistema\" antes de clicar em Compartilhar." };
    if (!this.local.telaVideo) { som.stop(); return { ok: false }; }   // parou a tela enquanto escolhia
    som.contentHint = "music";
    som.onended = async () => {   // parou só o som (pela barra do Chrome): a imagem continua
      if (this.local.telaAudio !== som) return;
      this.local.telaAudio = null; this.estado.telaAudio = false;
      await this.trocarFaixa("telaAudio", null);
      this.eventos.midiaLocal?.(this.local);
      this.enviarEstado();
    };
    this.local.telaAudio = som; this.estado.telaAudio = true;
    await this.trocarFaixa("telaAudio", som);
    this.eventos.midiaLocal?.(this.local);
    this.enviarEstado();
    return { ok: true };
  }

  /** Silencia/volta o áudio da transmissão sem parar o vídeo nem mexer no microfone. */
  alternarAudioTela() {
    if (!this.local.telaAudio) return false;
    this.estado.telaAudio = !this.estado.telaAudio;
    this.local.telaAudio.enabled = this.estado.telaAudio;
    this.enviarEstado();
    return this.estado.telaAudio;
  }

  async pararTela() {
    if (!this.local.telaVideo) return false;
    this.local.telaVideo.onended = null;
    this.local.telaVideo.stop(); this.local.telaAudio?.stop();
    this.local.telaVideo = null; this.local.telaAudio = null;
    this.estado.tela = false; this.estado.telaAudio = false;
    await this.trocarFaixa("telaVideo", null);
    await this.trocarFaixa("telaAudio", null);
    this.eventos.midiaLocal?.(this.local);
    this.eventos.transmissao?.(null);
    this.enviarEstado();
    return false;
  }

  /** Limites de taxa/FPS da transmissão; o WebRTC reduz sozinho se a conexão não aguentar. */
  async aplicarQualidade(par) {
    if (!par.t) return;
    const q = QUALIDADES[this.qualidade] || QUALIDADES.auto;
    const quantos = Math.max(1, this.pares.size);
    const sv = par.t.telaVideo.sender, p = sv.getParameters();
    if (!p.encodings?.length) p.encodings = [{}];
    p.encodings[0].maxBitrate = Math.round(quantos > 1 ? q.bitrate * 0.75 : q.bitrate);
    p.encodings[0].maxFramerate = q.fps;
    p.encodings[0].scaleResolutionDownBy = 1;
    p.degradationPreference = q.preferencia;
    await sv.setParameters(p).catch(() => { delete p.degradationPreference; return sv.setParameters(p); });
    const sa = par.t.telaAudio.sender, pa = sa.getParameters();
    if (!pa.encodings?.length) pa.encodings = [{}];
    pa.encodings[0].maxBitrate = 192000;
    await sa.setParameters(pa).catch(() => {});
  }

  /** Resolução e FPS que estão saindo de verdade (pior caso entre as pessoas). */
  async medirTransmissao() {
    if (!this.local.telaVideo || this.acabou) return;
    let pior = null;
    for (const par of this.pares.values()) {
      if (!par.t || par.pc.connectionState !== "connected") continue;
      const stats = await par.t.telaVideo.sender.getStats().catch(() => null);
      stats?.forEach((s) => {
        if (s.type === "outbound-rtp" && s.frameWidth) {
          const m = { largura: s.frameWidth, altura: s.frameHeight, fps: Math.round(s.framesPerSecond || 0) };
          if (!pior || m.altura * m.fps < pior.altura * pior.fps) pior = m;
        }
      });
    }
    this.eventos.transmissao?.(pior);
  }

  // ---------- fim ----------
  /** Eu saí: avisa os outros e registra no banco. */
  async desligar() {
    if (this.acabou) return;
    await Promise.resolve(this.enviar({ tipo: "desligar" })).catch(() => {});
    sairDaChamada(this.id).catch(() => {});
    this.encerrarLocal(null);
  }

  encerrarLocal(motivo) {
    if (this.acabou) return;
    this.acabou = true;
    clearInterval(this.timerStats);
    for (const t of Object.values(this.local)) { if (t) { t.onended = null; t.stop(); } }
    for (const id of [...this.pares.keys()]) this.removerPar(id, false);
    this.sinal.sair();
    this.eventos.fim?.(motivo);
  }
}
