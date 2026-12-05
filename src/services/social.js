// =====================================================================
//  SOCIAL — amigos, pedidos de amizade, busca por @nick, status e
//  presença (quem está online/ocupado/offline em tempo real).
//  Tudo validado no banco (migração 003): as funções conferem quem está
//  pedindo e as regras RLS só mostram o que é da própria pessoa.
// =====================================================================
import { supabase } from "../lib/supabase.js";
import { mensagemDeErro } from "./auth.js";

// erros das funções do banco (P0001) já vêm em português, prontos para mostrar
export const falhar = (erro) => { throw new Error(erro?.code === "P0001" ? erro.message : mensagemDeErro(erro)); };
export const faltaMigracao003 = (erro) => /could not find the function|does not exist|PGRST202|42883|42P01/i.test((erro?.code || "") + " " + (erro?.message || ""));

/** Amigos, pedidos recebidos e pedidos enviados (uma consulta só). */
export async function meusContatos() {
  const { data, error } = await supabase.rpc("meus_contatos");
  if (error) {
    if (faltaMigracao003(error)) throw new Error("Rode a migração 003 no Supabase (supabase/migrations/003_social.sql) para ativar amigos, conversas e chamadas.");
    falhar(error);
  }
  return data || [];
}

/** Procura pessoas pelo começo do @nick (até 8 resultados, sem você). */
export async function buscarPorNick(termo, meuId) {
  const limpo = termo.trim().replace(/^@/, "");
  if (limpo.length < 2) return [];
  const { data, error } = await supabase.from("perfis")
    .select("id, nick, nome_exibicao, avatar_url, numero")
    .ilike("nick", limpo.replace(/[%_\\]/g, "\\$&") + "%")
    .neq("id", meuId).order("nick").limit(8);
  if (error) falhar(error);
  return data || [];
}

export async function enviarPedido(nick) {
  const { data, error } = await supabase.rpc("enviar_pedido", { p_nick: nick });
  if (error) falhar(error);
  return data; // "enviado" | "aceito"
}
export async function responderPedido(id, aceitar) {
  const { error } = await supabase.rpc("responder_pedido", { p_id: id, p_aceitar: aceitar });
  if (error) falhar(error);
}
export async function cancelarPedido(id) {
  const { error } = await supabase.rpc("cancelar_pedido", { p_id: id });
  if (error) falhar(error);
}
export async function removerAmigo(perfilId) {
  const { error } = await supabase.rpc("remover_amigo", { p_amigo: perfilId });
  if (error) falhar(error);
}

/** Guarda o status escolhido (online | ocupado | invisivel). */
export async function salvarStatus(meuId, status) {
  const { error } = await supabase.from("perfis").update({ status_preferido: status }).eq("id", meuId);
  if (error) falhar(error);
}

/** Avisa quando algo muda nas amizades (pedido novo, aceito, removido). */
export function aoMudarAmizades(callback) {
  const canal = supabase.channel("amizades-" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table: "amizades" }, callback)
    .subscribe();
  return () => supabase.removeChannel(canal);
}

// ---------------------------------------------------------------------
//  PRESENÇA — canal privado "presenca" (só para logados, regra no banco).
//  Cada um anuncia { id, status }. Quem escolheu "invisível" não anuncia,
//  então aparece como offline para todo mundo.
// ---------------------------------------------------------------------
export function entrarNaPresenca(meuId, statusInicial, aoMudar) {
  let status = statusInicial;
  const canal = supabase.channel("presenca", { config: { private: true, presence: { key: meuId } } });
  const mapa = () => {
    const estado = canal.presenceState();
    const r = new Map();
    for (const [id, lista] of Object.entries(estado)) {
      const s = lista.some((x) => x.status === "online") ? "online" : lista[0]?.status || "online";
      r.set(id, s);
    }
    return r;
  };
  const anunciar = () => (status === "invisivel" ? canal.untrack() : canal.track({ status, desde: Date.now() }));
  canal.on("presence", { event: "sync" }, () => aoMudar(mapa()))
    .subscribe((estado) => { if (estado === "SUBSCRIBED") anunciar(); });
  return {
    mudarStatus(novo) { status = novo; anunciar(); },
    sair() { supabase.removeChannel(canal); },
  };
}
