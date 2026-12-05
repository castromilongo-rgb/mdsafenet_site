// TABELA DE PREÇOS INDICATIVOS — valores em USD (referência de mercado, ESTIMADOS).
// Não vêm de facturas reais da empresa: ajuste cada número aos seus custos reais + margem.
// O valor em Kz = USD x CAMBIO_USD (definido em wrangler.jsonc). Margem do intervalo: -15% / +25%.
export const P = {
  cctv:   { fixo: 165, cameraStandard: 60, cameraPremium: 105, extraGravadorPor8: 0.6 },
  fibra:  { resFixo: 100, resPorMetro: 0.65, empFixo: 200, empPorMetro: 1.0 },
  redes:  { fixo: 130, porPonto: 38, porSiteExtra: 380 },
  radio:  { ate5km: 420, ate15km: 710, acima15km: 1200, instalacaoPorLink: 165, mastro: 275 },
  voip:   { fixo: 200, porExtensao: 50 },
  catv:   { fixo: 65, porTv: 24 },
  acesso: { fixo: 130, porPorta: 200 },
  incendio: { central: 165, porDetector: 31, sirene: 38 },
  consultoria: { visita: 38, porHora: 27 },
  deslocacao: { luanda: 16, fora: 90 },
};
const n = (v, min, max, def) => { v = Number(v); if (!Number.isFinite(v)) v = def; return Math.min(max, Math.max(min, Math.round(v))); };
const R5 = (kz) => Math.round(kz / 5000) * 5000;

export function estimar(servico, d = {}, cambio = 912) {
  let usd = 0; const r = [];
  switch (servico) {
    case "CCTV & Videovigilância": {
      const c = n(d.cameras, 1, 64, 4), prem = d.qualidade === "premium";
      usd = P.cctv.fixo * (c > 8 ? 1 + Math.ceil((c - 8) / 8) * P.cctv.extraGravadorPor8 : 1) + c * (prem ? P.cctv.cameraPremium : P.cctv.cameraStandard);
      r.push(`${c} câmaras (${prem ? "premium" : "standard"})`); break; }
    case "Fibra Óptica & FTTH": {
      const m = n(d.distancia, 10, 5000, 100), emp = d.tipo === "empresarial";
      usd = emp ? P.fibra.empFixo + m * P.fibra.empPorMetro : P.fibra.resFixo + m * P.fibra.resPorMetro;
      r.push(`${emp ? "empresarial" : "residencial"}, ${m} m de fibra`); break; }
    case "Redes & MPLS": {
      const p = n(d.pontos, 1, 200, 10), s = n(d.sites, 1, 20, 1);
      usd = P.redes.fixo + p * P.redes.porPonto + (s - 1) * P.redes.porSiteExtra;
      r.push(`${p} pontos de rede, ${s} site(s)`); break; }
    case "Rádio Ponto-a-Ponto": {
      const km = n(d.distancia, 1, 60, 5), l = n(d.ligacoes, 1, 10, 1), mast = d.mastro === "sim";
      const base = km <= 5 ? P.radio.ate5km : km <= 15 ? P.radio.ate15km : P.radio.acima15km;
      usd = l * (base + P.radio.instalacaoPorLink + (mast ? P.radio.mastro : 0));
      r.push(`${l} ligação(ões) de ${km} km${mast ? ", com mastro" : ""}`); break; }
    case "VoIP & CATV": {
      const e = n(d.extensoes, 0, 200, 10), t = n(d.tvs, 0, 100, 0);
      if (!e && !t) return null;
      usd = (e ? P.voip.fixo + e * P.voip.porExtensao : 0) + (t ? P.catv.fixo + t * P.catv.porTv : 0);
      r.push(`${e} extensões VoIP, ${t} TV(s)`); break; }
    case "Controlo de Acesso": {
      const p = n(d.portas, 1, 50, 2); usd = P.acesso.fixo + p * P.acesso.porPorta; r.push(`${p} porta(s)`); break; }
    case "Detecção de Incêndio": {
      const k = n(d.detectores, 1, 200, 10); usd = P.incendio.central + k * P.incendio.porDetector + P.incendio.sirene; r.push(`${k} detectores`); break; }
    case "Consultoria & Suporte": {
      const h = n(d.horas, 2, 80, 4); usd = P.consultoria.visita + h * P.consultoria.porHora; r.push(`${h} hora(s) de trabalho`); break; }
    default: return null;
  }
  const fora = d.local === "fora";
  usd += fora ? P.deslocacao.fora : P.deslocacao.luanda; r.push(fora ? "fora de Luanda" : "Luanda");
  const kz = usd * cambio;
  return { minimo: R5(kz * 0.85), maximo: R5(kz * 1.25), resumo: r.join("; ") };
}
export const fmtKz = (v) => new Intl.NumberFormat("pt-PT").format(v) + " Kz";
