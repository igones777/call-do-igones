// =====================================================================
//  Cliente do Supabase (backend de autenticação e banco de dados).
//  As chaves vêm das VARIÁVEIS DE AMBIENTE (arquivo .env), nunca do código.
// =====================================================================
import { createClient } from "@supabase/supabase-js";

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL;
const CHAVE_PUBLICA = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** true quando o .env foi preenchido */
export const configurado = Boolean(
  URL_SUPABASE && CHAVE_PUBLICA && !URL_SUPABASE.includes("SEU-PROJETO") && !CHAVE_PUBLICA.startsWith("cole-aqui"),
);

// ---------------------------------------------------------------------
//  "Manter conectado": com a opção marcada, a sessão fica no
//  localStorage (sobrevive a fechar o navegador). Desmarcada, fica no
//  sessionStorage e acaba ao fechar a aba/janela.
//  O Supabase guarda ali só os tokens da sessão (nunca a senha). O token
//  de acesso expira em 1 hora e é renovado com um "refresh token" de uso
//  único (rotação + detecção de reuso no servidor).
// ---------------------------------------------------------------------
const PREFERENCIA = "cdi.manterConectado";
export function definirManterConectado(manter) {
  localStorage.setItem(PREFERENCIA, manter ? "1" : "0");
}
const manterConectado = () => localStorage.getItem(PREFERENCIA) !== "0";

const armazenamentoSessao = {
  getItem: (chave) => localStorage.getItem(chave) ?? sessionStorage.getItem(chave),
  setItem: (chave, valor) => {
    if (manterConectado()) { localStorage.setItem(chave, valor); sessionStorage.removeItem(chave); }
    else { sessionStorage.setItem(chave, valor); localStorage.removeItem(chave); }
  },
  removeItem: (chave) => { localStorage.removeItem(chave); sessionStorage.removeItem(chave); },
};

export const supabase = configurado
  ? createClient(URL_SUPABASE, CHAVE_PUBLICA, {
      auth: {
        storage: armazenamentoSessao,
        storageKey: "cdi.sessao",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,   // aceita também os links padrão do Supabase
      },
    })
  : null;

/** Monta o endereço absoluto de uma página do site (funciona em subpastas). */
export function urlDaPagina(pagina) {
  return new URL(pagina, window.location.href).href.split("?")[0].split("#")[0];
}
