// =====================================================================
//  REDEFINIR SENHA — aberto pelo link do e-mail de recuperação.
//  1) valida o link (token de uso único, vale 1 hora)
//  2) pede a nova senha  3) salva e desconecta os outros aparelhos
// =====================================================================
import { $, icone, mensagem, comCarregando, ligarMostrarSenha, ligarForcaSenha, parametro, avisoSeNaoConfigurado, escapar } from "../ui/ui.js";
import { validarLinkRecuperacao, usuarioAtual, definirNovaSenha, validarSenha, sair } from "../services/auth.js";

// lido logo de cara, antes do cliente do Supabase limpar o endereço
const HASH = new URLSearchParams(location.hash.slice(1));
avisoSeNaoConfigurado();
const cartao = $("#cartao");

function linkInvalido(texto) {
  history.replaceState(null, "", location.pathname);
  cartao.innerHTML = `
    <div class="estado">
      <div class="icGrande erro">${icone("x", 36)}</div>
      <h1>Link inválido</h1>
      <p>${escapar(texto)}</p>
      <div class="acoes">
        <a class="btn cheio" href="esqueci-senha.html">Pedir um novo link</a>
        <a class="btn sec cheio" href="entrar.html">Voltar para o login</a>
      </div>
    </div>`;
}

function formulario() {
  history.replaceState(null, "", location.pathname);
  cartao.innerHTML = `
    <h1>Criar nova senha</h1>
    <p class="sub">Escolha uma senha forte que você não use em outros sites.</p>
    <div class="mensagem" id="msg" hidden role="alert"></div>
    <form id="form" novalidate>
      <label class="campo"><span>Nova senha <em>*</em></span>
        <div class="entrada comOlho">${icone("cadeado", 18)}
          <input id="senha" type="password" autocomplete="new-password" placeholder="Mínimo de 8, com letras e números">
          <button type="button" class="olho" data-mostrar="senha"></button></div>
        <div class="forca" id="forca"><div class="barras"><i></i><i></i><i></i></div><span></span></div>
      </label>
      <label class="campo"><span>Confirmar nova senha <em>*</em></span>
        <div class="entrada">${icone("cadeado", 18)}<input id="confirmar" type="password" autocomplete="new-password" placeholder="Digite de novo"></div>
      </label>
      <button class="btn cheio grande" id="botao" type="submit">Salvar nova senha</button>
    </form>`;
  ligarMostrarSenha(cartao);
  ligarForcaSenha($("#senha"), $("#forca"));
  $("#form").addEventListener("submit", (e) => {
    e.preventDefault();
    const senha = $("#senha").value;
    const problema = validarSenha(senha) || (senha !== $("#confirmar").value && "As senhas não são iguais.");
    if (problema) return mensagem($("#msg"), problema);
    comCarregando($("#botao"), async () => {
      try {
        await definirNovaSenha(senha);
        // encerra também esta sessão temporária e pede login com a senha nova
        await sair("local");
        location.replace("entrar.html?aviso=senhaTrocada");
      } catch (erro) { mensagem($("#msg"), erro.message); }
    });
  });
}

(async () => {
  const tokenHash = parametro("token_hash");
  const erroNoLink = HASH.get("error_description");
  try {
    if (tokenHash) { await validarLinkRecuperacao(tokenHash); return formulario(); }
    if (erroNoLink) return linkInvalido("Este link expirou ou já foi usado. Peça um novo.");
    // link padrão do Supabase: a sessão de recuperação chega pelo endereço (#...type=recovery)
    if (HASH.get("type") === "recovery" && (await usuarioAtual())) return formulario();
    linkInvalido("Abra esta página pelo link que enviamos para o seu e-mail.");
  } catch (erro) {
    linkInvalido(erro.message);
  }
})();
