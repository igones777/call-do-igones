// =====================================================================
//  UTILITÁRIOS DE INTERFACE — mensagens, botões com "carregando",
//  mostrar senha, medidor de força, ícones e aviso de configuração.
// =====================================================================
import { configurado, problemaConfig } from "../lib/supabase.js";
import { forcaSenha } from "../services/auth.js";

export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);

// ícones em SVG (traço), usados nos botões e campos
const ICONES = {
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  olhoFechado: '<path d="M9.9 4.2A9.6 9.6 0 0 1 12 4c6.5 0 10 8 10 8a17 17 0 0 1-2.2 3.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 8 10 8c1.8 0 3.4-.5 4.8-1.3M14.1 14.1a3 3 0 0 1-4.2-4.2M2 2l20 20"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  baixar: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  teclado: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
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
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3.5"/>',
  lixo: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  copiar: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  video: '<path d="m22 8-6 4 6 4V8Z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  tela: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M9 10l3-3 3 3M12 7v6"/>',
  sino: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  addAmigo: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  raio: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  chave: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  id: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="12" r="2.5"/><path d="M14 10h4M14 14h3"/>',
  estrela: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  seta: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5"/>',
  desligar: '<path d="M10.7 13.3a16 16 0 0 0 3.4 2.6l1.3-1.3a2 2 0 0 1 2.1-.4 12 12 0 0 0 2.8.7 2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 4.2 2 2 0 0 1 5.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.4 2.1L9.1 9.9"/><path d="M22 2 2 22"/>',
  brilho: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  emoji: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
  imagem: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  enviar: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/>',
  telaCheia: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  mudo: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>',
  micOff: '<path d="M2 2l20 20M9 9v1a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7"/><path d="M17 16.9A7 7 0 0 1 5 10M19 10a7 7 0 0 1-.1 1.2M12 17v5"/>',
  videoOff: '<path d="M2 2l20 20M10.7 5H14a2 2 0 0 1 2 2v3.3l1 1L22 8v8M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h1"/>',
  voltar: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  fechar: '<path d="M18 6 6 18M6 6l12 12"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  addPessoa: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  ajustes: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  telaParar: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M9 7l6 6M15 7l-6 6"/>',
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
  aviso.innerHTML = icone("alerta", 18) + "<span><b>Supabase não conectado.</b> <span></span></span>";
  aviso.querySelector("span span").textContent = problemaConfig;
  document.body.prepend(aviso);
  return true;
}

// lê parâmetros do endereço (?token_hash=...&type=...)
export const parametro = (nome) => new URLSearchParams(location.search).get(nome);

// ---------- avisos flutuantes (toast) ----------
export function toast(texto, tipo = "ok", ms = 3200) {
  let pilha = document.querySelector(".toasts");
  if (!pilha) { pilha = document.createElement("div"); pilha.className = "toasts"; pilha.setAttribute("role", "status"); document.body.appendChild(pilha); }
  const t = document.createElement("div");
  t.className = "toast " + tipo;
  t.innerHTML = icone(tipo === "ok" ? "check" : tipo === "erro" ? "alerta" : "sino", 18) + "<span></span>";
  t.querySelector("span").textContent = texto;
  pilha.appendChild(t);
  setTimeout(() => { t.classList.add("some"); setTimeout(() => t.remove(), 300); }, ms);
}

// ---------- transição suave entre páginas ----------
// Ao clicar num link interno (.html), a página some com fade antes de trocar.
export function ligarTransicoes() {
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank") return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/\.html$/.test(url.pathname) || (url.pathname === location.pathname && url.hash)) return;
    e.preventDefault();
    document.body.classList.add("saindo");
    setTimeout(() => { location.href = url.href; }, 170);
  });
  // ao voltar pelo botão "voltar" do navegador, a página não pode ficar apagada
  addEventListener("pageshow", () => document.body.classList.remove("saindo"));
}

// ---------- sai com transição (para redirecionamentos feitos pelo código) ----------
export function irPara(pagina) {
  document.body.classList.add("saindo");
  setTimeout(() => location.replace(pagina), 170);
}

// ---------- revela elementos ao rolar a página ----------
export function revelarAoRolar(seletor = ".revelar") {
  const els = document.querySelectorAll(seletor);
  if (!("IntersectionObserver" in window)) { els.forEach((el) => el.classList.add("visivel")); return; }
  const obs = new IntersectionObserver((itens) => itens.forEach((i) => { if (i.isIntersecting) { i.target.classList.add("visivel"); obs.unobserve(i.target); } }), { threshold: .12 });
  els.forEach((el) => obs.observe(el));
}

// ---------- luz que segue o cursor ----------
// Atualiza --mx/--my na página (holofote do fundo) e em cada elemento
// .holofote (brilho da borda dos cards). Só em telas com mouse.
export function ligarHolofote() {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const raiz = document.documentElement;
  let pendente = null;
  addEventListener("pointermove", (e) => {
    pendente = e;
    if (pendente.agendado) return;
    requestAnimationFrame(() => {
      const ev = pendente;
      raiz.style.setProperty("--mx", ev.clientX + "px");
      raiz.style.setProperty("--my", ev.clientY + "px");
      raiz.classList.add("comCursor");
      const card = ev.target.closest?.(".holofote");
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--cx", ev.clientX - r.left + "px");
        card.style.setProperty("--cy", ev.clientY - r.top + "px");
      }
    });
  }, { passive: true });
}

// ---------- onda de clique nos botões (feedback visual) ----------
export function ligarCliques() {
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest(".btn");
    if (!b || b.disabled || b.classList.contains("carregando")) return;
    const r = b.getBoundingClientRect(), tam = Math.max(r.width, r.height) * 2;
    const onda = document.createElement("span");
    onda.className = "onda";
    onda.style.cssText = `width:${tam}px;height:${tam}px;left:${e.clientX - r.left - tam / 2}px;top:${e.clientY - r.top - tam / 2}px`;
    b.appendChild(onda);
    setTimeout(() => onda.remove(), 650);
  }, { passive: true });
}

// ---------- instalar como app (PWA) ----------
// O Chrome/Edge avisa quando o site pode ser instalado; guardamos esse aviso
// e mostramos os botões [data-instalar] só nesse caso.
let pedidoInstalar = null;
const jaInstalado = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const mostrarBotoesInstalar = () => document.querySelectorAll("[data-instalar]").forEach((b) => { b.hidden = !pedidoInstalar || jaInstalado(); });
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); pedidoInstalar = e; mostrarBotoesInstalar(); });
addEventListener("appinstalled", () => { pedidoInstalar = null; mostrarBotoesInstalar(); toast("App instalado! Ele já está no menu Iniciar e pode ser fixado na barra de tarefas.", "ok", 6000); });

export async function instalarApp() {
  if (!pedidoInstalar) return toast("Para instalar, use o Chrome ou o Edge no computador (ícone de instalar na barra de endereço).", "info", 6000);
  pedidoInstalar.prompt();
  await pedidoInstalar.userChoice.catch(() => {});
  pedidoInstalar = null;
  mostrarBotoesInstalar();
}

function ligarInstalacao() {
  mostrarBotoesInstalar();
  document.addEventListener("click", (e) => { if (e.target.closest("[data-instalar]")) instalarApp(); });
  if ("serviceWorker" in navigator && !import.meta.env.DEV) navigator.serviceWorker.register("sw.js").catch(() => {});
}

// ---------- preparação comum de todas as páginas ----------
export function iniciarPagina() {
  pintarIcones();
  ligarTransicoes();
  avisoSeNaoConfigurado();
  ligarHolofote();
  ligarCliques();
  ligarInstalacao();
}
