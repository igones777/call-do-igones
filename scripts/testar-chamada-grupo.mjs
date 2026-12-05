// =====================================================================
//  Teste REAL de chamada em grupo com TRÊS contas (banco, regras de
//  acesso, tempo real, presença e sinalização no Supabase):
//    npm run testar-chamada-grupo
//  Pede e-mail e senha de três contas confirmadas (não salva nada).
//  A conta A precisa ser amiga de B e de C; se não for, o teste cria a
//  amizade e desfaz no fim. O áudio/vídeo em si é testado por
//  "npm run testar-malha".
// =====================================================================
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(new URL("../.env", import.meta.url), "utf8").split(/\r?\n/)
  .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]));
const novo = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function credenciais(rotulo) {
  const e = process.env["TESTE_" + rotulo + "_EMAIL"], s = process.env["TESTE_" + rotulo + "_SENHA"];
  if (e && s) return { email: e, senha: s };
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const email = await rl.question(`E-mail da conta ${rotulo}: `), senha = await rl.question(`Senha da conta ${rotulo}: `);
  rl.close();
  return { email: email.trim(), senha };
}

let falhas = 0;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function etapa(nome, fn) {
  try { const r = await fn(); console.log("✓ " + nome); return r; }
  catch (e) { falhas++; console.log("✗ " + nome + " → " + (e.message || e)); return undefined; }
}
const exigir = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
async function ate(cond, ms, oque) { const fim = Date.now() + ms; while (Date.now() < fim) { if (await cond()) return; await esperar(250); } throw new Error(oque + " não aconteceu em " + ms / 1000 + " s"); }
function assinar(canal) {
  return new Promise((ok, erro) => { const t = setTimeout(() => erro(new Error("canal não conectou")), 10000);
    canal.subscribe((s) => { if (s === "SUBSCRIBED") { clearTimeout(t); ok(canal); } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") { clearTimeout(t); erro(new Error("sem permissão (" + s + ")")); } }); });
}

const A = novo(), B = novo(), C = novo(), visitante = novo();
const contas = { A, B, C };
const u = {}, p = {};
for (const r of ["A", "B", "C"]) {
  const c = await credenciais(r);
  u[r] = await etapa(`Login da conta ${r}`, async () => exigir(await contas[r].auth.signInWithPassword({ email: c.email, password: c.senha })).user);
}
if (!u.A || !u.B || !u.C) { console.log("\nSem as três contas logadas não dá para continuar."); process.exit(1); }
for (const r of ["A", "B", "C"]) p[r] = exigir(await contas[r].from("perfis").select("id,nick").eq("id", u[r].id).single());
console.log(`  A = @${p.A.nick}   B = @${p.B.nick}   C = @${p.C.nick}\n`);

// amizades necessárias (A–B e A–C)
const criadas = [];
for (const r of ["B", "C"]) {
  const c = exigir(await A.rpc("meus_contatos")).find((x) => x.perfil_id === u[r].id);
  if (c?.situacao === "amigo") continue;
  await etapa(`Preparar: A e ${r} viram amigos`, async () => {
    if (c?.situacao !== "enviado") exigir(await A.rpc("enviar_pedido", { p_nick: p[r].nick }));
    const pedido = exigir(await contas[r].rpc("meus_contatos")).find((x) => x.perfil_id === u.A.id);
    if (pedido?.situacao === "recebido") exigir(await contas[r].rpc("responder_pedido", { p_id: pedido.amizade_id, p_aceitar: true }));
    criadas.push(r);
  });
}
const bcAmigos = exigir(await B.rpc("meus_contatos")).some((x) => x.perfil_id === u.C.id && x.situacao === "amigo");

// tempo real: convites chegando para B e C
const convites = { B: [], C: [] };
for (const r of ["B", "C"]) {
  const canal = contas[r].channel("t-conv-" + r).on("postgres_changes", { event: "*", schema: "public", table: "chamada_participantes", filter: "perfil_id=eq." + u[r].id }, (x) => convites[r].push(x.new));
  await etapa(`Tempo real: ${r} escutando convites de chamada`, () => assinar(canal));
}
await esperar(1000);

const conversa = exigir(await A.rpc("abrir_conversa", { p_amigo: u.B.id }));
const chamada = await etapa("A liga para B (vídeo)", async () => exigir(await A.rpc("iniciar_chamada", { p_conversa: conversa, p_tipo: "video" })));
await etapa("B vê a chamada tocando em tempo real", () => ate(() => convites.B.some((x) => x.chamada_id === chamada && x.status === "chamando"), 8000, "convite para B"));
await etapa("Segurança: C ainda não consegue entrar no canal da chamada", async () => {
  const canal = C.channel("chamada:" + chamada, { config: { private: true } });
  try { await assinar(canal); throw new Error("entrou sem ser convidada"); } catch (e) { if (e.message.startsWith("entrou")) throw e; } finally { C.removeChannel(canal); }
});
await etapa("Segurança: C não consegue entrar na chamada sem convite", async () => { const { error } = await C.rpc("entrar_na_chamada", { p_chamada: chamada }); if (!error) throw new Error("entrou"); });
await etapa("B atende e a chamada fica \"aceita\"", async () => {
  exigir(await B.rpc("entrar_na_chamada", { p_chamada: chamada }));
  const c = exigir(await A.from("chamadas").select("status").eq("id", chamada).single());
  if (c.status !== "aceita") throw new Error(c.status);
});
if (!bcAmigos) await etapa("Segurança: B não pode chamar C (não são amigos)", async () => { const { error } = await B.rpc("convidar_para_chamada", { p_chamada: chamada, p_amigo: u.C.id }); if (!error) throw new Error("convidou"); });
await etapa("A chama C para a chamada em andamento", async () => exigir(await A.rpc("convidar_para_chamada", { p_chamada: chamada, p_amigo: u.C.id })));
await etapa("C recebe o convite em tempo real", () => ate(() => convites.C.some((x) => x.chamada_id === chamada && x.status === "chamando"), 8000, "convite para C"));
await etapa("C recebeu a notificação de chamada", async () => {
  await ate(async () => exigir(await C.from("notificacoes").select("dados").eq("tipo", "chamada").order("criado_em", { ascending: false }).limit(5)).some((n) => n.dados?.chamada === chamada), 6000, "notificação");
});
await etapa("C entra na chamada", async () => exigir(await C.rpc("entrar_na_chamada", { p_chamada: chamada })));
await etapa("As 3 pessoas aparecem como \"na chamada\"", async () => {
  const lista = exigir(await B.rpc("participantes_da_chamada", { p_chamada: chamada }));
  const na = lista.filter((x) => x.status === "na_chamada").map((x) => x.nick);
  if (na.length !== 3) throw new Error("na chamada: " + na.join(", "));
});

// sinalização real no Supabase: presença + mensagens entre os 3
const canais = {};
await etapa("Os 3 entram no canal privado da chamada (presença)", async () => {
  for (const r of ["A", "B", "C"]) {
    canais[r] = contas[r].channel("chamada:" + chamada, { config: { private: true, broadcast: { self: false }, presence: { key: u[r].id } } });
    canais[r].recebidas = [];
    canais[r].on("broadcast", { event: "sinal" }, ({ payload }) => canais[r].recebidas.push(payload));
    await assinar(canais[r]);
    await canais[r].track({ desde: Date.now() });
  }
  await ate(() => ["A", "B", "C"].every((r) => Object.keys(canais[r].presenceState()).length === 3), 10000, "presença dos 3");
});
await etapa("Mensagem de sinalização de A chega para B e C ao mesmo tempo", async () => {
  await canais.A.send({ type: "broadcast", event: "sinal", payload: { tipo: "teste", de: u.A.id } });
  await ate(() => canais.B.recebidas.some((m) => m.tipo === "teste") && canais.C.recebidas.some((m) => m.tipo === "teste"), 6000, "entrega");
});
await etapa("Segurança: visitante sem login não entra no canal", async () => {
  const canal = visitante.channel("chamada:" + chamada, { config: { private: true } });
  try { await assinar(canal); throw new Error("entrou"); } catch (e) { if (e.message === "entrou") throw e; } finally { visitante.removeChannel(canal); }
});

await etapa("B sai: a chamada continua com A e C", async () => {
  exigir(await B.rpc("sair_da_chamada", { p_chamada: chamada }));
  canais.B.untrack(); B.removeChannel(canais.B);
  const c = exigir(await A.from("chamadas").select("status").eq("id", chamada).single());
  if (c.status !== "aceita") throw new Error("status virou " + c.status);
  await ate(() => Object.keys(canais.A.presenceState()).length === 2, 8000, "B sumir da presença");
});
await etapa("C sai: sobrou só A, a chamada é encerrada", async () => {
  exigir(await C.rpc("sair_da_chamada", { p_chamada: chamada }));
  const c = exigir(await A.from("chamadas").select("status").eq("id", chamada).single());
  if (c.status !== "encerrada") throw new Error("status: " + c.status);
});
for (const r of ["A", "C"]) contas[r].removeChannel(canais[r]);

await etapa("Nova chamada recusada por B termina como \"recusada\"", async () => {
  const id = exigir(await A.rpc("iniciar_chamada", { p_conversa: conversa, p_tipo: "voz" }));
  exigir(await B.rpc("recusar_chamada", { p_chamada: id }));
  const c = exigir(await A.from("chamadas").select("status").eq("id", id).single());
  if (c.status !== "recusada") throw new Error(c.status);
});

for (const r of criadas) await etapa(`Limpeza: desfaz a amizade de teste A–${r}`, async () => exigir(await A.rpc("remover_amigo", { p_amigo: u[r].id })));
for (const c of [A, B, C]) c.removeAllChannels();
console.log(falhas ? `\n${falhas} teste(s) falharam.` : "\nTodos os testes de chamada em grupo com 3 contas passaram.");
process.exit(falhas ? 1 : 0);
