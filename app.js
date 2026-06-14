/* ══════════════════════════════════════════════════════════════
   app.js — Dashboard Financeiro (Frontend com Fetch API)
   ══════════════════════════════════════════════════════════════ */

const API = '';  /* mesmo servidor (FastAPI serve static + API) */

/* ─── ESTADO LOCAL ─── */
let state = {
  transactions: [],
  config: { saldo_inicial: '0', venc_aluguel: '', venc_cartao: '' },
  saldo_info: { saldo_atual: 0, receitas_mes: 0, despesas_mes: 0, saldo_inicial: 0 },
  editingId: null,
};

/* ─── API HELPERS ─── */
async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(API + path, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Erro na requisicao');
  }
  return res.json();
}

/* ─── LOAD ─── */
async function load() {
  try {
    const [transactions, config, saldo_info] = await Promise.all([
      api('GET', '/api/transacoes'),
      api('GET', '/api/config'),
      api('GET', '/api/saldo'),
    ]);
    state.transactions = transactions;
    state.config = config;
    state.saldo_info = saldo_info;
  } catch (e) {
    console.error('Erro ao carregar dados:', e);
    toast('Erro ao conectar com o servidor', 'error');
  }
}

/* ─── INIT ─── */
(async function init() {
  await load();
  document.getElementById('headerDate').textContent =
    new Date().toLocaleDateString('pt-BR', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  document.getElementById('fData').value = new Date().toISOString().split('T')[0];
  if (state.config.venc_aluguel) document.getElementById('vAluguel').value = state.config.venc_aluguel;
  if (state.config.venc_cartao)  document.getElementById('vCartao').value  = state.config.venc_cartao;
  document.getElementById('saldoInput').value = state.saldo_info.saldo_inicial || '';
  render();
})();

/* ─── RENDER ─── */
function render() {
  renderSaldo();
  renderCards();
  renderTable();
  renderVenc();
  renderResumo();
  renderHealth();
}

/* ─── SALDO ─── */
function renderSaldo() {
  const el = document.getElementById('saldoBig');
  const s = state.saldo_info.saldo_atual;
  el.textContent = fmt(s);
  el.style.color = s >= 0 ? 'var(--green)' : 'var(--red)';
}

async function setSaldo() {
  const val = parseFloat(document.getElementById('saldoInput').value);
  if (isNaN(val)) return;
  try {
    state.saldo_info = await api('PUT', '/api/saldo/inicial', { valor: val });
    document.getElementById('saldoInput').value = val;
    render();
    toast('Saldo inicial atualizado!', 'success');
  } catch (e) {
    toast('Erro ao salvar saldo: ' + e.message, 'error');
  }
}

/* ─── TOGGLE TIPO ─── */
let tipoAtual = 'despesa';

function setTipo(tipo) {
  tipoAtual = tipo;
  document.querySelectorAll('.tipo-btn').forEach(b => {
    b.classList.toggle('active-receita', tipo === 'receita');
    b.classList.toggle('active-despesa', tipo === 'despesa');
  });
  document.getElementById('fMetodoWrap').style.display = tipo === 'receita' ? 'none' : 'block';
}

/* ─── ADD TRANSAÇÃO ─── */
async function addTx() {
  const desc  = document.getElementById('fDesc').value.trim();
  const valor = parseFloat(document.getElementById('fValor').value);
  const tipo  = tipoAtual;
  const metodo_pagamento = tipo === 'receita' ? 'outro' : document.getElementById('fTipo').value;
  const cat   = document.getElementById('fCat').value;
  const data  = document.getElementById('fData').value;

  if (!desc) return toast('Informe a descrição.', 'error');
  if (isNaN(valor) || valor <= 0) return toast('Informe um valor válido.', 'error');
  if (!data) return toast('Informe a data.', 'error');

  try {
    const t = await api('POST', '/api/transacoes', { tipo, descricao: desc, valor, data, categoria: cat, metodo_pagamento });
    state.transactions.unshift(t);
    state.saldo_info = await api('GET', '/api/saldo');
    document.getElementById('fDesc').value = '';
    document.getElementById('fValor').value = '';
    render();
    toast(tipo === 'receita' ? 'Receita registrada!' : 'Despesa registrada!', 'success');
  } catch (e) {
    toast('Erro: ' + e.message, 'error');
  }
}

/* ─── EDIT TRANSAÇÃO ─── */
function openEdit(id) {
  const t = state.transactions.find(x => x.id === id);
  if (!t) return;
  state.editingId = id;
  document.getElementById('modalTitle').textContent = 'Editar Lancamento';
  document.getElementById('modalDesc').value = t.descricao;
  document.getElementById('modalValor').value = t.valor;
  document.getElementById('modalData').value = t.data;
  document.getElementById('modalCat').value = t.categoria;
  document.getElementById('modalTipo').value = t.metodo_pagamento;
  document.getElementById('modalType').value = t.tipo;
  document.getElementById('modalOverlay').classList.add('show');
  document.querySelector('.btn-modal-confirm').onclick = () => saveEdit(id);
}

async function saveEdit(id) {
  const desc  = document.getElementById('modalDesc').value.trim();
  const valor = parseFloat(document.getElementById('modalValor').value);
  const data  = document.getElementById('modalData').value;
  const cat   = document.getElementById('modalCat').value;
  const metodo = document.getElementById('modalTipo').value;
  const tipo  = document.getElementById('modalType').value;

  if (!desc || isNaN(valor) || valor <= 0 || !data) {
    return toast('Preencha todos os campos corretamente.', 'error');
  }

  try {
    await api('PUT', `/api/transacoes/${id}`, { descricao: desc, valor, data, categoria: cat, metodo_pagamento: metodo, tipo });
    // Recarregar dados
    const [transactions, saldo_info] = await Promise.all([
      api('GET', '/api/transacoes'),
      api('GET', '/api/saldo'),
    ]);
    state.transactions = transactions;
    state.saldo_info = saldo_info;
    closeModal();
    render();
    toast('Lançamento atualizado!', 'success');
  } catch (e) {
    toast('Erro: ' + e.message, 'error');
  }
}

function closeModal() {
  state.editingId = null;
  document.getElementById('modalOverlay').classList.remove('show');
}

/* ─── DELETE ─── */
async function deleteTx(id) {
  if (!confirm('Remover este lancamento?')) return;
  try {
    await api('DELETE', `/api/transacoes/${id}`);
    state.transactions = state.transactions.filter(t => t.id !== id);
    state.saldo_info = await api('GET', '/api/saldo');
    render();
    toast('Removido.', 'info');
  } catch (e) {
    toast('Erro: ' + e.message, 'error');
  }
}

/* ─── CLEAR ALL ─── */
async function clearAll() {
  if (!confirm('Limpar TODOS os lancamentos? Esta acao nao pode ser desfeita.')) return;
  try {
    await api('DELETE', '/api/transacoes');
    state.transactions = [];
    state.saldo_info = await api('GET', '/api/saldo');
    render();
    toast('Histórico limpo.', 'info');
  } catch (e) {
    toast('Erro: ' + e.message, 'error');
  }
}

/* ─── VENCIMENTOS ─── */
async function saveVenc() {
  const aluguel = document.getElementById('vAluguel').value || '';
  const cartao  = document.getElementById('vCartao').value || '';
  try {
    await Promise.all([
      api('PUT', '/api/config', { chave: 'venc_aluguel', valor: String(aluguel) }),
      api('PUT', '/api/config', { chave: 'venc_cartao', valor: String(cartao) }),
    ]);
    state.config.venc_aluguel = String(aluguel);
    state.config.venc_cartao = String(cartao);
    renderVenc();
  } catch (e) {
    toast('Erro ao salvar vencimentos: ' + e.message, 'error');
  }
}

/* ─── RENDER FUNCTIONS ─── */

function fmt(v) {
  return Number(v).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
}

/* cards */
function renderCards() {
  const txs = state.transactions;
  const now  = new Date();
  const mes  = now.getMonth();
  const ano  = now.getFullYear();
  const mesAtual = txs.filter(t => {
    const d = new Date(t.data + 'T00:00:00');
    return d.getMonth() === mes && d.getFullYear() === ano;
  });

  const totalDesp   = mesAtual.filter(t => t.tipo === 'despesa').reduce((a,t) => a + t.valor, 0);
  const totalRec    = mesAtual.filter(t => t.tipo === 'receita').reduce((a,t) => a + t.valor, 0);
  const totalCartao = mesAtual.filter(t => t.metodo_pagamento === 'cartao').reduce((a,t) => a + t.valor, 0);
  const totalPix    = mesAtual.filter(t => t.metodo_pagamento === 'pix').reduce((a,t) => a + t.valor, 0);
  const totalDin    = mesAtual.filter(t => t.metodo_pagamento === 'dinheiro').reduce((a,t) => a + t.valor, 0);
  const totalAlug   = mesAtual.filter(t => t.metodo_pagamento === 'aluguel').reduce((a,t) => a + t.valor, 0);

  document.getElementById('cardsGrid').innerHTML = `
    <div class="card red">
      <div class="card-icon">💸</div>
      <div class="card-label">Gasto Total / Mes</div>
      <div class="card-value">${fmt(totalDesp)}</div>
      <div class="card-sub">${mesAtual.filter(t => t.tipo === 'despesa').length} despesa(s)</div>
    </div>
    <div class="card green">
      <div class="card-icon">💰</div>
      <div class="card-label">Receitas / Mes</div>
      <div class="card-value">${fmt(totalRec)}</div>
      <div class="card-sub">${mesAtual.filter(t => t.tipo === 'receita').length} receita(s)</div>
    </div>
    <div class="card blue">
      <div class="card-icon">💳</div>
      <div class="card-label">Cartao de Credito</div>
      <div class="card-value">${fmt(totalCartao)}</div>
      <div class="card-sub">este mes</div>
    </div>
    <div class="card purple">
      <div class="card-icon">⚡</div>
      <div class="card-label">Pix</div>
      <div class="card-value">${fmt(totalPix)}</div>
      <div class="card-sub">este mes</div>
    </div>
    <div class="card green">
      <div class="card-icon">💵</div>
      <div class="card-label">Dinheiro</div>
      <div class="card-value">${fmt(totalDin)}</div>
      <div class="card-sub">este mes</div>
    </div>
    <div class="card yellow">
      <div class="card-icon">🏠</div>
      <div class="card-label">Aluguel</div>
      <div class="card-value">${fmt(totalAlug)}</div>
      <div class="card-sub">este mes</div>
    </div>
  `;
}

/* tabela */
function renderTable() {
  const body  = document.getElementById('txBody');
  const empty = document.getElementById('emptyState');
  if (!state.transactions.length) {
    body.innerHTML = '';
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';
  body.innerHTML = state.transactions.map(t => {
    const isReceita = t.tipo === 'receita';
    const classeValor = isReceita ? 'valor-positivo' : 'valor-negativo';
    const badgeExtra = isReceita ? 'badge-receita' : '';
    const tipoLabel = isReceita ? 'Receita' : labelMetodo(t.metodo_pagamento);
    const sinal = isReceita ? '+' : '-';
    return `
    <tr>
      <td>${new Date(t.data+'T00:00:00').toLocaleDateString('pt-BR')}</td>
      <td>${t.descricao}</td>
      <td>${t.categoria || '—'}</td>
      <td><span class="badge ${badgeExtra} badge-${t.metodo_pagamento}">${tipoLabel}</span></td>
      <td style="text-align:right;font-weight:600" class="${classeValor}">${sinal} ${fmt(t.valor)}</td>
      <td style="text-align:right;white-space:nowrap">
        <button class="edit-row" onclick="openEdit(${t.id})" title="Editar">✎</button>
        <button class="delete-row" onclick="deleteTx(${t.id})" title="Remover">✕</button>
      </td>
    </tr>`;
  }).join('');
}

function labelMetodo(m) {
  const map = { cartao:'Cartao', pix:'Pix', dinheiro:'Dinheiro', aluguel:'Aluguel', outro:'Outro' };
  return map[m] || m;
}

/* vencimentos */
function renderVenc() {
  const list = document.getElementById('vencList');
  const itens = [
    { label: '🏠 Aluguel', dia: parseInt(state.config.venc_aluguel) || null },
    { label: '💳 Cartao',  dia: parseInt(state.config.venc_cartao) || null },
  ];

  list.innerHTML = itens.map(it => {
    if (!it.dia) return `
      <div class="venc-item">
        <div>
          <div>${it.label}</div>
          <div class="venc-label">Nao configurado</div>
        </div>
        <div class="venc-days" style="color:var(--muted)">—</div>
      </div>`;
    const dias = diasAte(it.dia);
    const cls  = dias <= 3 ? 'days-urgent' : dias <= 7 ? 'days-warn' : 'days-ok';
    const msg  = dias === 0 ? 'Vence hoje!' : dias < 0 ? `${Math.abs(dias)}d atras` : `em ${dias}d`;
    return `
      <div class="venc-item">
        <div>
          <div>${it.label}</div>
          <div class="venc-label">Dia ${it.dia} de cada mes</div>
        </div>
        <div class="venc-days ${cls}">${msg}</div>
      </div>`;
  }).join('');
}

function diasAte(dia) {
  const hoje  = new Date(); hoje.setHours(0,0,0,0);
  let   alvo  = new Date(hoje.getFullYear(), hoje.getMonth(), dia);
  if (alvo < hoje) alvo = new Date(hoje.getFullYear(), hoje.getMonth()+1, dia);
  return Math.round((alvo - hoje) / 86400000);
}

/* resumo mensal */
function renderResumo() {
  const txs = state.transactions;
  const now  = new Date();
  const mes  = now.getMonth();
  const ano  = now.getFullYear();
  const mesAtual = txs.filter(t => {
    const d = new Date(t.data+'T00:00:00');
    return d.getMonth() === mes && d.getFullYear() === ano;
  });

  const cats = {};
  mesAtual.filter(t => t.tipo === 'despesa').forEach(t => {
    cats[t.categoria] = (cats[t.categoria]||0) + t.valor;
  });
  const top = Object.entries(cats).sort((a,b)=>b[1]-a[1]).slice(0,4);

  document.getElementById('resumoGrid').innerHTML = top.length
    ? top.map(([c,v]) => `
        <div class="resumo-item">
          <div class="lbl">${c}</div>
          <div class="val" style="color:var(--red)">${fmt(v)}</div>
        </div>`).join('')
    : '<div style="color:var(--muted);font-size:.85rem;grid-column:1/-1;text-align:center;padding:12px">Nenhum gasto no mes</div>';
}

/* health bar */
function renderHealth() {
  const total = state.transactions
    .filter(t => t.tipo === 'despesa')
    .filter(t => {
      const d = new Date(t.data+'T00:00:00');
      const n = new Date();
      return d.getMonth()===n.getMonth() && d.getFullYear()===n.getFullYear();
    })
    .reduce((a,t)=>a+t.valor,0);

  const saldo = state.saldo_info.saldo_atual;
  let pct = 100;
  if (saldo > 0 && total > 0) {
    pct = Math.max(0, Math.min(100, Math.round((1 - total/saldo)*100)));
  } else if (saldo <= 0) {
    pct = 0;
  }

  const fill = document.getElementById('healthFill');
  fill.style.width = pct + '%';
  fill.style.background = pct > 50 ? 'var(--green)' : pct > 20 ? 'var(--yellow)' : 'var(--red)';
  document.getElementById('healthPct').textContent = pct + '%';
}

/* ─── TOAST ─── */
function toast(msg, type) {
  const el = document.getElementById('toast');
  el.className = 'toast ' + (type === 'error' ? 'toast-error' : type === 'success' ? 'toast-success' : 'toast-info');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2500);
}
