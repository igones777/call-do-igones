// =====================================================================
//  UTILITÁRIOS DE INTERFACE — mensagens, botões com "carregando",
//  mostrar senha, medidor de força, ícones e aviso de configuração.
// =====================================================================
import { configurado } from "../lib/supabase.js";
import { forcaSenha } from "../services/auth.js";

export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);

// ícones em SVG (traço), usados nos botões e campos
const ICONES = {
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  olhoFechado: '<path d="M9.9 4.2A9.6 9.6 0 0 1 12 4c6.5 0 10 8 10 8a17 17 0 0 1-2.2 3.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 8 10 8c1.8 0 3.4-.5 4.8-1.3M14.1 14.1a3 3 0 0 1-4.2-4.2M2 2l20 20"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  alerta: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  email: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  cadeado: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  fone: '<path d="M3 14v-2a9 9 0 0 1 18 0v2"/><path d="M21 16a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2zM3 16a2 2 0 0 0 2 2h1v-6H5a2 2 0 0 0-2 2z"/>',
  mensagem: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  amigos: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  escudo: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  dispositivos: '<rect x="2" y="4" width="14" height="11" rx="2"/><path d="M6 19h6M9 15v4"/><rect x="17" y="8" width="5" height="12" rx="1"/>',
  lapis: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
};
export const icone = (nome, tam = 20) =>
  `<svg width="${tam}" height="${tam}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome] || ""}</svg>`;
export const pintarIcones = (raiz = document) =>
  raiz.querySelectorAll("i[data-ic]").forEach((el) => { el.outerHTML = icone(el.dataset.ic, Number(el.dataset.tam) || 20); });

export const escapar = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ---------- caixa de mensagem dentro dos formulários ----------
export function mensagem(el, texto, tipo = "erro") {
  if (!texto) { el.hidden = true; el.textContent = ""; return; }
  el.hidden = false;
  el.className = "mensagem " + tipo;
  el.innerHTML = icone(tipo === "ok" ? "check" : tipo === "info" ? "email" : "alerta", 18) + "<span></span>";
  el.querySelector("span").textContent = texto;
  el.classList.remove("treme"); void el.offsetWidth; if (tipo === "erro") el.classList.add("treme");
}

// ---------- botão com estado "carregando" ----------
export async function comCarregando(botao, tarefa) {
  if (botao.disabled) return;
  botao.disabled = true;
  botao.classList.add("carregando");
  try { return await tarefa(); }
  finally { botao.disabled = false; botao.classList.remove("carregando"); }
}

// ---------- mostrar/ocultar senha ----------
export function ligarMostrarSenha(raiz = document) {
  raiz.querySelectorAll("[data-mostrar]").forEach((b) => {
    const campo = document.getElementById(b.dataset.mostrar);
    const pintar = () => { b.innerHTML = icone(campo.type === "password" ? "olho" : "olhoFechado", 18); b.setAttribute("aria-label", campo.type === "password" ? "Mostrar senha" : "Ocultar senha"); };
    b.addEventListener("click", () => { campo.type = campo.type === "password" ? "text" : "password"; pintar(); campo.focus(); });
    pintar();
  });
}

// ---------- medidor de força da senha ----------
export function ligarForcaSenha(campo, medidor) {
  const NIVEIS = [["", ""], ["fraca", "Senha fraca"], ["media", "Senha média"], ["forte", "Senha forte"]];
  campo.addEventListener("input", () => {
    const n = forcaSenha(campo.value);
    medidor.dataset.nivel = NIVEIS[n][0];
    medidor.querySelector("span").textContent = NIVEIS[n][1];
  });
}

// ---------- contagem regressiva em botões de reenviar ----------
export function esperarParaReenviar(botao, segundos = 60) {
  const original = botao.dataset.texto || botao.textContent;
  botao.dataset.texto = original;
  botao.disabled = true;
  let s = segundos;
  const tic = () => {
    if (s <= 0) { botao.disabled = false; botao.textContent = original; return; }
    botao.textContent = original + " (" + s-- + "s)";
    setTimeout(tic, 1000);
  };
  tic();
}

// ---------- aviso quando o .env não foi preenchido ----------
export function avisoSeNaoConfigurado() {
  if (configurado) return false;
  const aviso = document.createElement("div");
  aviso.className = "avisoConfig";
  aviso.innerHTML = icone("alerta", 18) + "<span><b>Backend não configurado.</b> Crie o arquivo <code>.env</code> com as chaves do Supabase (veja o <code>LEIA-ME.md</code>) e reinicie o <code>npm run dev</code>.</span>";
  document.body.prepend(aviso);
  return true;
}

// lê parâmetros do endereço (?token_hash=...&type=...)
export const parametro = (nome) => new URLSearchParams(location.search).get(nome);
