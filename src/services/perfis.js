// =====================================================================
//  PERFIS — dados PÚBLICOS de cada conta.
//    nick (único, não muda) · número/identificador (#000123, não muda)
//    nome de exibição · bio · foto de perfil
//  O e-mail e os dados de login ficam em auth.users (privado, só o
//  Supabase Auth acessa) e NUNCA são copiados para esta tabela.
//  É a base para amigos, mensagens e chamadas (todos usam perfis.id).
// =====================================================================
import { supabase } from "../lib/supabase.js";
import { mensagemDeErro } from "./auth.js";

const CAMPOS_COMPLETOS = "id, numero, nick, nome_exibicao, bio, avatar_url, criado_em";
const CAMPOS_BASICOS = "id, nick, nome_exibicao, criado_em";
export const LIMITES = { nome: 32, bio: 190, fotoMB: 8 };

const falhar = (erro) => { throw new Error(mensagemDeErro(erro)); };
// coluna inexistente = a migração 002 ainda não foi rodada no Supabase
const faltaMigracao = (erro) => erro && (erro.code === "42703" || /column .* does not exist/i.test(erro.message || ""));

/** Identificador público formatado: 123 → "#000123" */
export const formatarId = (numero) => (numero == null ? "" : "#" + String(numero).padStart(6, "0"));

/** Nome que aparece para os outros (nome de exibição ou, se vazio, o nick). */
export const nomeVisivel = (perfil) => (perfil && (perfil.nome_exibicao || perfil.nick)) || "";

/**
 * Perfil do usuário logado. Se a migração 002 ainda não foi aplicada,
 * devolve só os campos básicos e marca `completo: false` (o app avisa
 * e desativa foto/bio em vez de quebrar).
 */
export async function meuPerfil(usuarioId) {
  let { data, error } = await supabase.from("perfis").select(CAMPOS_COMPLETOS).eq("id", usuarioId).single();
  if (faltaMigracao(error)) {
    ({ data, error } = await supabase.from("perfis").select(CAMPOS_BASICOS).eq("id", usuarioId).single());
    if (error) falhar(error);
    return { ...data, bio: null, avatar_url: null, numero: null, completo: false };
  }
  if (error) falhar(error);
  return { ...data, completo: true };
}

/** Status escolhido (online/ocupado/invisivel). Sem a migração 003, "online". */
export async function meuStatus(usuarioId) {
  const { data, error } = await supabase.from("perfis").select("status_preferido").eq("id", usuarioId).single();
  return (!error && data?.status_preferido) || "online";
}

/** Busca o perfil público de alguém pelo @nick (usado depois por "adicionar amigo"). */
export async function perfilPorNick(nick) {
  const { data, error } = await supabase.from("perfis").select(CAMPOS_COMPLETOS).ilike("nick", nick.replace(/[%_\\]/g, "\\$&")).maybeSingle();
  if (error) falhar(error);
  return data;
}

/** Atualiza nome de exibição e/ou bio. Só o dono consegue (regra RLS no banco). */
export async function atualizarPerfil(usuarioId, { nome_exibicao, bio }) {
  const mudancas = {};
  if (nome_exibicao !== undefined) mudancas.nome_exibicao = nome_exibicao.trim().slice(0, LIMITES.nome) || null;
  if (bio !== undefined) mudancas.bio = bio.trim().slice(0, LIMITES.bio) || null;
  const { error } = await supabase.from("perfis").update(mudancas).eq("id", usuarioId);
  if (error) falhar(error);
  return mudancas;
}

// ---------------------------------------------------------------------
//  FOTO DE PERFIL — recortada em quadrado 256×256 e convertida para WebP
//  no próprio navegador (fica leve e tira dados escondidos da foto, como
//  localização). Salva em avatares/<id-do-usuario>/<data>.webp
// ---------------------------------------------------------------------
async function prepararImagem(arquivo) {
  if (!arquivo || !/^image\/(png|jpe?g|webp|gif)$/.test(arquivo.type)) throw new Error("Escolha uma imagem PNG, JPG, WEBP ou GIF.");
  if (arquivo.size > LIMITES.fotoMB * 1024 * 1024) throw new Error("A imagem é muito grande (máximo " + LIMITES.fotoMB + " MB).");
  let bitmap;
  try { bitmap = await createImageBitmap(arquivo); } catch { throw new Error("Não consegui abrir essa imagem. Tente outra."); }
  const lado = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d").drawImage(bitmap, (bitmap.width - lado) / 2, (bitmap.height - lado) / 2, lado, lado, 0, 0, 256, 256);
  bitmap.close?.();
  const blob = await new Promise((ok) => canvas.toBlob(ok, "image/webp", 0.86));
  if (blob && blob.type === "image/webp") return { blob, tipo: "image/webp", ext: "webp" };
  // navegadores sem WebP no canvas (Safari antigo): usa JPEG
  return { blob: await new Promise((ok) => canvas.toBlob(ok, "image/jpeg", 0.88)), tipo: "image/jpeg", ext: "jpg" };
}

async function limparFotosAntigas(usuarioId, manter) {
  const { data } = await supabase.storage.from("avatares").list(usuarioId, { limit: 100 });
  const velhas = (data || []).map((f) => usuarioId + "/" + f.name).filter((c) => c !== manter);
  if (velhas.length) await supabase.storage.from("avatares").remove(velhas);
}

export async function enviarFoto(usuarioId, arquivo) {
  const { blob, tipo, ext } = await prepararImagem(arquivo);
  const caminho = usuarioId + "/" + Date.now() + "." + ext;
  const { error } = await supabase.storage.from("avatares").upload(caminho, blob, { contentType: tipo, cacheControl: "31536000", upsert: false });
  if (error) {
    if (/bucket not found/i.test(error.message || "")) throw new Error("O armazenamento de fotos ainda não foi criado. Rode a migração 002 no Supabase (veja o LEIA-ME).");
    falhar(error);
  }
  const url = supabase.storage.from("avatares").getPublicUrl(caminho).data.publicUrl;
  const { error: e2 } = await supabase.from("perfis").update({ avatar_url: url }).eq("id", usuarioId);
  if (e2) { await supabase.storage.from("avatares").remove([caminho]); falhar(e2); }
  limparFotosAntigas(usuarioId, caminho).catch(() => {});
  return url;
}

export async function removerFoto(usuarioId) {
  const { error } = await supabase.from("perfis").update({ avatar_url: null }).eq("id", usuarioId);
  if (error) falhar(error);
  limparFotosAntigas(usuarioId, null).catch(() => {});
}
