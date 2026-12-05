// =====================================================================
//  CONVERSA PRIVADA — mensagens em tempo real, histórico, imagens,
//  emojis, "digitando…" e não lidas. Botões de ligar no topo.
// =====================================================================
import { icone, escapar, toast, pintarIcones } from "../../ui/ui.js";
import { avatarHtml, nomeDe, TEXTO_STATUS, hora, diaLegivel } from "../../ui/avatar.js";
import { carregarMensagens, enviarTexto, enviarImagem, linksDasImagens, marcarComoLida, canalDigitando, LIMITE_TEXTO } from "../../services/conversas.js";
import { EMOJIS } from "./emojis.js";

let el, app, ligado = false;
let atual = null;  // { id, outro, mensagens: Map, temMais, digitando, timer }

const $e = (s) => el.querySelector(s);

function cabecalho(c) {
  const st = app.statusDe(c.perfil_id);
  return `<div class="cab cabConversa">
    <button class="icBtn abrirMenu" aria-label="Abrir menu">${icone("menu", 20)}</button>
    ${avatarHtml(c, { tam: 30, status: st })}
    <span class="quemConversa"><b>${escapar(nomeDe(c))}</b><small class="${st}">@${escapar(c.nick)} · ${TEXTO_STATUS[st]}</small></span>
    <span class="espaco"></span>
    ${c.amigos ? `<button class="icBtn" data-ligar="voz" title="Chamada de voz" aria-label="Iniciar chamada de voz">${icone("fone", 20)}</button>
    <button class="icBtn" data-ligar="video" title="Chamada de vídeo" aria-label="Iniciar chamada de vídeo">${icone("video", 20)}</button>` : ""}
  </div>`;
}

function estrutura(c) {
  return cabecalho(c) + `
  <div class="corpoConversa">
    <div class="rolagemMsgs" id="rolagem">
      <div class="inicioConversa">
        ${avatarHtml(c, { tam: 76 })}
        <h2>${escapar(nomeDe(c))}</h2>
        <p>Este é o começo da sua conversa com <b>@${escapar(c.nick)}</b>. As mensagens ficam salvas e só vocês dois podem ver.</p>
      </div>
      <div class="carregandoTela pequeno" id="carregandoMsgs">Carregando mensagens…</div>
      <button class="btn sec pequeno maisAntigas" id="maisAntigas" hidden>Carregar mensagens anteriores</button>
      <div id="listaMsgs" class="listaMsgs" aria-live="polite"></div>
    </div>
    <div class="digitando" id="digitando" hidden><span class="pontinhos"><i></i><i></i><i></i></span><span></span></div>
    ${c.amigos ? `
    <form class="caixaMsg" id="formMsg" novalidate>
      <button type="button" class="icBtn" id="botaoAnexo" title="Enviar imagem" aria-label="Enviar imagem">${icone("imagem", 20)}</button>
      <input type="file" id="arquivoMsg" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
      <textarea id="campoMsg" rows="1" maxlength="${LIMITE_TEXTO}" placeholder="Conversar com @${escapar(c.nick)}" aria-label="Mensagem"></textarea>
      <button type="button" class="icBtn" id="botaoEmoji" title="Emojis" aria-label="Escolher emoji" aria-expanded="false">${icone("emoji", 20)}</button>
      <button type="submit" class="icBtn enviarMsg" id="botaoEnviar" title="Enviar (Enter)" aria-label="Enviar mensagem">${icone("enviar", 19)}</button>
      <div class="paletaEmoji" id="paletaEmoji" hidden>${EMOJIS.map((x) => `<button type="button" data-emoji="${x}">${x}</button>`).join("")}</div>
    </form>` : `<div class="avisoNaoAmigo">${icone("cadeado", 18)}Vocês não são mais amigos. O histórico continua aqui, mas não dá para enviar mensagens.</div>`}
  </div>`;
}

// ---------- desenhar mensagens ----------
function htmlMensagem(m, anterior) {
  const autor = m.autor_id === app.usuario.id ? app.perfil : atual.outro;
  const junto = anterior && anterior.autor_id === m.autor_id && new Date(m.criado_em) - new Date(anterior.criado_em) < 5 * 60000
    && new Date(m.criado_em).toDateString() === new Date(anterior.criado_em).toDateString();
  const dia = !anterior || new Date(m.criado_em).toDateString() !== new Date(anterior.criado_em).toDateString()
    ? `<div class="divisorDia"><span>${diaLegivel(m.criado_em)}</span></div>` : "";
  const conteudo = (m.texto ? `<div class="textoMsg">${escapar(m.texto)}</div>` : "")
    + (m.imagem ? `<button class="imagemMsg" data-caminho="${escapar(m.imagem)}" aria-label="Abrir imagem"><span class="carregandoImg"></span></button>` : "");
  return dia + `<div class="msg ${junto ? "junto" : ""} ${m.pendente ? "pendente" : ""}" data-id="${m.id}">
    ${junto ? `<span class="horaLado">${hora(m.criado_em)}</span>` : avatarHtml(autor, { tam: 40 })}
    <div class="corpoMsg">
      ${junto ? "" : `<div class="autorMsg"><b>${escapar(nomeDe(autor))}</b><time datetime="${m.criado_em}">${diaLegivel(m.criado_em) === "Hoje" ? "Hoje às " + hora(m.criado_em) : diaLegivel(m.criado_em) + " " + hora(m.criado_em)}</time></div>`}
      ${conteudo}
    </div>
  </div>`;
}

function desenharLista(manterPosicao = false) {
  const rol = $e("#rolagem");
  const perto = rol.scrollHeight - rol.scrollTop - rol.clientHeight < 120;
  const alturaAntes = rol.scrollHeight, topoAntes = rol.scrollTop;
  const lista = [...atual.mensagens.values()].sort((a, b) => new Date(a.criado_em) - new Date(b.criado_em));
  $e("#listaMsgs").innerHTML = lista.map((m, i) => htmlMensagem(m, lista[i - 1])).join("");
  $e("#maisAntigas").hidden = !atual.temMais;
  carregarImagens();
  if (manterPosicao) rol.scrollTop = topoAntes + (rol.scrollHeight - alturaAntes);
  else if (perto || atual.primeira) { rol.scrollTop = rol.scrollHeight; atual.primeira = false; }
}

async function carregarImagens() {
  const botoes = [...el.querySelectorAll(".imagemMsg:not([data-ok])")];
  if (!botoes.length) return;
  try {
    const links = await linksDasImagens(botoes.map((b) => b.dataset.caminho));
    for (const b of botoes) {
      const url = links.get(b.dataset.caminho);
      if (!url) continue;
      b.dataset.ok = "1";
      const img = new Image();
      img.alt = "Imagem enviada"; img.src = url; img.loading = "lazy";
      img.onload = () => { const rol = $e("#rolagem"); const perto = rol.scrollHeight - rol.scrollTop - rol.clientHeight < 400; b.replaceChildren(img); if (perto) rol.scrollTop = rol.scrollHeight; };
    }
  } catch { /* sem permissão ou offline: fica o espaço reservado */ }
}

function adicionar(msg) {
  if (!atual || msg.conversa_id !== atual.id) return;
  // substitui a versão "enviando…" pela confirmada
  for (const [k, m] of atual.mensagens) if (m.pendente && m.texto === msg.texto && m.autor_id === msg.autor_id && !m.imagem) { atual.mensagens.delete(k); break; }
  atual.mensagens.set(msg.id, msg);
  if (msg.autor_id !== app.usuario.id) esconderDigitando();
  desenharLista();
  if (document.hasFocus() && msg.autor_id !== app.usuario.id) marcarComoLida(atual.id).then(() => app.recarregarConversas()).catch(() => {});
}

// ---------- digitando ----------
function mostrarDigitando() {
  const d = $e("#digitando");
  if (!d) return;
  d.querySelector("span:last-child").textContent = nomeDe(atual.outro) + " está digitando…";
  d.hidden = false;
  clearTimeout(atual.timer);
  atual.timer = setTimeout(esconderDigitando, 3500);
}
function esconderDigitando() { const d = $e("#digitando"); if (d) d.hidden = true; }

// ---------- enviar ----------
async function enviar() {
  const campo = $e("#campoMsg");
  const texto = campo.value.trim();
  if (!texto) return;
  campo.value = ""; ajustarAltura(campo);
  const temp = "tmp-" + Date.now();
  atual.mensagens.set(temp, { id: temp, conversa_id: atual.id, autor_id: app.usuario.id, texto, criado_em: new Date().toISOString(), pendente: true });
  desenharLista(); $e("#rolagem").scrollTop = 1e9;
  try {
    const m = await enviarTexto(atual.id, texto);
    if (atual.mensagens.has(temp)) atual.mensagens.delete(temp);
    if (m) atual.mensagens.set(m.id, m);
    desenharLista();
  } catch (e) {
    atual.mensagens.delete(temp); desenharLista();
    campo.value = texto; ajustarAltura(campo);
    toast(e.message, "erro", 5000);
  }
}
async function mandarImagem(arquivo) {
  if (!arquivo) return;
  const b = $e("#botaoAnexo");
  b.classList.add("carregando"); b.disabled = true;
  try { const m = await enviarImagem(atual.id, arquivo); atual.mensagens.set(m.id, m); desenharLista(); $e("#rolagem").scrollTop = 1e9; }
  catch (e) { toast(e.message, "erro", 5000); }
  finally { b.classList.remove("carregando"); b.disabled = false; }
}
function ajustarAltura(t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 180) + "px"; }

// ---------- visualizador de imagem em tela cheia ----------
function abrirImagem(src) {
  const v = document.createElement("div");
  v.className = "visualizador";
  v.innerHTML = `<button class="icBtn fecharVis" aria-label="Fechar">${icone("fechar", 24)}</button><img alt="Imagem da conversa"><a class="btn sec pequeno abrirOriginal" target="_blank" rel="noopener">Abrir original</a>`;
  v.querySelector("img").src = src; v.querySelector("a").href = src;
  const fechar = () => { v.remove(); removeEventListener("keydown", tecla); };
  const tecla = (e) => { if (e.key === "Escape") fechar(); };
  v.addEventListener("click", (e) => { if (e.target === v || e.target.closest(".fecharVis")) fechar(); });
  addEventListener("keydown", tecla);
  document.body.appendChild(v);
}

function ligarEventos() {
  el.addEventListener("submit", (e) => { if (e.target.id === "formMsg") { e.preventDefault(); enviar(); } });
  el.addEventListener("keydown", (e) => {
    if (e.target.id === "campoMsg" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); }
  });
  el.addEventListener("input", (e) => { if (e.target.id === "campoMsg") { ajustarAltura(e.target); if (e.target.value.trim()) atual?.canal?.avisar(); } });
  el.addEventListener("paste", (e) => {
    const arq = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
    if (arq && e.target.id === "campoMsg") { e.preventDefault(); mandarImagem(arq); }
  });
  el.addEventListener("dragover", (e) => { if ($e("#formMsg")) { e.preventDefault(); el.classList.add("soltando"); } });
  el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("soltando"); });
  el.addEventListener("drop", (e) => {
    el.classList.remove("soltando");
    const arq = [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith("image/"));
    if (arq && $e("#formMsg")) { e.preventDefault(); mandarImagem(arq); }
  });
  el.addEventListener("change", (e) => { if (e.target.id === "arquivoMsg") { mandarImagem(e.target.files[0]); e.target.value = ""; } });
  el.addEventListener("click", async (e) => {
    const t = e.target;
    if (t.closest("#botaoAnexo")) return $e("#arquivoMsg").click();
    if (t.closest("#botaoEmoji")) { const p = $e("#paletaEmoji"); p.hidden = !p.hidden; t.closest("#botaoEmoji").setAttribute("aria-expanded", String(!p.hidden)); return; }
    const em = t.closest("[data-emoji]");
    if (em) {
      const c = $e("#campoMsg"), i = c.selectionStart ?? c.value.length;
      c.value = c.value.slice(0, i) + em.dataset.emoji + c.value.slice(c.selectionEnd ?? i);
      c.focus(); c.setSelectionRange(i + em.dataset.emoji.length, i + em.dataset.emoji.length);
      return;
    }
    if (!t.closest("#paletaEmoji") && $e("#paletaEmoji")) $e("#paletaEmoji").hidden = true;
    const img = t.closest(".imagemMsg img");
    if (img) return abrirImagem(img.src);
    const lig = t.closest("[data-ligar]");
    if (lig) return app.ligarNaConversa(atual.id, lig.dataset.ligar);
    if (t.closest("#maisAntigas")) {
      const b = $e("#maisAntigas"); b.classList.add("carregando");
      try {
        const maisVelha = [...atual.mensagens.values()].filter((m) => !m.pendente).sort((a, b) => new Date(a.criado_em) - new Date(b.criado_em))[0];
        const r = await carregarMensagens(atual.id, maisVelha?.criado_em);
        for (const m of r.mensagens) atual.mensagens.set(m.id, m);
        atual.temMais = r.temMais;
        desenharLista(true);
      } catch (erro) { toast(erro.message, "erro"); }
      finally { b.classList.remove("carregando"); }
    }
  });
  app.ouvir("mensagem", adicionar);
  app.ouvir("presenca", () => { if (atual && app.vista === "conversa") { const c = app.conversas.find((x) => x.conversa_id === atual.id); if (c) el.querySelector(".cabConversa").outerHTML = cabecalho(c); } });
  app.ouvir("conversas", () => {
    if (!atual || app.vista !== "conversa") return;
    const c = app.conversas.find((x) => x.conversa_id === atual.id);
    if (c && c.amigos !== atual.amigos) mostrar(el, app, atual.id, true);  // amizade mudou: troca a caixa de texto
  });
  addEventListener("focus", () => { if (atual && app.vista === "conversa") marcarComoLida(atual.id).then(() => app.recarregarConversas()).catch(() => {}); });
}

export function fechar() {
  atual?.canal?.sair();
  clearTimeout(atual?.timer);
  atual = null;
}

export async function mostrar(elemento, contexto, conversaId, forcar = false) {
  el = elemento; app = contexto;
  if (!ligado) { ligarEventos(); ligado = true; }
  if (atual?.id === conversaId && !forcar) return;
  fechar();
  const c = app.conversas.find((x) => x.conversa_id === conversaId);
  if (!c) {
    el.innerHTML = `<div class="cab"><button class="icBtn abrirMenu" aria-label="Abrir menu">${icone("menu", 20)}</button>Conversa</div><div class="conteudo">${'<div class="vazioGrande">' + icone("mensagem", 42) + "<h3>Conversa não encontrada</h3><p>Ela pode ter sido removida ou você não participa dela.</p></div>"}</div>`;
    return;
  }
  atual = { id: conversaId, outro: { ...c, id: c.perfil_id }, amigos: c.amigos, mensagens: new Map(), temMais: false, primeira: true };
  el.innerHTML = estrutura(c);
  pintarIcones(el);
  atual.canal = canalDigitando(conversaId, app.usuario.id, mostrarDigitando);
  try {
    const r = await carregarMensagens(conversaId);
    if (atual?.id !== conversaId) return;
    for (const m of r.mensagens) atual.mensagens.set(m.id, m);
    atual.temMais = r.temMais;
    $e("#carregandoMsgs").remove();
    desenharLista();
    await marcarComoLida(conversaId);
    app.recarregarConversas(); app.recarregarNotificacoes();
  } catch (e) { const l = $e("#carregandoMsgs"); if (l) l.textContent = e.message; }
  if (matchMedia("(hover: hover)").matches) $e("#campoMsg")?.focus();
}
