// =====================================================================
//  PROTEÇÃO DE PÁGINAS
//  • exigirLogin(): páginas internas — sem sessão válida, vai para o login
//  • redirecionarSeLogado(): telas de entrar/cadastrar — quem já está
//    logado vai direto para o app
// =====================================================================
import { usuarioAtual, aoMudarSessao } from "../services/auth.js";

export async function exigirLogin() {
  const usuario = await usuarioAtual();
  if (!usuario) { location.replace("entrar.html"); return null; }
  // saiu em outra aba / sessão revogada → volta para o login
  aoMudarSessao((evento) => { if (evento === "SIGNED_OUT") location.replace("entrar.html"); });
  return usuario;
}

export async function redirecionarSeLogado(destino = "app.html") {
  const usuario = await usuarioAtual();
  if (usuario) location.replace(destino);
  return usuario;
}
