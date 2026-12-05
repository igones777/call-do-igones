// =====================================================================
//  CHAMADAS — voz, vídeo e compartilhamento de tela com WebRTC.
//
//  • O áudio/vídeo vai DIRETO entre os dois navegadores (criptografado
//    pelo próprio WebRTC). O Supabase só guarda o registro da chamada
//    (tabela "chamadas") e faz a SINALIZAÇÃO: troca de oferta/resposta e
//    candidatos de rede pelo canal privado chamada:<id> (Realtime
//    broadcast, liberado só para quem ligou e quem recebeu).
//  • Conexão: STUN público do Google + TURN opcional (variáveis
//    VITE_TURN_* no .env). Sem TURN, algumas redes (4G, empresas)
//    podem não conseguir ligar — veja o LEIA-ME.
//  • A conexão é criada com 3 faixas fixas: áudio, câmera e tela. Ligar
//    câmera ou tela só troca a faixa (replaceTrack): não precisa
//    renegociar, então alternar voz ↔ vídeo é instantâneo.
// =====================================================================
import { supabase } from "../lib/supabase.js";
import { falhar } from "./social.js";

function servidoresIce() {
  const lista = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
  const turn = (import.meta.env.VITE_TURN_URLS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (turn.length) lista.push({ urls: turn, username: import.meta.env.VITE_TURN_USUARIO, credential: import.meta.env.VITE_TURN_SENHA });
  return lista;
}
export const temTurn = () => servidoresIce().length > 1;
export const podeCompartilharTela = () => Boolean(navigator.mediaDevices?.getDisplayMedia);

export async function iniciarChamada(conversaId, tipo) {
  const { data, error } = await supabase.rpc("iniciar_chamada", { p_conversa: conversaId, p_tipo: tipo });
  if (error) falhar(error);
  return data;
}
export async function atualizarChamada(id, status) {
  const { error } = await supabase.rpc("atualizar_chamada", { p_id: id, p_status: status });
  if (error) falhar(error);
}
export async function buscarChamada(id) {
  const { data, error } = await supabase.from("chamadas").select("*").eq("id", id).maybeSingle();
  if (error) falhar(error);
  return data;
}
/** Chamadas novas e mudanças de estado (tocando, aceita, encerrada...). */
export function aoMudarChamadas(callback) {
  const canal = supabase.channel("chamadas-" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table: "chamadas" }, (p) => callback(p.eventType, p.new, p.old))
    .subscribe();
  return () => supabase.removeChannel(canal);
}

function erroDeMidia(e, oque) {
  if (e?.name === "NotAllowedError") return new Error(`Permissão de ${oque} negada. Libere no cadeado ao lado do endereço do site.`);
  if (e?.name === "NotFoundError") return new Error(`Nenhum ${oque} encontrado neste aparelho.`);
  if (e?.name === "NotReadableError") return new Error(`O ${oque} está sendo usado por outro programa.`);
  if (!window.isSecureContext) return new Error("Chamadas só funcionam em https:// ou em localhost.");
  return new Error(`Não consegui acessar o ${oque}.`);
}

export async function pegarMicrofone() {
  try { return (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0]; }
  catch (e) { throw erroDeMidia(e, "microfone"); }
}
export async function pegarCamera() {
  try { return (await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } })).getVideoTracks()[0]; }
  catch (e) { throw erroDeMidia(e, "câmera"); }
}

// ---------------------------------------------------------------------
//  Uma chamada em andamento
//  eventos: { conexao(estado), midiaLocal({audio,cam,tela}), midiaRemota({audio,cam,tela}),
//             estadoRemoto({mic,cam,tela}), fim(motivo), erro(msg) }
// ---------------------------------------------------------------------
export class SessaoChamada {
  constructor({ id, souQuemLigou, tipo, eventos }) {
    Object.assign(this, { id, souQuemLigou, tipo, eventos });
    this.local = { audio: null, cam: null, tela: null };
    this.estado = { mic: true, cam: false, tela: false };
    this.filaIce = [];
    this.ofertou = false;
    this.acabou = false;
  }

  /** Pega microfone (e câmera, se for vídeo), abre a conexão e o canal de sinalização. */
  async preparar() {
    this.local.audio = await pegarMicrofone();
    if (this.tipo === "video") {
      try { this.local.cam = await pegarCamera(); this.estado.cam = true; }
      catch (e) { this.eventos.erro?.(e.message + " A chamada continua só com áudio."); }
    }
    this.eventos.midiaLocal?.(this.local);

    this.pc = new RTCPeerConnection({ iceServers: servidoresIce() });
    this.pc.onicecandidate = (e) => { if (e.candidate) this.enviar({ tipo: "ice", c: e.candidate.toJSON() }); };
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      this.eventos.conexao?.(s);
      if (s === "failed") this.eventos.erro?.("Não foi possível conectar a chamada (rede bloqueando). Veja no LEIA-ME como configurar um servidor TURN.");
    };
    if (this.souQuemLigou) {
      this.tAudio = this.pc.addTransceiver(this.local.audio, { direction: "sendrecv" });
      this.tCam = this.pc.addTransceiver(this.local.cam || "video", { direction: "sendrecv" });
      this.tTela = this.pc.addTransceiver("video", { direction: "sendrecv" });
    }

    this.canal = supabase.channel("chamada:" + this.id, { config: { private: true, broadcast: { self: false } } });
    this.canal.on("broadcast", { event: "sinal" }, ({ payload }) => this.tratar(payload).catch((e) => this.eventos.erro?.("Falha na conexão: " + e.message)));
    await new Promise((ok, erro) => {
      const t = setTimeout(() => erro(new Error("O servidor de tempo real não respondeu.")), 10000);
      this.canal.subscribe((s) => {
        if (s === "SUBSCRIBED") { clearTimeout(t); ok(); }
        else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") { clearTimeout(t); erro(new Error("Sem permissão no canal da chamada (confira a migração 003).")); }
      });
    });
  }

  /** Quem atendeu avisa que está pronto; repete até a oferta chegar. */
  avisarPronto() {
    const tentar = (n) => {
      if (this.acabou || this.pc?.remoteDescription || n > 8) return;
      this.enviar({ tipo: "pronto" });
      setTimeout(() => tentar(n + 1), 1500);
    };
    tentar(0);
  }

  enviar(dados) {
    return this.canal?.send({ type: "broadcast", event: "sinal", payload: dados });
  }

  async tratar(m) {
    if (this.acabou || !m) return;
    if (m.tipo === "pronto" && this.souQuemLigou && !this.ofertou) {
      this.ofertou = true;
      await this.pc.setLocalDescription(await this.pc.createOffer());
      this.enviar({ tipo: "sdp", sdp: this.pc.localDescription.toJSON() });
      this.enviarEstado();
    } else if (m.tipo === "sdp" && m.sdp?.type === "offer" && !this.souQuemLigou) {
      if (this.pc.remoteDescription) return;
      await this.pc.setRemoteDescription(m.sdp);
      [this.tAudio, this.tCam, this.tTela] = this.pc.getTransceivers();
      for (const t of [this.tAudio, this.tCam, this.tTela]) t.direction = "sendrecv";
      await this.tAudio.sender.replaceTrack(this.local.audio);
      await this.tCam.sender.replaceTrack(this.local.cam);
      await this.pc.setLocalDescription(await this.pc.createAnswer());
      this.enviar({ tipo: "sdp", sdp: this.pc.localDescription.toJSON() });
      await this.depoisDeNegociar();
    } else if (m.tipo === "sdp" && m.sdp?.type === "answer" && this.souQuemLigou) {
      if (this.pc.signalingState !== "have-local-offer") return;
      await this.pc.setRemoteDescription(m.sdp);
      await this.depoisDeNegociar();
    } else if (m.tipo === "ice") {
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(m.c).catch(() => {});
      else this.filaIce.push(m.c);
    } else if (m.tipo === "estado") {
      this.eventos.estadoRemoto?.(m.estado);
    } else if (m.tipo === "desligar") {
      this.encerrarLocal("A outra pessoa desligou.");
    }
  }

  async depoisDeNegociar() {
    for (const c of this.filaIce.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
    this.eventos.midiaRemota?.({ audio: this.tAudio.receiver.track, cam: this.tCam.receiver.track, tela: this.tTela.receiver.track });
    this.enviarEstado();
  }

  enviarEstado() { this.enviar({ tipo: "estado", estado: { ...this.estado } }); }

  alternarMicrofone() {
    this.estado.mic = !this.estado.mic;
    if (this.local.audio) this.local.audio.enabled = this.estado.mic;
    this.enviarEstado();
    return this.estado.mic;
  }

  /** Liga/desliga a câmera — também é como se alterna entre chamada de voz e de vídeo. */
  async alternarCamera() {
    if (this.local.cam) {
      this.local.cam.stop(); this.local.cam = null; this.estado.cam = false;
      await this.tCam?.sender.replaceTrack(null);
    } else {
      const cam = await pegarCamera();
      this.local.cam = cam; this.estado.cam = true;
      await this.tCam?.sender.replaceTrack(cam);
    }
    this.eventos.midiaLocal?.(this.local);
    this.enviarEstado();
    return this.estado.cam;
  }

  /** Compartilhar tela inteira, janela ou aba (o navegador pergunta qual). */
  async alternarTela() {
    if (this.local.tela) return this.pararTela();
    if (!podeCompartilharTela()) throw new Error("Este navegador não permite compartilhar a tela (no celular isso não é suportado).");
    let fluxo;
    try { fluxo = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: false }); }
    catch (e) { if (e?.name === "NotAllowedError") return false; throw new Error("Não consegui compartilhar a tela."); }
    const tela = fluxo.getVideoTracks()[0];
    tela.contentHint = "detail";
    tela.onended = () => this.pararTela();   // parou pelo botão do próprio navegador
    this.local.tela = tela; this.estado.tela = true;
    await this.tTela?.sender.replaceTrack(tela);
    this.eventos.midiaLocal?.(this.local);
    this.enviarEstado();
    return true;
  }
  async pararTela() {
    if (!this.local.tela) return false;
    this.local.tela.onended = null; this.local.tela.stop(); this.local.tela = null; this.estado.tela = false;
    await this.tTela?.sender.replaceTrack(null).catch(() => {});
    this.eventos.midiaLocal?.(this.local);
    this.enviarEstado();
    return false;
  }

  /** Eu desliguei: avisa o outro lado e registra no banco. */
  async desligar() {
    if (this.acabou) return;
    await this.enviar({ tipo: "desligar" })?.catch?.(() => {});
    atualizarChamada(this.id, "encerrada").catch(() => {});
    this.encerrarLocal(null);
  }

  encerrarLocal(motivo) {
    if (this.acabou) return;
    this.acabou = true;
    for (const t of Object.values(this.local)) t?.stop();
    try { this.pc?.close(); } catch {}
    if (this.canal) supabase.removeChannel(this.canal);
    this.eventos.fim?.(motivo);
  }
}
