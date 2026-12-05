// MDSafeNet — interacções e animações
const header = document.querySelector('.site-header');
const menuButton = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');

window.addEventListener('scroll', () => {
  header.classList.toggle('scrolled', window.scrollY > 12);
}, { passive: true });

menuButton.addEventListener('click', () => {
  const isOpen = nav.classList.toggle('open');
  menuButton.setAttribute('aria-expanded', String(isOpen));
  menuButton.setAttribute('aria-label', isOpen ? 'Fechar menu' : 'Abrir menu');
});

nav.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => {
    nav.classList.remove('open');
    menuButton.setAttribute('aria-expanded', 'false');
  });
});

// Animação progressiva dos elementos ao entrarem no ecrã.
const revealObserver = new IntersectionObserver((entries, observer) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll('.reveal').forEach((element, index) => {
  element.style.transitionDelay = `${Math.min(index % 4, 3) * 90}ms`;
  revealObserver.observe(element);
});

// Ano automático no rodapé.
document.getElementById('year').textContent = new Date().getFullYear();

// Formulário: pede detalhes por serviço, mostra uma estimativa indicativa,
// regista o pedido na API (/api/contacto) e abre o WhatsApp.
// Para alterar o número de destino, edite WHATSAPP_NUMBER.
const WHATSAPP_NUMBER = '244928270351';
const form = document.getElementById('contact-form');
const serviceSelect = document.getElementById('service');
const LOCAL = { k: 'local', label: 'Localização do projecto', type: 'select', opts: [['luanda', 'Luanda'], ['fora', 'Fora de Luanda']] };
const FIELDS = {
  'CCTV & Videovigilância': [{ k: 'cameras', label: 'Quantas câmaras?', type: 'number', min: 1, max: 64, def: 4 }, { k: 'qualidade', label: 'Qualidade', type: 'select', opts: [['standard', 'Standard'], ['premium', 'Premium (IP / alta resolução)']] }],
  'Fibra Óptica & FTTH': [{ k: 'tipo', label: 'Tipo de instalação', type: 'select', opts: [['residencial', 'Residencial'], ['empresarial', 'Empresarial']] }, { k: 'distancia', label: 'Distância aproximada da fibra (metros)', type: 'number', min: 10, max: 5000, def: 100 }],
  'Redes & MPLS': [{ k: 'pontos', label: 'Pontos de rede', type: 'number', min: 1, max: 200, def: 10 }, { k: 'sites', label: 'Número de locais a interligar', type: 'number', min: 1, max: 20, def: 1 }],
  'Rádio Ponto-a-Ponto': [{ k: 'distancia', label: 'Distância da ligação (km)', type: 'number', min: 1, max: 60, def: 5 }, { k: 'ligacoes', label: 'Número de ligações', type: 'number', min: 1, max: 10, def: 1 }, { k: 'mastro', label: 'Precisa de mastro?', type: 'select', opts: [['nao', 'Não'], ['sim', 'Sim']] }],
  'VoIP & CATV': [{ k: 'extensoes', label: 'Extensões telefónicas (VoIP)', type: 'number', min: 0, max: 200, def: 10 }, { k: 'tvs', label: 'Televisores (CATV)', type: 'number', min: 0, max: 100, def: 0 }],
  'Controlo de Acesso': [{ k: 'portas', label: 'Portas a controlar', type: 'number', min: 1, max: 50, def: 2 }],
  'Detecção de Incêndio': [{ k: 'detectores', label: 'Número aproximado de detectores', type: 'number', min: 1, max: 200, def: 10 }],
  'Consultoria & Suporte': [{ k: 'horas', label: 'Horas de trabalho previstas', type: 'number', min: 2, max: 80, def: 4 }]
};

const extraBox = document.createElement('div');
const estimateBox = document.createElement('div');
estimateBox.hidden = true;
estimateBox.style.cssText = 'margin-top:14px;padding:12px 14px;background:#e8f5fb;border-left:3px solid #2e9bc9;border-radius:4px;font-size:13px;color:#25344a;line-height:1.5';
serviceSelect.after(extraBox);
extraBox.after(estimateBox);
let lastEstimate = '';
let timer;

function getDetails() {
  const d = {};
  extraBox.querySelectorAll('[data-k]').forEach(el => { d[el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; });
  return d;
}
function renderFields() {
  extraBox.textContent = '';
  estimateBox.hidden = true;
  lastEstimate = '';
  const list = FIELDS[serviceSelect.value];
  if (!list) return;
  [...list, LOCAL].forEach(f => {
    const label = document.createElement('label');
    label.textContent = f.label;
    let el;
    if (f.type === 'select') {
      el = document.createElement('select');
      f.opts.forEach(([v, text]) => { const o = document.createElement('option'); o.value = v; o.textContent = text; el.appendChild(o); });
    } else {
      el = document.createElement('input');
      el.type = 'number'; el.min = f.min; el.max = f.max; el.value = f.def;
    }
    el.dataset.k = f.k;
    el.addEventListener('input', scheduleEstimate);
    el.addEventListener('change', scheduleEstimate);
    extraBox.append(label, el);
  });
  scheduleEstimate();
}
function scheduleEstimate() { clearTimeout(timer); timer = setTimeout(updateEstimate, 350); }
async function updateEstimate() {
  if (!FIELDS[serviceSelect.value]) return;
  try {
    const res = await fetch('/api/orcamento', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ service: serviceSelect.value, detalhes: getDetails() }) });
    const out = await res.json();
    if (!out.ok) { estimateBox.hidden = true; lastEstimate = ''; return; }
    const fmt = v => new Intl.NumberFormat('pt-PT').format(v) + ' Kz';
    lastEstimate = `${fmt(out.minimo)} a ${fmt(out.maximo)}`;
    estimateBox.textContent = `Estimativa indicativa: ${lastEstimate}. Valor aproximado, sujeito a visita técnica e confirmação da proposta final.`;
    estimateBox.hidden = false;
  } catch { estimateBox.hidden = true; lastEstimate = ''; }
}

const statusBox = document.createElement('div');
statusBox.hidden = true;
statusBox.setAttribute('role', 'status');
statusBox.style.cssText = 'margin-top:14px;padding:12px 14px;background:#e9f8ef;border-left:3px solid #22a35a;border-radius:4px;font-size:13px;color:#1d3b2a;line-height:1.5';
const submitBtn = form.querySelector('.submit-btn');
if (submitBtn) submitBtn.before(statusBox);
let statusTimer;
function showStatus(text) {
  statusBox.textContent = text;
  statusBox.hidden = false;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { statusBox.hidden = true; }, 8000);
}

serviceSelect.addEventListener('change', renderFields);

form.addEventListener('submit', event => {
  event.preventDefault();
  if (!form.reportValidity()) return;

  const data = new FormData(form);
  const detalhes = getDetails();
  const extra = Object.keys(detalhes).length ? '\nDetalhes: ' + Object.entries(detalhes).map(([k, v]) => `${k}=${v}`).join(', ') : '';
  const message = [
    'Olá, MDSafeNet! Gostaria de solicitar informações/orçamento.',
    '',
    `Nome: ${data.get('name')}`,
    `E-mail: ${data.get('email')}`,
    `Serviço: ${data.get('service')}`,
    ...(lastEstimate ? [`Estimativa indicativa: ${lastEstimate}`] : []),
    `Mensagem: ${data.get('message')}${extra}`
  ].join('\n');

  // Regista o pedido na API (não bloqueia o WhatsApp se falhar).
  fetch('/api/contacto', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      name: data.get('name'), email: data.get('email'), service: data.get('service'),
      message: data.get('message'), detalhes, website: '', page: location.pathname
    })
  }).catch(() => {});

  const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
  window.open(url, '_blank', 'noopener,noreferrer');

  // Limpa o formulário e mostra uma confirmação.
  form.reset();
  renderFields();
  showStatus('Pedido registado! Vamos abrir o WhatsApp para concluir. Obrigado.');
  const btn = form.querySelector('.submit-btn');
  if (btn) { btn.disabled = true; setTimeout(() => { btn.disabled = false; }, 4000); }
});
