// =====================================================================
//  APP (área logada) — por enquanto: perfil, nome de exibição e sessão.
//  As próximas funcionalidades (amigos, mensagens, chamadas) entram como
//  módulos em src/funcionalidades/ (veja o LEIA-ME de lá).
// =====================================================================
import { $, mensagem, comCarregando, pintarIcones, avisoSeNaoConfigurado } from "../ui/ui.js";
import { sair } from "../services/auth.js";
import { meuPerfil, atualizarNomeExibicao } from "../services/perfis.js";
import { exigirLogin } from "../ui/protecao.js";

avisoSeNaoConfigurado();

const dataLonga = (d) => (d ? new Date(d).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) : "—");
const dataHora = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

(async () => {
  const usuario = await exigirLogin();
  if (!usuario) return;

  let perfil;
  try { perfil = await meuPerfil(usuario.id); }
  catch { perfil = { nick: usuario.user_metadata?.nick || "?", nome_exibicao: null, criado_em: usuario.created_at }; }

  const desenhar = () => {
    const nome = perfil.nome_exibicao || perfil.nick;
    const inicial = nome.charAt(0).toUpperCase();
    $("#avatar").textContent = $("#avatarMini").textContent = inicial;
    $("#nome").textContent = $("#nomeMini").textContent = nome;
    $("#nick").textContent = $("#nickMini").textContent = "@" + perfil.nick;
    $("#ola").textContent = "Olá, " + nome + "!";
    document.title = nome + " · CALL DO IGONES";
  };
  desenhar();
  $("#email").textContent = usuario.email;
  $("#verificado").textContent = "✓ Confirmado em " + dataLonga(usuario.email_confirmed_at);
  $("#desde").textContent = dataLonga(perfil.criado_em || usuario.created_at);
  $("#ultimo").textContent = dataHora(usuario.last_sign_in_at);
  $("#nomeExibicao").value = perfil.nome_exibicao || "";

  pintarIcones();
  $("#carregando").remove();
  $("#app").hidden = false;

  // nome de exibição
  $("#formNome").addEventListener("submit", (e) => {
    e.preventDefault();
    comCarregando($("#salvarNome"), async () => {
      try {
        perfil.nome_exibicao = await atualizarNomeExibicao(usuario.id, $("#nomeExibicao").value);
        desenhar();
        mensagem($("#msgNome"), "Nome atualizado!", "ok");
      } catch (erro) { mensagem($("#msgNome"), erro.message); }
    });
  });

  // sair
  const sairDaqui = () => comCarregando($("#sair"), async () => { await sair("local"); location.replace("entrar.html?aviso=saiu"); });
  $("#sair").addEventListener("click", sairDaqui);
  $("#sairRapido").addEventListener("click", sairDaqui);
  $("#sairTodos").addEventListener("click", () => comCarregando($("#sairTodos"), async () => {
    try { await sair("global"); location.replace("entrar.html?aviso=saiu"); }
    catch (erro) { mensagem($("#msgSessao"), erro.message); }
  }));
})();
