// Página inicial: mostra "Entrar / Criar conta" ou, se já estiver logado, "Abrir o app".
import { pintarIcones, avisoSeNaoConfigurado, $ } from "../ui/ui.js";
import { usuarioAtual } from "../services/auth.js";

pintarIcones();
avisoSeNaoConfigurado();

usuarioAtual().then((usuario) => {
  if (!usuario) return;
  $("#menu").innerHTML = '<a class="btn" href="app.html">Abrir o app</a>';
  $("#acoes").innerHTML = '<a class="btn claro grande" href="app.html">Continuar para o app</a>';
});
