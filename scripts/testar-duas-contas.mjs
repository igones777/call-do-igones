// =====================================================================
//  Teste REAL entre duas contas (banco, RLS, tempo real e Storage):
//    npm run testar-duas-contas
//  Pede o e-mail e a senha de DUAS contas de teste já confirmadas. As
//  senhas são digitadas no terminal e não ficam salvas em lugar nenhum.
//  O teste cria uma amizade, troca mensagens/imagem, liga e desliga.
//  No fim, desfaz a amizade de teste (as mensagens ficam no histórico).
// =====================================================================
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(new URL("../.env", import.meta.url), "utf8").split(/\r?\n/)
  .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]));
const URL_SB = env.VITE_SUPABASE_URL, CHAVE = env.VITE_SUPABASE_ANON_KEY;

async function credenciais(rotulo) {
  const e = process.env["TESTE_" + rotulo + "_EMAIL"], s = process.env["TESTE_" + rotulo + "_SENHA"];
  if (e && s) return { email: e, senha: s };
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const email = await rl.question(`E-mail da conta ${rotulo}: `);
  const senha = await rl.question(`Senha da conta ${rotulo}: `);
  rl.close();
  return { email: email.trim(), senha };
}

let falhas = 0;
const ok = (t) => console.log("✓ " + t);
const ruim = (t, e) => { falhas++; console.log("✗ " + t + (e ? " → " + (e.message || e) : "")); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function etapa(nome, fn) { try { const r = await fn(); ok(nome); return r; } catch (e) { ruim(nome, e); return undefined; } }
const exigir = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

function esperarEvento(registrar, ms = 8000) {
  return new Promise((ok, erro) => { const t = setTimeout(() => erro(new Error("não chegou em " + ms / 1000 + " s")), ms); registrar((v) => { clearTimeout(t); ok(v); }); });
}
function assinar(canal) {
  return new Promise((ok, erro) => { const t = setTimeout(() => erro(new Error("canal não conectou")), 10000);
    canal.subscribe((s, e) => { if (s === "SUBSCRIBED") { clearTimeout(t); ok(canal); } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") { clearTimeout(t); erro(e || new Error(s)); } }); });
}

const novo = () => createClient(URL_SB, CHAVE, { auth: { persistSession: false, autoRefreshToken: false } });
const A = novo(), B = novo(), visitante = novo();

const ca = await credenciais("A"), cb = await credenciais("B");
const ua = await etapa("Login da conta A", async () => exigir(await A.auth.signInWithPassword({ email: ca.email, password: ca.senha })).user);
const ub = await etapa("Login da conta B", async () => exigir(await B.auth.signInWithPassword({ email: cb.email, password: cb.senha })).user);
if (!ua || !ub) { console.log("\nSem as duas contas logadas não dá para continuar."); process.exit(1); }
const pa = exigir(await A.from("perfis").select("*").eq("id", ua.id).single());
const pb = exigir(await B.from("perfis").select("*").eq("id", ub.id).single());
console.log(`  A = @${pa.nick}   B = @${pb.nick}`);

// limpa amizade antiga entre as duas contas de teste (para começar do zero)
await A.rpc("remover_amigo", { p_amigo: ub.id });

// tempo real em B: notificações
const notifsB = [];
const canalNotifB = B.channel("t-notif-b").on("postgres_changes", { event: "INSERT", schema: "public", table: "notificacoes", filter: "perfil_id=eq." + ub.id }, (p) => notifsB.push(p.new));
await etapa("Tempo real: B escutando notificações", () => assinar(canalNotifB));
await esperar(800);

await etapa("Segurança: visitante sem login não lê amizades nem mensagens", async () => {
  const r1 = await visitante.from("amizades").select("id").limit(1), r2 = await visitante.from("mensagens").select("id").limit(1);
  if (!r1.error && r1.data?.length) throw new Error("visitante leu amizades");
  if (!r2.error && r2.data?.length) throw new Error("visitante leu mensagens");
});

await etapa("Busca por @nick encontra a conta B", async () => {
  const d = exigir(await A.from("perfis").select("id,nick").ilike("nick", pb.nick.slice(0, 3) + "%"));
  if (!d.some((p) => p.id === ub.id)) throw new Error("não achou");
});
await etapa("A envia pedido de amizade para B", async () => { const r = exigir(await A.rpc("enviar_pedido", { p_nick: pb.nick })); if (r !== "enviado") throw new Error("resposta: " + r); });
await etapa("Pedido duplicado é recusado pelo banco", async () => { const { error } = await A.rpc("enviar_pedido", { p_nick: pb.nick }); if (!error) throw new Error("aceitou duplicado"); });
await etapa("B recebeu a notificação do pedido em tempo real", async () => { for (let i = 0; i < 40 && !notifsB.some((n) => n.tipo === "pedido"); i++) await esperar(200); if (!notifsB.some((n) => n.tipo === "pedido")) throw new Error("não chegou"); });

const pedido = await etapa("B vê o pedido como recebido", async () => {
  const c = exigir(await B.rpc("meus_contatos")).find((x) => x.perfil_id === ua.id);
  if (c?.situacao !== "recebido") throw new Error("situação: " + c?.situacao); return c;
});
await etapa("Segurança: A não consegue aceitar o próprio pedido", async () => { const { error } = await A.rpc("responder_pedido", { p_id: pedido.amizade_id, p_aceitar: true }); if (!error) throw new Error("aceitou"); });
await etapa("B aceita o pedido", async () => exigir(await B.rpc("responder_pedido", { p_id: pedido.amizade_id, p_aceitar: true })));
await etapa("A e B agora são amigos", async () => { const c = exigir(await A.rpc("meus_contatos")).find((x) => x.perfil_id === ub.id); if (c?.situacao !== "amigo") throw new Error(c?.situacao); });

const conversa = await etapa("A abre a conversa privada com B", async () => exigir(await A.rpc("abrir_conversa", { p_amigo: ub.id })));
await etapa("B abre a mesma conversa (sem duplicar)", async () => { const c = exigir(await B.rpc("abrir_conversa", { p_amigo: ua.id })); if (c !== conversa) throw new Error("conversa diferente"); });

// tempo real: mensagem e "digitando"
const canalMsgB = B.channel("t-msg-b");
let recebida = null;
canalMsgB.on("postgres_changes", { event: "INSERT", schema: "public", table: "mensagens" }, (p) => { recebida = p.new; });
await etapa("Tempo real: B escutando mensagens", () => assinar(canalMsgB));
await esperar(800);
const texto = "Teste do CALL DO IGONES às " + new Date().toLocaleTimeString("pt-BR") + " 🎉";
await etapa("A envia mensagem com emoji", async () => exigir(await A.from("mensagens").insert({ conversa_id: conversa, texto }).select().single()));
await etapa("B recebeu a mensagem instantaneamente (Realtime)", async () => { for (let i = 0; i < 40 && !recebida; i++) await esperar(200); if (recebida?.texto !== texto) throw new Error("não chegou"); });
await etapa("Mensagem salva no histórico", async () => { const d = exigir(await B.from("mensagens").select("texto").eq("conversa_id", conversa).order("criado_em", { ascending: false }).limit(1)); if (d[0]?.texto !== texto) throw new Error("não achou"); });
await etapa("B tem 1 mensagem não lida", async () => { const c = exigir(await B.rpc("minhas_conversas")).find((x) => x.conversa_id === conversa); if (!(c?.nao_lidas >= 1)) throw new Error("não lidas: " + c?.nao_lidas); });
await etapa("B marca como lida e o contador zera", async () => { exigir(await B.rpc("marcar_conversa_lida", { p_conversa: conversa })); const c = exigir(await B.rpc("minhas_conversas")).find((x) => x.conversa_id === conversa); if (c.nao_lidas !== 0) throw new Error("ainda " + c.nao_lidas); });
await etapa("Segurança: A não consegue enviar mensagem se passando por B", async () => { const { error } = await A.from("mensagens").insert({ conversa_id: conversa, texto: "falsa", autor_id: ub.id }); if (!error) throw new Error("aceitou"); });

await etapa("Indicador \"digitando\" chega pelo canal privado", async () => {
  const ra = A.channel("conversa:" + conversa, { config: { private: true } });
  const rb = B.channel("conversa:" + conversa, { config: { private: true } });
  let chegou = false;
  rb.on("broadcast", { event: "digitando" }, () => { chegou = true; });
  await assinar(ra); await assinar(rb); await esperar(500);
  await ra.send({ type: "broadcast", event: "digitando", payload: { id: ua.id } });
  for (let i = 0; i < 25 && !chegou; i++) await esperar(200);
  A.removeChannel(ra); B.removeChannel(rb);
  if (!chegou) throw new Error("não chegou");
});
await etapa("Segurança: visitante não entra no canal privado da conversa", async () => {
  const rv = visitante.channel("conversa:" + conversa, { config: { private: true } });
  try { await assinar(rv); throw new Error("entrou"); } catch (e) { if (e.message === "entrou") throw e; } finally { visitante.removeChannel(rv); }
});

// Storage: imagem na conversa (PNG 1x1)
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const caminho = conversa + "/teste-" + Date.now() + ".png";
await etapa("A envia imagem para a conversa (Storage privado)", async () => {
  exigir(await A.storage.from("conversas").upload(caminho, png, { contentType: "image/png" }));
  exigir(await A.from("mensagens").insert({ conversa_id: conversa, imagem: caminho }).select().single());
});
await etapa("B consegue ver a imagem (link assinado)", async () => { const d = exigir(await B.storage.from("conversas").createSignedUrl(caminho, 60)); const r = await fetch(d.signedUrl); if (!r.ok) throw new Error("HTTP " + r.status); });
await etapa("Segurança: visitante não vê a imagem", async () => { const { data } = await visitante.storage.from("conversas").createSignedUrl(caminho, 60); if (data?.signedUrl) throw new Error("gerou link"); });

// chamadas: registro + sinalização
const canalChB = B.channel("t-ch-b");
let chamadaRecebida = null;
canalChB.on("postgres_changes", { event: "INSERT", schema: "public", table: "chamadas" }, (p) => { chamadaRecebida = p.new; });
await etapa("Tempo real: B escutando chamadas", () => assinar(canalChB));
await esperar(800);
const chamada = await etapa("A liga para B (vídeo)", async () => exigir(await A.rpc("iniciar_chamada", { p_conversa: conversa, p_tipo: "video" })));
await etapa("B recebe a chamada tocando em tempo real", async () => { for (let i = 0; i < 40 && !chamadaRecebida; i++) await esperar(200); if (chamadaRecebida?.id !== chamada) throw new Error("não chegou"); });
await etapa("Sinalização WebRTC passa pelo canal privado da chamada", async () => {
  const sa = A.channel("chamada:" + chamada, { config: { private: true } }), sb = B.channel("chamada:" + chamada, { config: { private: true } });
  let oferta = null;
  sb.on("broadcast", { event: "sinal" }, ({ payload }) => { oferta = payload; });
  await assinar(sa); await assinar(sb); await esperar(500);
  await sa.send({ type: "broadcast", event: "sinal", payload: { tipo: "teste" } });
  for (let i = 0; i < 25 && !oferta; i++) await esperar(200);
  A.removeChannel(sa); B.removeChannel(sb);
  if (oferta?.tipo !== "teste") throw new Error("não chegou");
});
await etapa("B atende", async () => exigir(await B.rpc("atualizar_chamada", { p_id: chamada, p_status: "aceita" })));
await etapa("A desliga e a chamada fica registrada como encerrada", async () => {
  exigir(await A.rpc("atualizar_chamada", { p_id: chamada, p_status: "encerrada" }));
  const c = exigir(await B.from("chamadas").select("status").eq("id", chamada).single());
  if (c.status !== "encerrada") throw new Error(c.status);
});
await etapa("Chamada recusada gera o estado certo", async () => {
  const id2 = exigir(await A.rpc("iniciar_chamada", { p_conversa: conversa, p_tipo: "voz" }));
  exigir(await B.rpc("atualizar_chamada", { p_id: id2, p_status: "recusada" }));
});
await etapa("Notificações de pedido, mensagem e chamada chegaram para B", async () => {
  const tipos = new Set(notifsB.map((n) => n.tipo));
  for (const t of ["pedido", "mensagem", "chamada"]) if (!tipos.has(t)) throw new Error("faltou " + t);
});

// presença
await etapa("Presença: A vê B online", async () => {
  const pa2 = A.channel("presenca", { config: { private: true, presence: { key: ua.id } } });
  const pb2 = B.channel("presenca", { config: { private: true, presence: { key: ub.id } } });
  await assinar(pa2); await assinar(pb2);
  await pb2.track({ status: "online" });
  for (let i = 0; i < 30 && !pa2.presenceState()[ub.id]; i++) await esperar(200);
  const visto = pa2.presenceState()[ub.id];
  A.removeChannel(pa2); B.removeChannel(pb2);
  if (!visto) throw new Error("não apareceu");
});

await etapa("Remover amizade bloqueia novas mensagens", async () => {
  exigir(await A.rpc("remover_amigo", { p_amigo: ub.id }));
  const { error } = await B.from("mensagens").insert({ conversa_id: conversa, texto: "depois de remover" });
  if (!error) throw new Error("conseguiu enviar");
});

for (const c of [A, B]) c.removeAllChannels();
console.log(falhas ? `\n${falhas} teste(s) falharam.` : "\nTodos os testes entre as duas contas passaram.");
process.exit(falhas ? 1 : 0);
