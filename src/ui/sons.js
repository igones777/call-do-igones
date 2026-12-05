// =====================================================================
//  SONS — gerados na hora com Web Audio (sem arquivos de áudio).
//  O navegador só libera som depois do primeiro clique na página.
// =====================================================================
let ctx = null;
const contexto = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());
addEventListener("pointerdown", () => { try { contexto().resume(); } catch {} }, { once: true });

const CHAVE = "cdi.sons";
export const sonsLigados = () => localStorage.getItem(CHAVE) !== "0";
export const ligarSons = (ligado) => localStorage.setItem(CHAVE, ligado ? "1" : "0");

function nota(freq, inicio, duracao, volume = 0.12, tipo = "sine") {
  const c = contexto(), o = c.createOscillator(), g = c.createGain();
  o.type = tipo; o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime + inicio);
  g.gain.linearRampToValueAtTime(volume, c.currentTime + inicio + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + inicio + duracao);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + inicio); o.stop(c.currentTime + inicio + duracao + 0.05);
}

export function tocar(tipo) {
  if (!sonsLigados()) return;
  try {
    if (contexto().state !== "running") return;
    if (tipo === "mensagem") { nota(880, 0, 0.12, 0.08); nota(1320, 0.07, 0.18, 0.07); }
    else if (tipo === "notificacao") { nota(660, 0, 0.14, 0.09); nota(990, 0.1, 0.22, 0.08); }
    else if (tipo === "entrou") { nota(523, 0, 0.12, 0.08); nota(784, 0.09, 0.2, 0.08); }
    else if (tipo === "saiu") { nota(784, 0, 0.12, 0.08); nota(523, 0.09, 0.22, 0.08); }
  } catch {}
}

/** Toque de chamada (repete até parar). Devolve a função que para. */
export function tocarChamando(recebendo = true) {
  if (!sonsLigados()) return () => {};
  let ativo = true;
  const ciclo = () => {
    if (!ativo) return;
    try {
      if (contexto().state === "running") {
        if (recebendo) { nota(784, 0, 0.25, 0.1, "triangle"); nota(988, 0.28, 0.25, 0.1, "triangle"); nota(784, 0.56, 0.25, 0.1, "triangle"); }
        else { nota(440, 0, 0.9, 0.05); nota(480, 0, 0.9, 0.05); }
      }
    } catch {}
    setTimeout(ciclo, recebendo ? 1800 : 3000);
  };
  ciclo();
  return () => { ativo = false; };
}
