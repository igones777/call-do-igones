// =====================================================================
//  APP (área logada) — perfil público (foto, nome, bio, identificador),
//  sessão e o menu de módulos. As próximas funcionalidades entram pelo
//  registro em src/app/modulos.js (veja docs/ARQUITETURA.md).
// =====================================================================
import { $, mensagem, comCarregando, iniciarPagina, pintarIcones, icone, escapar, toast, irPara } from "../ui/ui.js";
import { sair } from "../services/auth.js";
import { meuPerfil, atualizarPerfil, enviarFoto, removerFoto, formatarId, nomeVisivel, LIMITES } from "../services/perfis.js";
import { exigirLogin } from "../ui/protecao.js";
import { MODULOS, modulosPorGrupo } from "../app/modulos.js";

iniciarPagina();

const dataLonga = (d) => (d ? new Date(d).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) : "—");
const dataHora = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

// ---------- menu lateral a partir do registro de módulos ----------
function montarMenu() {
  let html = "";
  for (const [grupo, itens] of modulosPorGrupo()) {
    html += `<div class="grupo">${escapar(grupo)}</div>`;
    for (const m of itens) {
      html += m.status === "ativo"
        ? `<button class="canal ${m.id === "conta" ? "ativo" : ""}" data-modulo="${m.id}" aria-current="page">${icone(m.icone, 18)}${escapar(m.nome)}</button>`
        : `<div class="canal bloq" aria-disabled="true" title="${escapar(m.descricao)}">${icone(m.icone, 18)}${escapar(m.nome)}<span class="emBreve">em breve</span></div>`;
    }
  }
  $("#menuModulos").innerHTML = html;
  $("#proximos").innerHTML = MODULOS.filter((m) => m.status === "em-breve")
    .map((m) => `<div>${icone(m.icone, 20)}<b>${escapar(m.nome)}</b>${escapar(m.descricao)}</div>`).join("");
}

// ---------- avatar: foto ou inicial do nome ----------
function pintarAvatar(el, perfil) {
  el.querySelector("img, .inicial")?.remove();
  if (perfil.avatar_url) {
    const img = document.createElement("img");
    img.alt = ""; img.src = perfil.avatar_url; img.referrerPolicy = "no-referrer";
    el.prepend(img);
  } else {
    const s = document.createElement("span");
    s.className = "inicial"; s.textContent = nomeVisivel(perfil).charAt(0).toUpperCase();
    el.prepend(s);
  }
}

(async () => {
  const usuario = await exigirLogin();
  if (!usuario) return;

  let perfil;
  try { perfil = await meuPerfil(usuario.id); }
  catch (erro) {
    // sem perfil não dá para continuar com segurança: mostra o erro de forma clara
    $("#carregando").innerHTML = `<div class="cartao"><div class="estado"><div class="icGrande erro">${icone("alerta", 34)}</div><h1>Não consegui carregar seu perfil</h1><p>${escapar(erro.message)}</p><div class="acoes"><a class="btn" href="app.html">Tentar de novo</a></div></div></div>`;
    return;
  }

  const desenhar = () => {
    const nome = nomeVisivel(perfil);
    pintarAvatar($("#avatar"), perfil);
    pintarAvatar($("#avatarMini"), perfil);
    $("#nome").textContent = $("#nomeMini").textContent = nome;
    $("#nick").textContent = $("#nickMini").textContent = "@" + perfil.nick;
    $("#ola").textContent = "E aí, " + nome + "!";
    $("#idPublico").hidden = !perfil.numero;
    $("#idPublico").textContent = formatarId(perfil.numero);
    $("#identificador").textContent = perfil.numero ? "@" + perfil.nick + " · " + formatarId(perfil.numero) : "@" + perfil.nick;
    const bio = $("#bioTexto");
    bio.textContent = perfil.bio || "Sem bio ainda. Conte algo sobre você abaixo.";
    bio.classList.toggle("vazia", !perfil.bio);
    $("#removerFoto").hidden = !perfil.avatar_url;
    document.title = nome + " · CALL DO IGONES";
  };

  montarMenu();
  desenhar();
  $("#email").textContent = usuario.email;
  $("#verificado").textContent = "✓ Confirmado em " + dataLonga(usuario.email_confirmed_at);
  $("#desde").textContent = dataLonga(perfil.criado_em || usuario.created_at);
  $("#ultimo").textContent = dataHora(usuario.last_sign_in_at);
  $("#uuid").textContent = usuario.id;
  $("#nomeExibicao").value = perfil.nome_exibicao || "";
  $("#bio").value = perfil.bio || "";

  // banco ainda sem a migração 002: avisa e desliga o que depende dela
  if (!perfil.completo) {
    mensagem($("#avisoMigracao"), "Foto de perfil, bio e identificador precisam da migração 002 no Supabase (supabase/migrations/002_perfil_publico.sql). Veja o LEIA-ME, passo 1.", "info");
    for (const id of ["#botaoFoto", "#arquivoFoto", "#bio"]) $(id).disabled = true;
    $("#trocaFoto").style.pointerEvents = "none";
  }

  pintarIcones();
  $("#carregando").remove();
  $("#app").hidden = false;

  // ---------- contadores de caracteres ----------
  const contar = (campo, saida, max) => { const f = () => (saida.textContent = campo.value.length + "/" + max); campo.addEventListener("input", f); f(); };
  contar($("#nomeExibicao"), $("#contNome"), LIMITES.nome);
  contar($("#bio"), $("#contBio"), LIMITES.bio);

  // ---------- salvar perfil ----------
  $("#formPerfil").addEventListener("submit", (e) => {
    e.preventDefault();
    comCarregando($("#salvarPerfil"), async () => {
      try {
        const dados = { nome_exibicao: $("#nomeExibicao").value };
        if (perfil.completo) dados.bio = $("#bio").value;
        Object.assign(perfil, await atualizarPerfil(usuario.id, dados));
        desenhar();
        mensagem($("#msgPerfil"), "");
        toast("Perfil atualizado!");
      } catch (erro) { mensagem($("#msgPerfil"), erro.message); }
    });
  });

  // ---------- foto de perfil ----------
  const caixaFoto = $("#trocaFoto");
  $("#botaoFoto").addEventListener("click", () => $("#arquivoFoto").click());
  $("#arquivoFoto").addEventListener("change", async (e) => {
    const arquivo = e.target.files[0];
    e.target.value = "";
    if (!arquivo || caixaFoto.classList.contains("enviando")) return;
    caixaFoto.classList.add("enviando");
    try {
      perfil.avatar_url = await enviarFoto(usuario.id, arquivo);
      desenhar();
      toast("Foto de perfil atualizada!");
    } catch (erro) { toast(erro.message, "erro", 5000); }
    finally { caixaFoto.classList.remove("enviando"); }
  });
  $("#removerFoto").addEventListener("click", () => comCarregando($("#removerFoto"), async () => {
    try { await removerFoto(usuario.id); perfil.avatar_url = null; desenhar(); toast("Foto removida."); }
    catch (erro) { toast(erro.message, "erro", 5000); }
  }));

  // ---------- copiar ID ----------
  $("#copiarId").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(usuario.id); toast("ID copiado!", "info"); }
    catch { toast("Não deu para copiar automaticamente.", "erro"); }
  });

  // ---------- sair ----------
  const sairDaqui = (botao) => comCarregando(botao, async () => { await sair("local"); irPara("entrar.html?aviso=saiu"); });
  $("#sair").addEventListener("click", () => sairDaqui($("#sair")));
  $("#sairRapido").addEventListener("click", () => sairDaqui($("#sairRapido")));
  $("#sairTodos").addEventListener("click", () => comCarregando($("#sairTodos"), async () => {
    try { await sair("global"); irPara("entrar.html?aviso=saiu"); }
    catch (erro) { mensagem($("#msgSessao"), erro.message); }
  }));
})();
