// =====================================================================
//  PROTEÇÃO DE PÁGINAS
//  • exigirLogin(): páginas internas — sem sessão válida, vai para o login
//  • redirecionarSeLogado(): telas de entrar/cadastrar — quem já está
//    logado vai direto para o app
// =====================================================================
import { usuarioAtual, aoMudarSessao } from "../services/auth.js";

/** podeSairAgora(): false enquanto houver uma chamada em andamento */
export async function exigirLogin(podeSairAgora = () => true) {
  const usuario = await usuarioAtual();
  if (!usuario) { location.replace("entrar.html"); return null; }
  // saiu em outra aba / sessão revogada → volta para o login.
  // No meio de uma chamada não derruba ninguém: a conversa (conexão direta)
  // continua e a tela de entrar só aparece quando a chamada acabar.
  let esperando = null;
  aoMudarSessao((evento) => {
    if (evento === "SIGNED_OUT") {
      if (podeSairAgora()) return location.replace("entrar.html");
      esperando ||= setInterval(() => { if (podeSairAgora()) location.replace("entrar.html"); }, 2000);
    } else if (evento === "SIGNED_IN" || evento === "TOKEN_REFRESHED") { clearInterval(esperando); esperando = null; }
  });
  return usuario;
}

export async function redirecionarSeLogado(destino = "app.html") {
  const usuario = await usuarioAtual();
  if (usuario) location.replace(destino);
  return usuario;
}
