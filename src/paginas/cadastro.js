// =====================================================================
//  CADASTRO — nick único + e-mail + senha. Depois de criar, mostra a
//  tela "confirme seu e-mail" (a conta só entra depois de confirmar).
// =====================================================================
import { $, mensagem, comCarregando, ligarMostrarSenha, ligarForcaSenha, pintarIcones, avisoSeNaoConfigurado, esperarParaReenviar, icone, escapar } from "../ui/ui.js";
import { cadastrar, nickDisponivel, validarNick, validarSenha, reenviarConfirmacao, REGRAS } from "../services/auth.js";
import { configurado } from "../lib/supabase.js";
import { redirecionarSeLogado } from "../ui/protecao.js";

pintarIcones();
ligarMostrarSenha();
ligarForcaSenha($("#senha"), $("#forca"));
avisoSeNaoConfigurado();
redirecionarSeLogado();

const msg = $("#msg");
const dica = $("#dicaNick");
const DICA_PADRAO = dica.textContent;

// ---------- checa o nick enquanto a pessoa digita ----------
let espera, ultimaConsulta = 0;
$("#nick").addEventListener("input", () => {
  const nick = $("#nick").value.trim();
  clearTimeout(espera);
  $("#campoNick").classList.remove("invalido");
  if (!nick) { dica.textContent = DICA_PADRAO; dica.className = "dicaCampo"; return; }
  const problema = validarNick(nick);
  if (problema) { dica.textContent = problema; dica.className = "dicaCampo ruim"; return; }
  if (!configurado) { dica.textContent = "Formato válido."; dica.className = "dicaCampo"; return; }
  dica.textContent = "Verificando…"; dica.className = "dicaCampo";
  const consulta = ++ultimaConsulta;
  espera = setTimeout(async () => {
    try {
      const livre = await nickDisponivel(nick);
      if (consulta !== ultimaConsulta) return;   // a pessoa já digitou outra coisa
      dica.textContent = livre ? "@" + nick + " está disponível!" : "@" + nick + " já está em uso.";
      dica.className = "dicaCampo " + (livre ? "ok" : "ruim");
      $("#campoNick").classList.toggle("invalido", !livre);
    } catch { if (consulta === ultimaConsulta) { dica.textContent = DICA_PADRAO; dica.className = "dicaCampo"; } }
  }, 400);
});

// ---------- enviar ----------
$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const nick = $("#nick").value.trim(), email = $("#email").value.trim(), senha = $("#senha").value;
  const problema = validarNick(nick) || (!REGRAS.email.test(email) && "Digite um e-mail válido.") || validarSenha(senha) ||
    (senha !== $("#confirmar").value && "As senhas não são iguais.");
  if (problema) return mensagem(msg, problema);
  comCarregando($("#botao"), async () => {
    try {
      const r = await cadastrar({ nick, email, senha });
      mostrarVerifique(r.email);
    } catch (erro) { mensagem(msg, erro.message); }
  });
});

// ---------- tela "confirme seu e-mail" ----------
function mostrarVerifique(email) {
  $("#cartao").innerHTML = `
    <div class="estado">
      <div class="icGrande">${icone("email", 34)}</div>
      <h1>Confirme seu e-mail</h1>
      <p>Enviamos um link de confirmação para <b>${escapar(email)}</b>.<br>Abra o e-mail e clique em <b>Confirmar e-mail</b> para ativar sua conta.</p>
      <div class="mensagem" id="msg2" hidden role="alert"></div>
      <div class="acoes">
        <button class="btn sec cheio" id="reenviar">Reenviar e-mail</button>
        <a class="btn cheio" href="entrar.html?email=${encodeURIComponent(email)}">Ir para o login</a>
      </div>
      <p class="troca" style="margin:18px 0 0">Não chegou? Veja a pasta de spam. Se este e-mail já tinha conta, nenhum link novo é enviado: faça login ou recupere a senha.</p>
    </div>`;
  const b = $("#reenviar");
  esperarParaReenviar(b, 60);
  b.addEventListener("click", () => comCarregando(b, async () => {
    try { await reenviarConfirmacao(email); mensagem($("#msg2"), "Link reenviado! Confira sua caixa de entrada.", "ok"); }
    catch (erro) { mensagem($("#msg2"), erro.message); }
    finally { setTimeout(() => esperarParaReenviar(b, 60), 0); }
  }));
}
