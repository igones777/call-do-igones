// =====================================================================
//  SERVIÇO DE AUTENTICAÇÃO — única parte do app que fala com o backend
//  sobre contas. As telas chamam só estas funções; para trocar de
//  backend no futuro, basta reescrever este arquivo.
//
//  Senhas: nunca passam por aqui em texto guardado. São enviadas por
//  HTTPS ao Supabase, que armazena apenas o hash (bcrypt).
// =====================================================================
import { supabase, configurado, definirManterConectado, urlDaPagina } from "../lib/supabase.js";

export const REGRAS = {
  nick: /^[A-Za-z0-9_.]{3,20}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  senhaMin: 8,
};

function exigirConfig() {
  if (!configurado) throw new Error("O app ainda não foi conectado ao Supabase. Preencha o arquivo .env (veja o LEIA-ME.md).");
}

// ---------- validações (as mesmas regras também existem no servidor) ----------
export function validarNick(nick) {
  if (!nick) return "Escolha um nome de usuário.";
  if (nick.length < 3 || nick.length > 20) return "O nome de usuário precisa ter de 3 a 20 caracteres.";
  if (!REGRAS.nick.test(nick)) return "Use só letras, números, ponto (.) e sublinhado (_).";
  return "";
}
export function validarSenha(senha) {
  if (!senha || senha.length < REGRAS.senhaMin) return "A senha precisa ter pelo menos " + REGRAS.senhaMin + " caracteres.";
  if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) return "Use letras e números na senha.";
  return "";
}
export function forcaSenha(senha) {
  let p = 0;
  if (senha.length >= 8) p++;
  if (senha.length >= 12) p++;
  if (/[a-z]/.test(senha) && /[A-Z]/.test(senha)) p++;
  if (/\d/.test(senha)) p++;
  if (/[^A-Za-z0-9]/.test(senha)) p++;
  return !senha ? 0 : p <= 2 ? 1 : p <= 3 ? 2 : 3;   // 1 fraca · 2 média · 3 forte
}

// ---------- tradução das mensagens de erro do servidor ----------
export function mensagemDeErro(erro) {
  if (!erro) return "";
  const codigo = erro.code || "";
  const texto = (erro.message || "").toLowerCase();
  const mapa = {
    invalid_credentials: "E-mail ou senha incorretos.",
    email_not_confirmed: "Você ainda não confirmou seu e-mail. Abra o link que enviamos para entrar.",
    user_already_exists: "Já existe uma conta com esse e-mail.",
    email_exists: "Já existe uma conta com esse e-mail.",
    weak_password: "Senha fraca demais. Use pelo menos 8 caracteres com letras e números.",
    same_password: "A nova senha precisa ser diferente da atual.",
    over_email_send_rate_limit: "Muitos e-mails enviados em pouco tempo. Espere alguns minutos e tente de novo.",
    over_request_rate_limit: "Muitas tentativas. Espere um pouco e tente de novo.",
    otp_expired: "Este link expirou ou já foi usado. Peça um novo.",
    email_address_invalid: "Esse e-mail não é aceito. Confira se digitou certo.",
    signup_disabled: "Novos cadastros estão desativados no momento.",
    validation_failed: "Confira os dados digitados.",
  };
  if (mapa[codigo]) return mapa[codigo];
  if (texto.includes("database error saving new user")) return "Esse nome de usuário acabou de ser usado por outra pessoa. Escolha outro.";
  if (texto.includes("failed to fetch") || texto.includes("network")) return "Sem conexão com o servidor. Verifique sua internet.";
  if (texto.includes("rate limit")) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  return "Algo deu errado: " + (erro.message || "erro desconhecido");
}
const falhar = (erro) => { const e = new Error(mensagemDeErro(erro)); e.codigo = erro.code; throw e; };

// ---------- cadastro ----------
export async function nickDisponivel(nick) {
  exigirConfig();
  const { data, error } = await supabase.rpc("nick_disponivel", { p_nick: nick });
  if (error) falhar(error);
  return data === true;
}

export async function cadastrar({ nick, email, senha, nome }) {
  exigirConfig();
  nick = nick.trim(); email = email.trim().toLowerCase();
  nome = (nome || "").trim().slice(0, 32);
  const problema = validarNick(nick) || (!REGRAS.email.test(email) && "Esse e-mail não parece válido.") || validarSenha(senha);
  if (problema) throw new Error(problema);
  if (!(await nickDisponivel(nick))) throw new Error("O nome de usuário @" + nick + " já está em uso. Escolha outro.");
  const { data, error } = await supabase.auth.signUp({
    email, password: senha,
    options: { data: nome ? { nick, nome } : { nick }, emailRedirectTo: urlDaPagina("confirmar.html") },
  });
  if (error) falhar(error);
  // Proteção contra descobrir e-mails cadastrados: se o e-mail já existe,
  // o Supabase responde "sucesso" sem criar nada (identities vazio).
  const emailJaExistia = data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0;
  // Se a confirmação de e-mail estiver DESLIGADA no painel, encerramos a
  // sessão mesmo assim: este app exige e-mail verificado.
  if (data.session && !data.user.email_confirmed_at) await supabase.auth.signOut();
  return { email, emailJaExistia };
}

export async function reenviarConfirmacao(email) {
  exigirConfig();
  const { error } = await supabase.auth.resend({ type: "signup", email: email.trim().toLowerCase(), options: { emailRedirectTo: urlDaPagina("confirmar.html") } });
  if (error) falhar(error);
}

/** Confirma o e-mail a partir do link (token_hash) — funciona em qualquer aparelho. */
export async function confirmarEmail(tokenHash, tipo) {
  exigirConfig();
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo || "email" });
  if (error) falhar(error);
  return data.user;
}

// ---------- login / sessão ----------
export async function entrar({ email, senha, manterConectado }) {
  exigirConfig();
  definirManterConectado(manterConectado !== false);
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: senha });
  if (error) falhar(error);
  if (!data.user.email_confirmed_at) {   // segunda barreira (a primeira é o próprio servidor)
    await supabase.auth.signOut();
    falhar({ code: "email_not_confirmed" });
  }
  return data.user;
}

/**
 * Usuário logado, CONFERIDO COM O SERVIDOR (getUser valida o token —
 * não confia só no que está guardado no navegador). null se não houver.
 */
export async function usuarioAtual() {
  if (!configurado) return null;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  if (!data.user.email_confirmed_at) { await supabase.auth.signOut(); return null; }
  return data.user;
}

/** escopo "local": só este aparelho · "global": todos os aparelhos */
export async function sair(escopo = "local") {
  if (!configurado) return;
  const { error } = await supabase.auth.signOut({ scope: escopo });
  if (error && escopo === "global") falhar(error);
}

export function aoMudarSessao(callback) {
  if (!configurado) return () => {};
  const { data } = supabase.auth.onAuthStateChange((evento, sessao) => callback(evento, sessao));
  return () => data.subscription.unsubscribe();
}

// ---------- recuperação de senha ----------
export async function pedirRecuperacao(email) {
  exigirConfig();
  email = email.trim().toLowerCase();
  if (!REGRAS.email.test(email)) throw new Error("Esse e-mail não parece válido.");
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: urlDaPagina("redefinir-senha.html") });
  if (error) falhar(error);
}

/** Valida o link de recuperação e cria uma sessão temporária para trocar a senha. */
export async function validarLinkRecuperacao(tokenHash) {
  return confirmarEmail(tokenHash, "recovery");
}

export async function definirNovaSenha(senha) {
  exigirConfig();
  const problema = validarSenha(senha);
  if (problema) throw new Error(problema);
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) falhar(error);
  // por segurança, derruba as sessões de outros aparelhos
  await supabase.auth.signOut({ scope: "others" });
}
