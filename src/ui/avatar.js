// Avatar (foto ou inicial) com a bolinha de status, e datas relativas.
import { escapar } from "./ui.js";

export const nomeDe = (p) => (p && (p.nome_exibicao || p.nick)) || "Alguém";

/** HTML do avatar. status: online | ocupado | offline | null (sem bolinha) */
export function avatarHtml(p, { tam = 40, status = null, classe = "" } = {}) {
  const st = status ? ` data-status="${status}"` : "";
  const estilo = `style="width:${tam}px;height:${tam}px;font-size:${Math.round(tam * 0.42)}px"`;
  const dentro = p?.avatar_url
    ? `<img src="${escapar(p.avatar_url)}" alt="" referrerpolicy="no-referrer" loading="lazy">`
    : `<span class="inicial">${escapar(nomeDe(p).charAt(0).toUpperCase())}</span>`;
  return `<span class="avatar ${classe}" ${estilo}${st}>${dentro}</span>`;
}

export const TEXTO_STATUS = { online: "Online", ocupado: "Ocupado", offline: "Offline", invisivel: "Invisível" };

export function tempoRelativo(data) {
  const d = new Date(data), seg = (Date.now() - d) / 1000;
  if (seg < 45) return "agora";
  if (seg < 3600) return Math.round(seg / 60) + " min";
  if (seg < 86400) return Math.round(seg / 3600) + " h";
  if (seg < 7 * 86400) return Math.round(seg / 86400) + " d";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export const hora = (data) => new Date(data).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function diaLegivel(data) {
  const d = new Date(data), hoje = new Date(), ontem = new Date(Date.now() - 86400000);
  if (d.toDateString() === hoje.toDateString()) return "Hoje";
  if (d.toDateString() === ontem.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
}
