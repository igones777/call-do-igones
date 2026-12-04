// =====================================================================
//  ENTRAR — login com e-mail e senha.
//  Contas sem e-mail confirmado são barradas (pelo servidor e aqui).
// =====================================================================
import { $, mensagem, comCarregando, ligarMostrarSenha, pintarIcones, avisoSeNaoConfigurado, esperarParaReenviar, parametro } from "../ui/ui.js";
import { entrar, reenviarConfirmacao, REGRAS } from "../services/auth.js";
import { redirecionarSeLogado } from "../ui/protecao.js";

pintarIcones();
ligarMostrarSenha();
avisoSeNaoConfigurado();
redirecionarSeLogado();

const msg = $("#msg");
// mensagens vindas de outras telas (ex.: depois de trocar a senha)
const aviso = { senhaTrocada: ["Senha alterada! Entre com a nova senha.", "ok"], saiu: ["Você saiu da conta.", "info"] }[parametro("aviso")];
if (aviso) mensagem(msg, aviso[0], aviso[1]);
if (parametro("email")) $("#email").value = parametro("email");

$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const email = $("#email").value.trim(), senha = $("#senha").value;
  if (!REGRAS.email.test(email)) return mensagem(msg, "Digite um e-mail válido.");
  if (!senha) return mensagem(msg, "Digite sua senha.");
  comCarregando($("#botao"), async () => {
    try {
      await entrar({ email, senha, manterConectado: $("#manter").checked });
      location.replace("app.html");
    } catch (erro) {
      mensagem(msg, erro.message);
      if (erro.codigo === "email_not_confirmed") oferecerReenvio(email);
    }
  });
});

// conta ainda não verificada: botão para mandar o link de novo
function oferecerReenvio(email) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn sec acaoMsg"; b.textContent = "Reenviar e-mail de confirmação";
  msg.querySelector("span").appendChild(b);
  b.addEventListener("click", () => comCarregando(b, async () => {
    try {
      await reenviarConfirmacao(email);
      mensagem(msg, "Enviamos um novo link para " + email + ". Confira a caixa de entrada e o spam.", "ok");
    } catch (erro) { mensagem(msg, erro.message); esperarParaReenviar(b); }
  }));
}
