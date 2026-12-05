import { estimar, fmtKz } from "./precos.js";

const SERVICES = ["Fibra Óptica & FTTH","Redes & MPLS","Rádio Ponto-a-Ponto","VoIP & CATV","CCTV & Videovigilância","Controlo de Acesso","Detecção de Incêndio","Consultoria & Suporte","Outro"];
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

let ready = false;
async function ensureTable(db) {
  if (ready) return;
  await db.exec("CREATE TABLE IF NOT EXISTS pedidos (id INTEGER PRIMARY KEY AUTOINCREMENT, criado_em TEXT NOT NULL DEFAULT (datetime('now')), nome TEXT NOT NULL, email TEXT NOT NULL, servico TEXT, mensagem TEXT, pagina TEXT, ip_hash TEXT, email_enviado INTEGER NOT NULL DEFAULT 0)");
  for (const col of ["estimativa TEXT", "detalhes TEXT", "erro_email TEXT"]) { try { await db.exec(`ALTER TABLE pedidos ADD COLUMN ${col}`); } catch (e) { /* já existe */ } }
  ready = true;
}
async function hashIp(ip) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "mdsafenet"));
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function handleContact(request, env) {
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, erro: "Pedido inválido." }, 400); }
  if (clean(b.website, 100)) return json({ ok: true }); // robô: finge sucesso, não guarda

  const nome = clean(b.name, 120), email = clean(b.email, 160), servico = clean(b.service, 80),
        mensagem = clean(b.message, 3000), pagina = clean(b.page, 120);
  if (nome.length < 2 || !validEmail(email) || mensagem.length < 3)
    return json({ ok: false, erro: "Dados em falta ou inválidos." }, 400);
  const servicoFinal = SERVICES.includes(servico) ? servico : "Outro";

  await ensureTable(env.DB);
  const iph = await hashIp(request.headers.get("CF-Connecting-IP") || "0");
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE ip_hash = ? AND criado_em > datetime('now','-1 hour')").bind(iph).first();
  if (recent && recent.n >= 5) return json({ ok: false, erro: "Demasiados pedidos. Tente mais tarde." }, 429);

  const det = b.detalhes && typeof b.detalhes === "object" ? b.detalhes : {};
  const est = estimar(servicoFinal, det, Number(env.CAMBIO_USD) || 912);
  const estTxt = est ? `${fmtKz(est.minimo)} a ${fmtKz(est.maximo)} (${est.resumo})` : "";
  const ins = await env.DB.prepare("INSERT INTO pedidos (nome,email,servico,mensagem,pagina,ip_hash,estimativa,detalhes) VALUES (?,?,?,?,?,?,?,?)")
    .bind(nome, email, servicoFinal, mensagem, pagina, iph, estTxt, JSON.stringify(det).slice(0, 500)).run();
  const id = ins.meta.last_row_id;

  // E-mail de aviso: se falhar, o pedido já está guardado.
  try {
    const from = env.FROM_EMAIL, to = env.TO_EMAIL;
    const text = `Novo pedido pelo site (#${id})\n\nNome: ${nome}\nE-mail: ${email}\nServiço: ${servicoFinal}\nPágina: ${pagina}\n${estTxt ? `Estimativa indicativa: ${estTxt}\n` : ""}${servicoFinal.startsWith("CCTV") ? "Nota: CCTV exige autorização da Polícia Nacional; confirme com o cliente.\n" : ""}\nMensagem:\n${mensagem}\n`;
    if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY em falta");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `MDSafeNet Site <${from}>`, to: [to], reply_to: email, subject: `Novo pedido: ${servicoFinal} — ${nome}`, text }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
    await env.DB.prepare("UPDATE pedidos SET email_enviado = 1 WHERE id = ?").bind(id).run();
  } catch (e) {
    const msg = String((e && e.message) || e).slice(0, 300);
    console.error("email falhou:", msg);
    try { await env.DB.prepare("UPDATE pedidos SET erro_email = ? WHERE id = ?").bind(msg, id).run(); } catch (_) {}
  }

  return json({ ok: true, id });
}

async function handleQuote(request, env) {
  let b; try { b = await request.json(); } catch { return json({ ok: false }, 400); }
  const e = estimar(clean(b.service, 80), b.detalhes && typeof b.detalhes === "object" ? b.detalhes : {}, Number(env.CAMBIO_USD) || 912);
  if (!e) return json({ ok: false });
  return json({ ok: true, minimo: e.minimo, maximo: e.maximo, resumo: e.resumo });
}

async function handleList(request, env) {
  const auth = request.headers.get("Authorization") || "";
  if (!env.ADMIN_TOKEN || auth !== `Bearer ${env.ADMIN_TOKEN}`) return json({ ok: false, erro: "Não autorizado." }, 401);
  await ensureTable(env.DB);
  const url = new URL(request.url);
  const limit = Math.min(Number(url.searchParams.get("limit")) || 50, 200);
  const { results } = await env.DB.prepare("SELECT id,criado_em,nome,email,servico,mensagem,pagina,estimativa,email_enviado FROM pedidos ORDER BY id DESC LIMIT ?").bind(limit).all();
  return json({ ok: true, total: results.length, pedidos: results });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    try {
      if (pathname === "/api/contacto") return request.method === "POST" ? await handleContact(request, env) : json({ ok: false, erro: "Método não permitido." }, 405);
      if (pathname === "/api/orcamento") return request.method === "POST" ? await handleQuote(request, env) : json({ ok: false, erro: "Método não permitido." }, 405);
      if (pathname === "/api/pedidos") return request.method === "GET" ? await handleList(request, env) : json({ ok: false, erro: "Método não permitido." }, 405);
      if (pathname.startsWith("/api/")) return json({ ok: false, erro: "Não encontrado." }, 404);
    } catch (e) {
      console.error(e);
      return json({ ok: false, erro: "Erro interno." }, 500);
    }
    return env.ASSETS.fetch(request);
  },
};
