// =====================================================================
//  PERFIS — dados públicos de cada conta (nick único, nome de exibição).
//  Base para as próximas etapas (amigos, mensagens, chamadas).
// =====================================================================
import { supabase } from "../lib/supabase.js";
import { mensagemDeErro } from "./auth.js";

export async function meuPerfil(usuarioId) {
  const { data, error } = await supabase.from("perfis").select("id, nick, nome_exibicao, criado_em").eq("id", usuarioId).single();
  if (error) throw new Error(mensagemDeErro(error));
  return data;
}

export async function atualizarNomeExibicao(usuarioId, nome) {
  nome = (nome || "").trim().slice(0, 32);
  const { error } = await supabase.from("perfis").update({ nome_exibicao: nome || null }).eq("id", usuarioId);
  if (error) throw new Error(mensagemDeErro(error));
  return nome;
}
