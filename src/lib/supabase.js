// =====================================================================
//  Cliente do Supabase (backend de autenticação e banco de dados).
//  As chaves vêm das VARIÁVEIS DE AMBIENTE (arquivo .env), nunca do código.
// =====================================================================
import { createClient } from "@supabase/supabase-js";

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL;
const CHAVE_PUBLICA = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * Diz exatamente o que falta na configuração (ou null se está tudo certo).
 * A chave precisa ser a PÚBLICA: "anon" (eyJ...) ou "publishable" (sb_publishable_...).
 * Uma chave secreta (service_role / sb_secret_) é recusada de propósito.
 */
function verificarConfig(url, chave) {
  const faltam = [];
  if (!url || url.includes("SEU-PROJETO")) faltam.push("a Project URL (VITE_SUPABASE_URL)");
  if (!chave || chave.startsWith("cole-aqui")) faltam.push("a chave anon/publishable (VITE_SUPABASE_ANON_KEY)");
  if (faltam.length) return "Falta preencher no arquivo .env: " + faltam.join(" e ") + ". Veja o LEIA-ME.md, passo 4, e reinicie o npm run dev.";
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(url)) return "A VITE_SUPABASE_URL do .env não parece uma Project URL do Supabase (formato: https://xxxx.supabase.co).";
  if (chave.startsWith("sb_secret_") || /service_role/.test(lerPapelJwt(chave))) return "A chave do .env é SECRETA (service_role/secret) e não pode ir para o site. Troque pela chave anon/publishable.";
  if (!chave.startsWith("sb_publishable_") && !chave.startsWith("eyJ")) return "A VITE_SUPABASE_ANON_KEY do .env não parece uma chave anon (eyJ...) nem publishable (sb_publishable_...).";
  return null;
}
function lerPapelJwt(chave) {
  try { return JSON.parse(atob(chave.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role || ""; } catch { return ""; }
}

/** Mensagem do que falta configurar (null = configurado) */
export const problemaConfig = verificarConfig(URL_SUPABASE, CHAVE_PUBLICA);
/** true quando o .env está preenchido com dados válidos */
export const configurado = !problemaConfig;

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
      // o "batimento" do tempo real roda num Web Worker: com a aba em segundo
      // plano (jogando, outra janela na frente) o navegador atrasa os timers
      // da página e o servidor achava que a conexão tinha morrido
      realtime: { worker: true },
    })
  : null;

// ---------------------------------------------------------------------
//  O Supabase só renova o login (que vence em 1 hora) com a aba VISÍVEL.
//  Numa chamada longa com a aba em segundo plano (jogando, outra janela na
//  frente) o login vencia: o canal da chamada caía e o app mandava para a
//  tela de entrar → a chamada acabava por volta de 1h–1h15.
//  Aqui ele é renovado também em segundo plano, 10 min antes de vencer.
//  (A renovação usa a trava entre abas do próprio Supabase: duas abas não
//  renovam ao mesmo tempo.)
// ---------------------------------------------------------------------
if (supabase && typeof window !== "undefined") {
  let renovando = false;
  const renovarSePreciso = async () => {
    if (renovando || document.visibilityState === "visible") return;   // visível: o Supabase já cuida
    renovando = true;
    try {
      const { data } = await supabase.auth.getSession();
      const vence = data.session?.expires_at;
      if (vence && vence * 1000 - Date.now() < 10 * 60000) await supabase.auth.refreshSession();
    } catch {} finally { renovando = false; }
  };
  setInterval(renovarSePreciso, 60000);
  document.addEventListener("visibilitychange", renovarSePreciso);
}

/** Monta o endereço absoluto de uma página do site (funciona em subpastas). */
export function urlDaPagina(pagina) {
  return new URL(pagina, window.location.href).href.split("?")[0].split("#")[0];
}
