// Configuração do Vite (servidor de desenvolvimento e build).
// Cada tela é uma página HTML própria: funciona em qualquer hospedagem
// estática (inclusive GitHub Pages) sem regras de redirecionamento.
import { defineConfig } from "vite";
import { resolve } from "node:path";

const paginas = ["index", "entrar", "cadastro", "confirmar", "esqueci-senha", "redefinir-senha", "app"];

export default defineConfig({
  base: "./",                       // caminhos relativos: roda na raiz ou numa subpasta
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      input: Object.fromEntries(paginas.map((p) => [p, resolve(import.meta.dirname, p + ".html")])),
    },
  },
});
