// =====================================================================
//  Roda tests/malha.html num Chrome automatizado (sem janela) com
//  microfone e câmera de teste, e mostra o resultado.
//    1) npm run dev   (em outro terminal)
//    2) npm run testar-malha
// =====================================================================
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((c) => c && existsSync(c));
if (!CHROME) { console.log("✗ Chrome não encontrado (defina a variável CHROME)."); process.exit(1); }

const PORTA = 9341, PAGINA = process.env.PAGINA || "http://localhost:5173/tests/malha.html";
const perfil = mkdtempSync(join(tmpdir(), "malha-"));
const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORTA}`, `--user-data-dir=${perfil}`, "--window-size=1920,1080",
  "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--auto-accept-this-tab-capture",
  "--auto-select-tab-capture-source-by-title=Teste da malha",
  "--autoplay-policy=no-user-gesture-required", "--no-first-run", "--mute-audio=false", "about:blank",
], { stdio: "ignore" });

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
try {
  let alvo;
  for (let i = 0; i < 40 && !alvo; i++) {
    await esperar(250);
    try { alvo = await (await fetch(`http://127.0.0.1:${PORTA}/json/new?${encodeURIComponent(PAGINA)}`, { method: "PUT" })).json(); } catch {}
  }
  if (!alvo) throw new Error("Chrome não abriu.");
  ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((ok) => ws.addEventListener("open", ok, { once: true }));
  let seq = 0; const pend = new Map();
  ws.addEventListener("message", ({ data }) => { const m = JSON.parse(data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") console.log("  [console]", m.params.args.map((a) => a.value ?? a.description).join(" ")); });
  const cdp = (method, params = {}) => new Promise((ok) => { const id = ++seq; pend.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  await cdp("Runtime.enable");
  await esperar(2500);
  for (const etapa of ["etapaEntrar", "etapaCompartilhar", "etapaTransmissao", "etapaIndependencia", "etapaSomDoPc", "etapaCanalCai", "etapaSaiEntra"]) {
    console.log("\n— " + etapa.replace("etapa", ""));
    const r = await cdp("Runtime.evaluate", { expression: `window.${etapa}().then(() => "ok", (e) => "ERRO: " + e.message)`, awaitPromise: true, userGesture: true, returnByValue: true });
    const res = r.result?.result?.value ?? JSON.stringify(r.result?.exceptionDetails || r.error);
    if (res !== "ok") console.log("  " + res);
    const lista = (await cdp("Runtime.evaluate", { expression: "JSON.stringify(window.resultados.splice(0))", returnByValue: true })).result.result.value;
    for (const x of JSON.parse(lista || "[]")) console.log(`${x.ok ? "✓" : "✗"} ${x.nome}${x.detalhe ? "  (" + x.detalhe + ")" : ""}`), x.ok || (process.exitCode = 1);
    if (process.env.DEPURAR) console.log((await cdp("Runtime.evaluate", { expression: "window.depurar()", awaitPromise: true, returnByValue: true })).result.result.value);
    if (res !== "ok" || process.env.DEPURAR) { process.exitCode = 1; break; }
  }
} catch (e) {
  console.log("✗ " + e.message); process.exitCode = 1;
} finally {
  ws?.close(); chrome.kill(); await esperar(800);
  try { rmSync(perfil, { recursive: true, force: true }); } catch {}
}
console.log(process.exitCode ? "\nHouve falhas." : "\nTodos os testes de áudio/vídeo com 3 participantes passaram.");
