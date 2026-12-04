// =====================================================================
//  CONFIRMAR E-MAIL — aberto pelo link do e-mail de cadastro.
//  Formato recomendado (modelo em supabase/templates):
//     confirmar.html?token_hash=...&type=email
//  Também aceita o link padrão do Supabase (#access_token=... ou
//  #error=...), caso o modelo de e-mail não tenha sido trocado.
// =====================================================================
import { $, icone, escapar, mensagem, comCarregando, parametro, avisoSeNaoConfigurado } from "../ui/ui.js";
import { confirmarEmail, usuarioAtual, reenviarConfirmacao, REGRAS } from "../services/auth.js";

avisoSeNaoConfigurado();
const cartao = $("#cartao");

function sucesso(email) {
  // tira o código da barra de endereço (não fica no histórico)
  history.replaceState(null, "", location.pathname);
  cartao.innerHTML = `
    <div class="estado">
      <div class="icGrande ok">${icone("check", 38)}</div>
      <h1>E-mail confirmado!</h1>
      <p>${email ? "<b>" + escapar(email) + "</b> foi verificado. " : ""}Sua conta está ativa. Abrindo o app…</p>
      <div class="acoes"><a class="btn cheio grande" href="app.html">Entrar no CALL DO IGONES</a></div>
    </div>`;
  setTimeout(() => location.replace("app.html"), 2500);
}

function falha(texto) {
  history.replaceState(null, "", location.pathname);
  cartao.innerHTML = `
    <div class="estado">
      <div class="icGrande erro">${icone("x", 36)}</div>
      <h1>Não deu para confirmar</h1>
      <p>${escapar(texto)}</p>
      <form id="form" novalidate>
        <div class="mensagem" id="msg" hidden role="alert"></div>
        <label class="campo" style="text-align:left"><span>Seu e-mail</span>
          <div class="entrada">${icone("email", 18)}<input id="email" type="email" autocomplete="email" placeholder="voce@email.com"></div></label>
        <div class="acoes">
          <button class="btn cheio" id="botao" type="submit">Enviar um novo link</button>
          <a class="btn sec cheio" href="entrar.html">Ir para o login</a>
        </div>
      </form>
    </div>`;
  $("#form").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = $("#email").value.trim();
    if (!REGRAS.email.test(email)) return mensagem($("#msg"), "Digite um e-mail válido.");
    comCarregando($("#botao"), async () => {
      try { await reenviarConfirmacao(email); mensagem($("#msg"), "Novo link enviado! Confira sua caixa de entrada.", "ok"); }
      catch (erro) { mensagem($("#msg"), erro.message); }
    });
  });
}

(async () => {
  const tokenHash = parametro("token_hash");
  const erroNoLink = new URLSearchParams(location.hash.slice(1)).get("error_description") || parametro("error_description");
  try {
    if (tokenHash) {
      const usuario = await confirmarEmail(tokenHash, parametro("type") || "email");
      return sucesso(usuario && usuario.email);
    }
    if (erroNoLink) return falha(erroNoLink.includes("expired") || erroNoLink.includes("invalid") ? "Este link expirou ou já foi usado. Peça um novo abaixo." : erroNoLink);
    // link padrão do Supabase: a sessão chega pelo endereço e o cliente a lê sozinho
    const usuario = await usuarioAtual();
    if (usuario) return sucesso(usuario.email);
    falha("Link de confirmação inválido ou incompleto. Peça um novo abaixo.");
  } catch (erro) {
    falha(erro.message);
  }
})();
