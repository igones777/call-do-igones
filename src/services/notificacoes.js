// =====================================================================
//  NOTIFICAÇÕES — criadas pelo banco (gatilhos da migração 003) quando
//  chega pedido de amizade, mensagem ou chamada. Aqui só lemos, marcamos
//  como lidas e escutamos as novas em tempo real.
// =====================================================================
import { supabase } from "../lib/supabase.js";
import { falhar } from "./social.js";

export async function minhasNotificacoes() {
  const { data, error } = await supabase.rpc("minhas_notificacoes", { p_limite: 50 });
  if (error) falhar(error);
  return data || [];
}

export async function contarNaoLidas() {
  const { count, error } = await supabase.from("notificacoes").select("id", { count: "exact", head: true }).is("lida_em", null);
  if (error) falhar(error);
  return count || 0;
}

export async function marcarTodasLidas() {
  const { error } = await supabase.from("notificacoes").update({ lida_em: new Date().toISOString() }).is("lida_em", null);
  if (error) falhar(error);
}

export async function apagarNotificacao(id) {
  const { error } = await supabase.from("notificacoes").delete().eq("id", id);
  if (error) falhar(error);
}

export async function limparLidas() {
  const { error } = await supabase.from("notificacoes").delete().not("lida_em", "is", null);
  if (error) falhar(error);
}

/** Notificações novas e mudanças (ex.: marcadas como lidas em outra aba). */
export function aoMudarNotificacoes(meuId, callback) {
  const canal = supabase.channel("notificacoes-" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table: "notificacoes", filter: "perfil_id=eq." + meuId }, callback)
    .subscribe();
  return () => supabase.removeChannel(canal);
}
