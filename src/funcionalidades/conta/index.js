// =====================================================================
//  MINHA CONTA — perfil público (foto, nome, bio, identificador) e sessão.
// =====================================================================
import { $, mensagem, comCarregando, toast } from "../../ui/ui.js";
import { atualizarPerfil, enviarFoto, removerFoto, formatarId, nomeVisivel, LIMITES } from "../../services/perfis.js";

const dataLonga = (d) => (d ? new Date(d).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) : "—");
const dataHora = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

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

let app;
function desenhar() {
  const { perfil } = app;
  const nome = nomeVisivel(perfil);
  pintarAvatar($("#avatar"), perfil);
  $("#avatar").dataset.status = app.statusDe(app.usuario.id);
  $("#nome").textContent = nome;
  $("#nick").textContent = "@" + perfil.nick;
  $("#idPublico").hidden = !perfil.numero;
  $("#idPublico").textContent = formatarId(perfil.numero);
  $("#identificador").textContent = perfil.numero ? "@" + perfil.nick + " · " + formatarId(perfil.numero) : "@" + perfil.nick;
  const bio = $("#bioTexto");
  bio.textContent = perfil.bio || "Sem bio ainda. Conte algo sobre você abaixo.";
  bio.classList.toggle("vazia", !perfil.bio);
  $("#removerFoto").hidden = !perfil.avatar_url;
}

/** Liga os formulários uma vez (chamado no início do app). */
export function preparar(el, contexto) {
  app = contexto;
  const { usuario, perfil } = app;
  desenhar();
  app.ouvir("perfil", desenhar);
  $("#email").textContent = usuario.email;
  $("#verificado").textContent = "✓ Confirmado em " + dataLonga(usuario.email_confirmed_at);
  $("#desde").textContent = dataLonga(perfil.criado_em || usuario.created_at);
  $("#ultimo").textContent = dataHora(usuario.last_sign_in_at);
  $("#uuid").textContent = usuario.id;
  $("#nomeExibicao").value = perfil.nome_exibicao || "";
  $("#bio").value = perfil.bio || "";

  if (!perfil.completo) {
    mensagem($("#avisoMigracao"), "Foto de perfil, bio e identificador precisam da migração 002 no Supabase (supabase/migrations/002_perfil_publico.sql).", "info");
    for (const id of ["#botaoFoto", "#arquivoFoto", "#bio"]) $(id).disabled = true;
    $("#trocaFoto").style.pointerEvents = "none";
  }

  const contar = (campo, saida, max) => { const f = () => (saida.textContent = campo.value.length + "/" + max); campo.addEventListener("input", f); f(); };
  contar($("#nomeExibicao"), $("#contNome"), LIMITES.nome);
  contar($("#bio"), $("#contBio"), LIMITES.bio);

  $("#formPerfil").addEventListener("submit", (e) => {
    e.preventDefault();
    comCarregando($("#salvarPerfil"), async () => {
      try {
        const dados = { nome_exibicao: $("#nomeExibicao").value };
        if (perfil.completo) dados.bio = $("#bio").value;
        Object.assign(perfil, await atualizarPerfil(usuario.id, dados));
        app.emitir("perfil");
        mensagem($("#msgPerfil"), "");
        toast("Perfil atualizado!");
      } catch (erro) { mensagem($("#msgPerfil"), erro.message); }
    });
  });

  const caixaFoto = $("#trocaFoto");
  $("#botaoFoto").addEventListener("click", () => $("#arquivoFoto").click());
  $("#arquivoFoto").addEventListener("change", async (e) => {
    const arquivo = e.target.files[0];
    e.target.value = "";
    if (!arquivo || caixaFoto.classList.contains("enviando")) return;
    caixaFoto.classList.add("enviando");
    try { perfil.avatar_url = await enviarFoto(usuario.id, arquivo); app.emitir("perfil"); toast("Foto de perfil atualizada!"); }
    catch (erro) { toast(erro.message, "erro", 5000); }
    finally { caixaFoto.classList.remove("enviando"); }
  });
  $("#removerFoto").addEventListener("click", () => comCarregando($("#removerFoto"), async () => {
    try { await removerFoto(usuario.id); perfil.avatar_url = null; app.emitir("perfil"); toast("Foto removida."); }
    catch (erro) { toast(erro.message, "erro", 5000); }
  }));

  $("#copiarId").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(usuario.id); toast("ID copiado!", "info"); }
    catch { toast("Não deu para copiar automaticamente.", "erro"); }
  });

  $("#sair").addEventListener("click", () => comCarregando($("#sair"), () => app.sairDaConta("local")));
  $("#sairTodos").addEventListener("click", () => comCarregando($("#sairTodos"), async () => {
    try { await app.sairDaConta("global"); } catch (erro) { mensagem($("#msgSessao"), erro.message); }
  }));
}

export function mostrar() {}
