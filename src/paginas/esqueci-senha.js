// =====================================================================
//  ESQUECI A SENHA — pede o link de recuperação por e-mail.
//  A resposta é sempre a mesma, exista ou não a conta: assim ninguém
//  descobre quais e-mails estão cadastrados.
// =====================================================================
import { $, mensagem, comCarregando, pintarIcones, avisoSeNaoConfigurado, esperarParaReenviar, icone, escapar } from "../ui/ui.js";
import { pedirRecuperacao, REGRAS } from "../services/auth.js";

pintarIcones();
avisoSeNaoConfigurado();
const msg = $("#msg");

$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const email = $("#email").value.trim();
  if (!REGRAS.email.test(email)) return mensagem(msg, "Digite um e-mail válido.");
  comCarregando($("#botao"), async () => {
    try { await pedirRecuperacao(email); enviado(email); }
    catch (erro) { mensagem(msg, erro.message); }
  });
});

function enviado(email) {
  $("#cartao").innerHTML = `
    <div class="estado">
      <div class="icGrande">${icone("email", 34)}</div>
      <h1>Confira seu e-mail</h1>
      <p>Se existir uma conta com <b>${escapar(email)}</b>, você vai receber um link para criar uma nova senha. O link vale por 1 hora.</p>
      <div class="mensagem" id="msg2" hidden role="alert"></div>
      <div class="acoes">
        <button class="btn sec cheio" id="denovo">Enviar de novo</button>
        <a class="btn cheio" href="entrar.html">Voltar para o login</a>
      </div>
    </div>`;
  const b = $("#denovo");
  esperarParaReenviar(b, 60);
  b.addEventListener("click", () => comCarregando(b, async () => {
    try { await pedirRecuperacao(email); mensagem($("#msg2"), "Link reenviado.", "ok"); }
    catch (erro) { mensagem($("#msg2"), erro.message); }
    finally { setTimeout(() => esperarParaReenviar(b, 60), 0); }
  }));
}
