// =====================================================================
//  Teste REAL da conexão com o Supabase:  npm run testar-conexao
//  Lê o .env, fala com o servidor de verdade e diz o que está pronto e
//  o que falta. Usa só a chave pública (anon/publishable); não grava nada.
// =====================================================================
import { readFileSync } from "node:fs";

const env = {};
try {
  for (const linha of readFileSync(new URL("../.env", import.meta.url), "utf8").split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch { console.log("✗ Não existe o arquivo .env. Copie o .env.example para .env e preencha."); process.exit(1); }

const url = (env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const chave = env.VITE_SUPABASE_ANON_KEY || "";
if (!url || url.includes("SEU-PROJETO")) { console.log("✗ Falta a VITE_SUPABASE_URL no .env."); process.exit(1); }
if (!chave || chave.startsWith("cole-aqui")) { console.log("✗ Falta a VITE_SUPABASE_ANON_KEY no .env."); process.exit(1); }
if (chave.startsWith("sb_secret_") || /"role":"service_role"/.test(Buffer.from(chave.split(".")[1] || "", "base64url").toString())) {
  console.log("✗ A chave do .env é SECRETA. Use a anon/publishable."); process.exit(1);
}

const cab = { apikey: chave, ...(chave.startsWith("eyJ") ? { Authorization: "Bearer " + chave } : {}) };
const pedir = async (caminho, opcoes = {}) => {
  const r = await fetch(url + caminho, { ...opcoes, headers: { ...cab, "Content-Type": "application/json", ...(opcoes.headers || {}) } });
  let corpo = null; try { corpo = await r.json(); } catch {}
  return { status: r.status, corpo };
};

let falhas = 0;
const ok = (t) => console.log("✓ " + t);
const ruim = (t) => { falhas++; console.log("✗ " + t); };
const aviso = (t) => console.log("! " + t);

try {
  // 1. servidor responde e a chave é aceita
  const saude = await pedir("/auth/v1/health");
  if (saude.status === 200) ok("Supabase respondeu e aceitou a chave pública.");
  else { ruim(`Supabase recusou (HTTP ${saude.status}). Confira a URL e a chave.`); process.exit(1); }

  // 2. configurações de autenticação
  const conf = await pedir("/auth/v1/settings");
  if (conf.corpo?.external?.email) ok("Login por e-mail ligado."); else ruim("Login por e-mail DESLIGADO (Authentication → Sign In / Providers → Email).");
  if (conf.corpo?.mailer_autoconfirm === false) ok("Confirmação de e-mail obrigatória (Confirm email ligado).");
  else ruim("Confirm email está DESLIGADO: qualquer um entraria sem confirmar o e-mail.");

  // 3. migração 001 (tabela perfis + função nick_disponivel)
  const rpc = await pedir("/rest/v1/rpc/nick_disponivel", { method: "POST", body: JSON.stringify({ p_nick: "teste_conexao" }) });
  if (rpc.status === 200 && typeof rpc.corpo === "boolean") ok("Migração 001 aplicada (função nick_disponivel respondeu).");
  else ruim("Migração 001 NÃO aplicada: rode supabase/migrations/001_perfis.sql no SQL Editor.");

  // 4. migração 002 (colunas novas do perfil)
  const cols = await pedir("/rest/v1/perfis?select=numero,bio,avatar_url&limit=1");
  if (cols.status === 200) ok("Migração 002 aplicada (colunas bio, foto e identificador existem).");
  else if (cols.corpo?.code === "42703") ruim("Migração 002 NÃO aplicada: rode supabase/migrations/002_perfil_publico.sql.");
  else ruim(`Não consegui conferir a tabela perfis (HTTP ${cols.status}: ${cols.corpo?.message || ""}).`);

  // 5. migração 003 (amigos, conversas, notificações, chamadas)
  const social = await pedir("/rest/v1/rpc/meus_contatos", { method: "POST", body: "{}" });
  if (social.corpo?.code === "PGRST202" || social.status === 404) ruim("Migração 003 NÃO aplicada: rode supabase/migrations/003_social.sql.");
  else if (social.status === 401 || social.status === 403 || social.corpo?.code === "42501") ok("Migração 003 aplicada (funções sociais existem e estão fechadas para visitantes).");
  else aviso(`Migração 003: resposta inesperada (HTTP ${social.status}: ${social.corpo?.message || ""}).`);

  // 6. migração 004 (chamadas em grupo)
  const grupo = await pedir("/rest/v1/rpc/entrar_na_chamada", { method: "POST", body: JSON.stringify({ p_chamada: "00000000-0000-0000-0000-000000000000" }) });
  if (grupo.corpo?.code === "PGRST202" || grupo.status === 404) ruim("Migração 004 NÃO aplicada: rode supabase/migrations/004_chamadas_grupo.sql.");
  else if (grupo.status === 401 || grupo.status === 403 || grupo.corpo?.code === "42501") ok("Migração 004 aplicada (chamadas em grupo, fechadas para visitantes).");
  else aviso(`Migração 004: resposta inesperada (HTTP ${grupo.status}: ${grupo.corpo?.message || ""}).`);

  // 7. Storage (bucket de fotos)
  const bucket = await pedir("/storage/v1/object/public/avatares/__teste_inexistente__.webp");
  const msg = JSON.stringify(bucket.corpo || "");
  if (/bucket not found/i.test(msg)) ruim("Bucket 'avatares' não existe: ele é criado pela migração 002.");
  else ok("Storage respondeu e o bucket 'avatares' existe.");
} catch (e) {
  ruim("Sem conexão com o Supabase: " + e.message);
}

console.log(falhas ? `\n${falhas} problema(s) encontrado(s).` : "\nTudo certo com a conexão. Agora teste cadastro e login pelo site.");
aviso("Cadastro, login, sessão e envio de foto são testados pelo site (precisam de um e-mail real).");
process.exit(falhas ? 1 : 0);
