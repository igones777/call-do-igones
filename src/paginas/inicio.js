// Página inicial: menu (com versão celular), efeitos ao rolar e, se a
// pessoa já estiver logada, troca "Entrar/Criar conta" por "Abrir o app".
import { $, iniciarPagina, revelarAoRolar } from "../ui/ui.js";
import { usuarioAtual } from "../services/auth.js";

iniciarPagina();
revelarAoRolar();

// topo ganha fundo ao rolar
const topo = $("#topo");
const aoRolar = () => topo.classList.toggle("rolou", scrollY > 10);
addEventListener("scroll", aoRolar, { passive: true });
aoRolar();

// ilustração inclina acompanhando o mouse (só desktop)
const vitrine = $("#vitrine"), janela = vitrine?.querySelector(".janela");
if (janela && matchMedia("(hover: hover) and (min-width: 1021px)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  vitrine.addEventListener("pointermove", (e) => {
    const r = vitrine.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    janela.style.setProperty("--ry", (x * 14 - 4).toFixed(2) + "deg");
    janela.style.setProperty("--rx", (-y * 10 + 2).toFixed(2) + "deg");
  });
  vitrine.addEventListener("pointerleave", () => { janela.style.removeProperty("--ry"); janela.style.removeProperty("--rx"); });
}

// menu do celular
const menu = $("#menu"), botao = $("#botaoMenu");
const abrirMenu = (abrir) => { menu.classList.toggle("aberto", abrir); botao.setAttribute("aria-expanded", String(abrir)); };
botao.addEventListener("click", () => abrirMenu(!menu.classList.contains("aberto")));
menu.addEventListener("click", (e) => { if (e.target.closest("a")) abrirMenu(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") abrirMenu(false); });
document.addEventListener("click", (e) => { if (!menu.contains(e.target) && !botao.contains(e.target)) abrirMenu(false); });

// já logado? (sessão conferida com o servidor)
usuarioAtual().then((usuario) => {
  if (!usuario) return;
  $("#botoesConta").innerHTML = '<a class="btn" href="app.html">Abrir o app</a>';
  $("#acoesHero").innerHTML = '<a class="btn grande" href="app.html">Continuar para o app</a>';
  $("#acoesFim").innerHTML = '<a class="btn claro grande" href="app.html">Abrir o CALL DO IGONES</a>';
}).catch(() => {});
