// =====================================================================
//  CONVERSAS — mensagens privadas entre amigos, salvas no Supabase.
//  • novas mensagens chegam por Realtime (postgres_changes, com RLS)
//  • "digitando…" vai pelo canal privado conversa:<id> (broadcast)
//  • imagens ficam no bucket PRIVADO "conversas" e aparecem com links
//    temporários assinados (só os participantes conseguem gerar)
// =====================================================================
import { supabase } from "../lib/supabase.js";
import { falhar } from "./social.js";

export const LIMITE_TEXTO = 4000;
export const LIMITE_IMAGEM_MB = 8;
const POR_PAGINA = 50;

export async function abrirConversa(amigoId) {
  const { data, error } = await supabase.rpc("abrir_conversa", { p_amigo: amigoId });
  if (error) falhar(error);
  return data;
}

export async function minhasConversas() {
  const { data, error } = await supabase.rpc("minhas_conversas");
  if (error) falhar(error);
  return data || [];
}

/** Mensagens mais recentes (ou anteriores a `antesDe`, para carregar o histórico). */
export async function carregarMensagens(conversaId, antesDe = null) {
  let q = supabase.from("mensagens").select("id, conversa_id, autor_id, texto, imagem, criado_em")
    .eq("conversa_id", conversaId).order("criado_em", { ascending: false }).limit(POR_PAGINA);
  if (antesDe) q = q.lt("criado_em", antesDe);
  const { data, error } = await q;
  if (error) falhar(error);
  return { mensagens: (data || []).reverse(), temMais: (data || []).length === POR_PAGINA };
}

export async function enviarTexto(conversaId, texto) {
  const limpo = texto.trim();
  if (!limpo) return null;
  if (limpo.length > LIMITE_TEXTO) throw new Error("A mensagem passou de " + LIMITE_TEXTO + " caracteres.");
  const { data, error } = await supabase.from("mensagens").insert({ conversa_id: conversaId, texto: limpo })
    .select("id, conversa_id, autor_id, texto, imagem, criado_em").single();
  if (error) {
    if (error.code === "42501") throw new Error("Vocês não são mais amigos: não dá para enviar mensagens.");
    falhar(error);
  }
  return data;
}

// reduz a imagem no navegador (máx. 1600 px) e remove metadados como localização
async function prepararImagem(arquivo) {
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(arquivo.type)) throw new Error("Envie uma imagem PNG, JPG, WEBP ou GIF.");
  if (arquivo.size > 20 * 1024 * 1024) throw new Error("Imagem grande demais (máx. 20 MB antes de reduzir).");
  if (arquivo.type === "image/gif" && arquivo.size <= LIMITE_IMAGEM_MB * 1024 * 1024) return { blob: arquivo, tipo: "image/gif", ext: "gif" }; // mantém animação
  let bmp;
  try { bmp = await createImageBitmap(arquivo); } catch { throw new Error("Não consegui abrir essa imagem."); }
  const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  let blob = await new Promise((ok) => c.toBlob(ok, "image/webp", 0.85));
  if (blob?.type === "image/webp") return { blob, tipo: "image/webp", ext: "webp" };
  blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.87));
  return { blob, tipo: "image/jpeg", ext: "jpg" };
}

export async function enviarImagem(conversaId, arquivo) {
  const { blob, tipo, ext } = await prepararImagem(arquivo);
  if (blob.size > LIMITE_IMAGEM_MB * 1024 * 1024) throw new Error("A imagem ficou maior que " + LIMITE_IMAGEM_MB + " MB.");
  const caminho = conversaId + "/" + crypto.randomUUID() + "." + ext;
  const { error } = await supabase.storage.from("conversas").upload(caminho, blob, { contentType: tipo, upsert: false });
  if (error) {
    if (/bucket not found/i.test(error.message || "")) throw new Error("O armazenamento de imagens não existe: rode a migração 003.");
    falhar(error);
  }
  const { data, error: e2 } = await supabase.from("mensagens").insert({ conversa_id: conversaId, imagem: caminho })
    .select("id, conversa_id, autor_id, texto, imagem, criado_em").single();
  if (e2) { await supabase.storage.from("conversas").remove([caminho]); falhar(e2); }
  return data;
}

// links assinados ficam guardados por 50 min (valem 1 h)
const cacheLinks = new Map();
export async function linksDasImagens(caminhos) {
  const faltam = [...new Set(caminhos)].filter((c) => !cacheLinks.has(c) || cacheLinks.get(c).ate < Date.now());
  if (faltam.length) {
    const { data, error } = await supabase.storage.from("conversas").createSignedUrls(faltam, 3600);
    if (error) falhar(error);
    for (const item of data || []) if (item.signedUrl) cacheLinks.set(item.path, { url: item.signedUrl, ate: Date.now() + 50 * 60 * 1000 });
  }
  return new Map(caminhos.map((c) => [c, cacheLinks.get(c)?.url]));
}

export async function marcarComoLida(conversaId) {
  const { error } = await supabase.rpc("marcar_conversa_lida", { p_conversa: conversaId });
  if (error) falhar(error);
}

/** Toda mensagem nova de qualquer conversa minha (o RLS filtra no servidor). */
export function aoChegarMensagem(callback) {
  const canal = supabase.channel("mensagens-" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "mensagens" }, (p) => callback(p.new))
    .subscribe();
  return () => supabase.removeChannel(canal);
}

/** Canal da conversa para o "digitando…". */
export function canalDigitando(conversaId, meuId, aoAlguemDigitar) {
  const canal = supabase.channel("conversa:" + conversaId, { config: { private: true, broadcast: { self: false } } });
  canal.on("broadcast", { event: "digitando" }, ({ payload }) => { if (payload?.id !== meuId) aoAlguemDigitar(payload.id); }).subscribe();
  let ultimo = 0;
  return {
    avisar() {
      if (Date.now() - ultimo < 2500) return;
      ultimo = Date.now();
      canal.send({ type: "broadcast", event: "digitando", payload: { id: meuId } });
    },
    sair() { supabase.removeChannel(canal); },
  };
}
