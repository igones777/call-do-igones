// =====================================================================
//  Teste REAL da malha WebRTC com 3 participantes na mesma página.
//  Usa a classe SessaoChamada de verdade (a mesma do app); só a
//  sinalização troca o Supabase por um BroadcastChannel local, para o
//  teste não depender de três contas logadas. Microfone e câmera vêm dos
//  dispositivos de teste do Chrome; a tela compartilhada é esta aba
//  (animação + som), capturada com getDisplayMedia de verdade.
//  Rode com:  npm run testar-malha
// =====================================================================
import { SessaoChamada } from "../src/services/chamadas.js";

const log = (t) => { document.getElementById("log").textContent += "\n" + t; };
document.getElementById("log").textContent = "pronto";

// ---------- animação (vídeo da "tela") ----------
const cv = document.getElementById("quadro"), g = cv.getContext("2d");
function desenhar(t) {
  cv.width = innerWidth; cv.height = innerHeight;
  for (let i = 0; i < 12; i++) { g.fillStyle = `hsl(${(i * 30 + t / 10) % 360} 80% 50%)`; g.fillRect(((i * 160 + t / 3) % (cv.width + 160)) - 160, 0, 160, cv.height); }
  g.fillStyle = "#fff"; g.font = "bold 120px system-ui"; g.fillText(Math.floor(t) + " ms", 80, cv.height / 2);
  requestAnimationFrame(desenhar);
}
requestAnimationFrame(desenhar);

// ---------- som (áudio da "tela") ----------
let ctxSom;
window.tocarSom = async () => {
  ctxSom ||= new AudioContext();
  const o = ctxSom.createOscillator(), ganho = ctxSom.createGain();
  o.frequency.value = 440; ganho.gain.value = 0.4;
  o.connect(ganho).connect(ctxSom.destination); o.start();
  await ctxSom.resume();
  return ctxSom.state;
};

// ---------- sinalização local (simula o canal do Supabase com presença) ----------
const canalCaido = new Set();   // quem está com o "canal do Supabase" fora do ar
function sinalLocal(meuId) {
  let bc, timer, cb;
  const vistos = new Map();
  const anunciar = () => {
    const agora = Date.now();
    for (const [id, t] of vistos) if (agora - t > 3000) vistos.delete(id);
    cb.aoPresentes(canalCaido.has(meuId) ? [meuId] : [meuId, ...vistos.keys()]);
  };
  return {
    async entrar(c) {
      cb = c;
      bc = new BroadcastChannel("malha-teste");
      bc.onmessage = ({ data }) => {
        if (canalCaido.has(meuId) || canalCaido.has(data.de)) return;   // canal fora do ar: nada passa
        if (data.tipo === "__presenca") { const novo = !vistos.has(data.de); vistos.set(data.de, Date.now()); if (novo) anunciar(); }
        else if (data.tipo === "__tchau") { vistos.delete(data.de); anunciar(); }
        else c.aoMensagem(data);
      };
      const bater = () => !canalCaido.has(meuId) && bc.postMessage({ tipo: "__presenca", de: meuId });
      bater(); timer = setInterval(() => { bater(); anunciar(); }, 500); anunciar();
    },
    enviar(m) { bc?.postMessage(m); },
    sair() { clearInterval(timer); bc?.postMessage({ tipo: "__tchau", de: meuId }); bc?.close(); bc = null; },
  };
}

// ---------- participantes ----------
const sessoes = {};
const eventosDe = {};
function criar(nome, tipo = "video") {
  eventosDe[nome] = { saiu: [], erros: [] };
  const s = new SessaoChamada({
    id: "teste", meuId: nome, tipo, sinalizacao: sinalLocal(nome),
    eventos: {
      saiu: (id) => eventosDe[nome].saiu.push(id),
      // como no app: cada som recebido toca num elemento <audio> próprio
      midiaRemota: (id, m) => {
        for (const faixa of [m.audio, m.telaAudio]) {
          const a = document.createElement("audio");
          a.autoplay = true; a.volume = 0.05; a.srcObject = new MediaStream([faixa]);
          document.body.appendChild(a); a.play().catch(() => {});
        }
      },
      erro: (m) => eventosDe[nome].erros.push(m),
    },
  });
  sessoes[nome] = s;
  return s.preparar();
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(cond, ms, oque) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { if (cond()) return true; await esperar(200); }
  throw new Error("tempo esgotado: " + oque);
}
const conectados = (nome) => [...sessoes[nome].pares.values()].filter((p) => p.pc.connectionState === "connected" && p.negociado).length;

/** Estatísticas que chegam em "quem" vindas de "de" (faixa: audio | cam | telaVideo | telaAudio). */
async function recebido(quem, de, faixa) {
  const par = sessoes[quem].pares.get(de);
  if (!par?.t) return null;
  const st = await par.t[faixa].receiver.getStats();
  let r = null;
  st.forEach((s) => { if (s.type === "inbound-rtp") r = s; });
  return r && { energia: r.totalAudioEnergy ?? 0, bytes: r.bytesReceived, quadros: r.framesDecoded ?? 0, largura: r.frameWidth, altura: r.frameHeight, fps: r.framesPerSecond };
}
async function variacao(quem, de, faixa, ms = 3000) {
  const a = await recebido(quem, de, faixa); await esperar(ms); const b = await recebido(quem, de, faixa);
  return { energia: +(b.energia - a.energia).toFixed(5), bytes: b.bytes - a.bytes, quadros: b.quadros - a.quadros, largura: b.largura, altura: b.altura, fps: b.fps };
}

const resultados = [];
const checar = (nome, ok, detalhe) => { resultados.push({ nome, ok: Boolean(ok), detalhe }); log((ok ? "✓ " : "✗ ") + nome + (detalhe ? " — " + detalhe : "")); };
window.resultados = resultados;

// passo 1: três pessoas entram numa chamada de vídeo
window.etapaEntrar = async () => {
  await Promise.all(["P1", "P2", "P3"].map((n) => criar(n)));
  await ate(() => ["P1", "P2", "P3"].every((n) => conectados(n) === 2), 25000, "3 pessoas conectadas");
  checar("3 participantes conectados entre si (3 conexões diretas)", true, ["P1", "P2", "P3"].map((n) => n + ":" + conectados(n)).join(" "));
  await esperar(2500);
  for (const [quem, de] of [["P1", "P2"], ["P1", "P3"], ["P2", "P1"], ["P2", "P3"], ["P3", "P1"], ["P3", "P2"]]) {
    const voz = await variacao(quem, de, "audio", 2000);
    const cam = await variacao(quem, de, "cam", 1000);
    checar(`${quem} ouve o microfone e vê a câmera de ${de}`, voz.energia > 0 && cam.quadros > 0, `energia ${voz.energia}, ${cam.quadros} quadros de câmera em 1 s`);
  }
  return resultados;
};

window.depurar = async () => {
  const d = {};
  for (const [n, s] of Object.entries(sessoes)) for (const [id, p] of s.pares) {
    d[n + "→" + id] = { estado: p.pc.connectionState, sinal: p.pc.signalingState, ofertante: p.ofertante,
      tx: p.pc.getTransceivers().map((t) => `${t.mid}:${t.currentDirection}:${t.sender.track ? t.sender.track.kind : "-"}:${t.receiver.track.muted ? "mudo" : "ok"}`).join(" "),
      ehMesmoT: p.t?.audio === p.pc.getTransceivers()[0] };
    const st = await p.pc.getStats();
    d[n + "→" + id].stats = [];
    d[n + "→" + id].ice = p.pc.iceConnectionState + " criado" + (p.criadoEm ? Math.round((performance.now() - p.criadoEm) / 1000) + "s" : "?");
    st.forEach((s) => { if (s.type === "candidate-pair" && s.nominated) d[n + "→" + id].stats.push(`par ${s.state} env${s.bytesSent} rec${s.bytesReceived} req${s.requestsSent}/${s.responsesReceived} ultimo${Math.round(performance.now() - (s.lastPacketReceivedTimestamp || 0))}ms`); });
    st.forEach((s) => { if (s.type === "inbound-rtp" || s.type === "outbound-rtp") d[n + "→" + id].stats.push(`${s.type} mid${s.mid} ${s.kind} ssrc${s.ssrc} pk${s.packetsReceived ?? s.packetsSent} fr${s.framesDecoded ?? s.framesEncoded ?? ""} e${s.totalAudioEnergy ?? ""}`); });
    const r = await p.t.audio.receiver.getStats(); d[n + "→" + id].rxAudio = []; r.forEach((s) => { if (s.type === "inbound-rtp") d[n + "→" + id].rxAudio.push(`mid${s.mid} pk${s.packetsReceived} e${s.totalAudioEnergy}`); });
  }
  return JSON.stringify(d, null, 1);
};

// passo 2 (precisa de gesto do usuário): P1 compartilha a tela com áudio em 1080p 60
window.etapaCompartilhar = async () => {
  await window.tocarSom();
  const r = await sessoes.P1.compartilharTela({ audio: true, qualidade: "fluidez", estaAba: true });
  checar("P1 compartilhou a tela com áudio (getDisplayMedia)", r.ok && r.comAudio, `superfície ${r.superficie}, áudio ${r.comAudio ? "sim" : "não"}${r.aviso ? ", aviso: " + r.aviso : ""}`);
  const cfg = sessoes.P1.local.telaVideo?.getSettings() || {};
  checar("Captura pedida em 1080p a 60 FPS", cfg.frameRate >= 59 && cfg.height >= 1080, `${cfg.width}×${cfg.height} @ ${cfg.frameRate} FPS (o tamanho é o da aba de teste)`);
  return resultados;
};

window.etapaTransmissao = async () => {
  await esperar(6000);
  for (const quem of ["P2", "P3"]) {
    const v = await variacao(quem, "P1", "telaVideo", 3000);
    const s = await variacao(quem, "P1", "telaAudio", 2000);
    checar(`${quem} recebe a tela de P1`, v.quadros > 0, `${v.largura}×${v.altura}, ${v.fps ?? "?"} FPS, ${v.quadros} quadros em 3 s`);
    checar(`${quem} ouve o áudio da transmissão de P1`, s.energia > 0, `energia ${s.energia}`);
  }
  // o que P1 está mandando de verdade (o WebRTC ajusta à conexão)
  let enviado = [];
  for (const par of sessoes.P1.pares.values()) {
    const st = await par.t.telaVideo.sender.getStats();
    st.forEach((s) => { if (s.type === "outbound-rtp" && s.frameWidth) enviado.push(`${s.frameWidth}×${s.frameHeight} @ ${Math.round(s.framesPerSecond || 0)} FPS, limite ${(par.t.telaVideo.sender.getParameters().encodings[0].maxBitrate / 1e6).toFixed(1)} Mbps`); });
  }
  checar("P1 envia a transmissão para as duas pessoas", enviado.length === 2, enviado.join(" | "));
  return resultados;
};

// passo 3: microfone e áudio da transmissão são independentes
window.etapaIndependencia = async () => {
  sessoes.P1.alternarMicrofone();   // silencia só o microfone
  await esperar(1500);
  for (const quem of ["P2", "P3"]) {
    const voz = await variacao(quem, "P1", "audio", 2500);
    const som = await variacao(quem, "P1", "telaAudio", 2500);
    checar(`Microfone de P1 mudo, mas ${quem} continua ouvindo o jogo`, voz.energia === 0 && som.energia > 0, `voz ${voz.energia}, transmissão ${som.energia}`);
  }
  sessoes.P1.alternarMicrofone();
  sessoes.P1.alternarAudioTela();   // pausa só o áudio da transmissão
  await esperar(1500);
  const voz = await variacao("P2", "P1", "audio", 2500);
  const som = await variacao("P2", "P1", "telaAudio", 2500);
  const vid = await variacao("P2", "P1", "telaVideo", 1000);
  checar("Áudio da transmissão pausado: vídeo e voz continuam", som.energia === 0 && voz.energia > 0 && vid.quadros > 0, `transmissão ${som.energia}, voz ${voz.energia}, ${vid.quadros} quadros`);
  sessoes.P1.alternarAudioTela();
  // sem duplicação: quem compartilha não toca o próprio som de volta e cada som chega 1 vez por pessoa
  const faixasSom = [...sessoes.P2.pares.values()].map((p) => p.t.telaAudio.receiver.track.id);
  checar("Sem duplicação: 1 faixa de transmissão por pessoa, separada da voz", new Set(faixasSom).size === faixasSom.length && [...sessoes.P2.pares.values()].every((p) => p.t.audio.receiver.track.id !== p.t.telaAudio.receiver.track.id), `${faixasSom.length} faixas de transmissão em P2`);
  checar("Cancelamento de eco ligado no microfone; transmissão sem filtros de voz",
    sessoes.P1.local.audio.getSettings().echoCancellation === true && sessoes.P1.local.telaAudio.getSettings().echoCancellation !== true,
    `microfone echoCancellation=${sessoes.P1.local.audio.getSettings().echoCancellation}, transmissão=${sessoes.P1.local.telaAudio.getSettings().echoCancellation}`);
  return resultados;
};

// passo 3b: janela de jogo (sem som) + "Adicionar o som do PC" (segunda captura, só o áudio)
window.etapaSomDoPc = async () => {
  await sessoes.P1.pararTela();
  const r = await sessoes.P1.compartilharTela({ audio: false, qualidade: "fluidez", estaAba: true });
  await esperar(2500);
  const antes = await variacao("P2", "P1", "telaAudio", 2000);
  checar("Tela compartilhada sem som: nada chega no canal de transmissão", r.ok && !r.comAudio && antes.energia === 0, `energia ${antes.energia}`);
  const s = await sessoes.P1.adicionarSomDoPc({ estaAba: true });
  checar("Som do PC adicionado com uma segunda captura", s.ok && Boolean(sessoes.P1.local.telaAudio), JSON.stringify(s));
  await esperar(2500);
  for (const quem of ["P2", "P3"]) {
    const v = await variacao(quem, "P1", "telaVideo", 2000), a = await variacao(quem, "P1", "telaAudio", 2000);
    checar(`${quem} recebe a imagem da tela + o som do PC`, v.quadros > 0 && a.energia > 0, `${v.quadros} quadros, energia ${a.energia}`);
  }
  return resultados;
};

// passo 3c: o canal do Supabase cai (ex.: login venceu com a aba em segundo plano).
// A presença some, mas a conversa continua pela conexão direta e ninguém é derrubado.
window.etapaCanalCai = async () => {
  canalCaido.add("P1");
  await esperar(60000);   // bem mais que os 45 s do "ficou sozinho" e as 8 conferências de saída
  checar("Canal caiu 60 s: P1 continua conectado direto com P2 e P3", conectados("P1") === 2 && sessoes.P1.conectados().length === 2 && !eventosDe.P2.saiu.includes("P1"),
    `P1 vê ${sessoes.P1.presentes.length} na presença, ${sessoes.P1.conectados().length} na conexão direta`);
  const voz = await variacao("P2", "P1", "audio", 2000);
  checar("Com o canal caído, P2 continua ouvindo P1", voz.energia > 0, `energia ${voz.energia}`);
  canalCaido.delete("P1");
  await esperar(3000);
  checar("Canal voltou: P1 vê todo mundo de novo na presença", sessoes.P1.presentes.length === 2, `${sessoes.P1.presentes.length} na presença`);
  return resultados;
};

// passo 4: alguém sai e volta no meio da transmissão
window.etapaSaiEntra = async () => {
  await sessoes.P3.desligar();
  await ate(() => conectados("P1") === 1 && conectados("P2") === 1, 8000, "P3 saiu");
  checar("P3 saiu: P1 e P2 continuam conectados", eventosDe.P1.saiu.includes("P3") && eventosDe.P2.saiu.includes("P3"));
  await criar("P3");
  await ate(() => conectados("P3") === 2 && conectados("P1") === 2, 20000, "P3 voltou");
  await esperar(4000);
  const v = await variacao("P3", "P1", "telaVideo", 2000), s = await variacao("P3", "P1", "telaAudio", 2000);
  checar("P3 entrou de novo no meio da transmissão e já recebe tela + áudio", v.quadros > 0 && s.energia > 0, `${v.quadros} quadros, energia ${s.energia}`);
  await sessoes.P1.pararTela();
  await esperar(2500);
  const depois = await variacao("P2", "P1", "telaVideo", 1500);
  checar("P1 parou de compartilhar: a tela para de chegar", depois.quadros === 0, `${depois.quadros} quadros`);
  const erros = Object.entries(eventosDe).flatMap(([n, e]) => e.erros.map((x) => n + ": " + x));
  checar("Nenhum erro de conexão", erros.length === 0, erros.join(" | "));
  for (const s of Object.values(sessoes)) s.encerrarLocal(null);
  return resultados;
};
