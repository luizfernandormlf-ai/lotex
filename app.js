'use strict';

/* LOTEX — gestão, inteligência comercial, relatórios e PWA offline. Dados persistidos no IndexedDB. A versão vive em version.js. */
import { initDatabase, readAll, writeItem, deleteItem, clearStore, replaceStores } from './db.js';
import { calculatePricing, allocateLotCost, summarizeLotAllocation, buildPricingScenarios, summarizeSalesPerformance, groupSalesByMonth } from './finance.js';
import { normalizeSearchText, summarizeMarketPrices, comparePriceToMarket, buildCommercialOpportunities } from './market.js';
import { buildAssistantBrief, evaluateLotPurchase, replyToAssistant } from './assistant.js';
import { icon } from './icons.js';
import { percent } from './format.js';
import { APP_VERSION, displayVersion } from './version.js';
import { buildChartModel, formatAxisMoney } from './chart-utils.js';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const id = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const dateBR = value => value ? new Date(value).toLocaleDateString('pt-BR') : '—';
const defaultSettings = { id: 'main', feePercent: 20, taxPercent: 0, advertisingPercent: 0, fixedTransactionFee: 0, targetMargin: 30, allocation: 'quantity', currency: 'BRL', alertDays: 45, priceRounding: 'none', pricingHistory: [] };
let state = { lots: [], products: [], sales: [], marketPrices: [], assistantMessages: [], settings: { ...defaultSettings } };
let marketSearchQuery = '';
let selectedMarketProductId = ''; 
let currentPage = 'dashboard';
let lotFilter = 'all';
let productFilter = 'all';
let settingsTab = 'finance';
let lastPriceResult = null;

async function loadState() {
  state.lots = await readAll('lots');
  state.products = await readAll('products');
  state.sales = await readAll('sales');
  state.marketPrices = await readAll('marketPrices');
  state.assistantMessages = await readAll('assistantMessages');
  const savedSettings = await readAll('settings');
  state.settings = { ...defaultSettings, ...(savedSettings.find(item => item.id === 'main') || {}) };
}
async function saveSettings() { await writeItem('settings', state.settings); }

function navItem(page, iconName, label, count = '') {
  return `<button class="nav-item ${currentPage === page ? 'active' : ''}" data-page="${page}" aria-label="${label}" title="${label}" ${currentPage === page ? 'aria-current="page"' : ''}><span class="nav-icon">${icon(iconName)}</span><span>${label}</span>${count ? `<span class="nav-count">${count}</span>` : ''}${page === 'assistant' ? '<span class="nav-ai">IA</span>' : ''}</button>`;
}
function renderShell() {
  $('#app').innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand"><img class="brand-symbol" src="assets/lotex-mark.svg" alt=""><div><div class="brand-word">LOTEX</div><div class="brand-sub">INTELIGÊNCIA EM LOTES</div></div></div>
        <div class="nav-scroll">
          <div class="nav-label">VISÃO GERAL</div>
          ${navItem('dashboard', 'dashboard', 'Painel')}
          <div class="nav-label">OPERAÇÃO</div>
          ${navItem('lots', 'lots', 'Meus lotes', state.lots.length)}
          ${navItem('products', 'products', 'Produtos', state.products.length)}
          ${navItem('search', 'search', 'Busca inteligente')}
          ${navItem('pricing', 'pricing', 'Precificador')}
          ${navItem('assistant', 'assistant', 'Robô LOTEX')}
          <div class="nav-label">FINANCEIRO</div>
          ${navItem('sales', 'sales', 'Vendas')}
          ${navItem('statistics', 'statistics', 'Estatísticas')}
          <div class="nav-label">SISTEMA</div>
          ${navItem('settings', 'settings', 'Configurações')}
        </div>
        <div class="side-footer"><span class="online-dot"></span> Dados salvos neste dispositivo<div class="user-chip"><div class="avatar">L</div><div><b>Meu LOTEX</b><small>Ambiente local · ${displayVersion()}</small></div></div></div>
      </aside>
      <main class="main">
        <header class="topbar"><div class="crumb">LOTEX <span style="color:#555">/</span> <strong id="breadcrumb">Painel</strong></div><div class="top-actions"><button class="search-trigger" id="global-search" aria-label="Buscar produto ou lote">${icon('search', { size: 16 })}<span class="search-trigger-label">Buscar produto, lote...</span><kbd>Ctrl K</kbd></button><span class="sync-state" id="sync-status"><i class="status-dot" aria-hidden="true"></i><span>Salvo localmente</span></span><button class="icon-button" id="quick-lot" aria-label="Cadastrar novo lote" title="Novo lote">${icon('plus')}</button><button class="icon-button" id="mobile-menu" aria-label="Abrir menu">${icon('menu')}</button></div></header>
        <section class="content" id="page-content"></section>
      </main>
      <nav class="mobile-nav">
        <button data-page="dashboard" class="${currentPage==='dashboard'?'active':''}"><span class="m-icon">${icon('dashboard', { size: 22 })}</span>Início</button>
        <button data-page="lots" class="${currentPage==='lots'?'active':''}"><span class="m-icon">${icon('lots', { size: 22 })}</span>Lotes</button>
        <button class="mobile-add" id="mobile-add" aria-label="Adicionar">${icon('plus', { size: 24 })}</button>
        <button data-page="products" class="${currentPage==='products'?'active':''}"><span class="m-icon">${icon('products', { size: 22 })}</span>Produtos</button>
        <button data-page="pricing" class="${currentPage==='pricing'?'active':''}"><span class="m-icon">${icon('pricing', { size: 22 })}</span>Preço</button>
      </nav>
    </div>`;
  $$('[data-page]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.page)));
  $('#quick-lot').addEventListener('click', openLotForm);
  $('#mobile-add').addEventListener('click', openQuickActions);
  $('#global-search').addEventListener('click', openGlobalSearch);
  $('#mobile-menu').addEventListener('click', openMobileMenu);
  $('#breadcrumb').textContent = pageTitle(currentPage);
}
function pageTitle(page) {
  return ({ dashboard: 'Painel', lots: 'Meus lotes', products: 'Produtos', search: 'Busca inteligente', pricing: 'Precificador', assistant: 'Robô LOTEX', sales: 'Vendas', statistics: 'Estatísticas', settings: 'Configurações' })[page] || 'Painel';
}
function navigate(page) { currentPage = page; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function totals() {
  const invested = state.lots.reduce((sum, lot) => sum + lotTotal(lot), 0);
  const availableProducts = state.products.filter(product => availableQty(product) > 0);
  const stockValue = availableProducts.reduce((sum, product) => sum + num(product.suggestedPrice) * availableQty(product), 0);
  const revenue = state.sales.reduce((sum, sale) => sum + num(sale.total), 0);
  const realizedProfit = state.sales.reduce((sum, sale) => sum + num(sale.profit), 0);
  return { invested, stockValue, revenue, realizedProfit, availableCount: availableProducts.reduce((sum, product) => sum + availableQty(product), 0) };
}
function lotTotal(lot) { return num(lot.purchase) + num(lot.freight) + num(lot.extra); }
function availableQty(product) { return Math.max(0, num(product.quantity) - num(product.soldQuantity) - num(product.reservedQuantity)); }
function allocatedLotCost(product) {
  const lot = state.lots.find(item => item.id === product.lotId);
  if (!lot) return num(product.directUnitCost);
  const siblings = state.products.filter(item => item.lotId === lot.id);
  const allocations = allocateLotCost(lotTotal(lot), siblings, lot.allocation || state.settings.allocation, lot.quantity);
  return allocations.find(item => item.productId === product.id)?.unitCost || 0;
}
function unitCost(product) { return allocatedLotCost(product); }
function lotAllocationSummary(lot) {
  const products = state.products.filter(product => product.lotId === lot.id);
  return summarizeLotAllocation(lotTotal(lot), products, lot.quantity, lot.allocation || state.settings.allocation);
}
function lotRecovery(lot) {
  const sales = state.sales.filter(sale => sale.lotId === lot.id);
  const net = sales.reduce((sum, sale) => sum + num(sale.netReceived), 0);
  const total = lotTotal(lot);
  return total > 0 ? Math.min(100, net / total * 100) : 0;
}
function statusForLot(lot) {
  const products = state.products.filter(item => item.lotId === lot.id);
  if (!products.length) return 'Em análise';
  const total = products.reduce((sum, item) => sum + num(item.quantity), 0);
  const registered = total;
  const expected = num(lot.quantity);
  const available = products.reduce((sum, item) => sum + availableQty(item), 0);
  if (expected > registered) return 'Em análise';
  if (total > 0 && available === 0) return 'Finalizado';
  if (products.some(item => item.condition === 'Avaria')) return 'Em alerta';
  return 'Ativo';
}
function render() {
  renderShell();
  renderPage();
  updateConnection();
}
function renderPage() {
  $('#breadcrumb').textContent = pageTitle(currentPage);
  const content = $('#page-content');
  const renderer = ({ dashboard: dashboardPage, lots: lotsPage, products: productsPage, search: searchPage, pricing: pricingPage, assistant: assistantPage, sales: salesPage, statistics: statisticsPage, settings: settingsPage })[currentPage] || dashboardPage;
  content.innerHTML = renderer();
  bindPageEvents();
}
function heading(kicker, title, subtitle = '', action = '') {
  return `<div class="page-heading"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${action}</div>`;
}
function kpi(label, value, note, icon, noteClass = '') {
  return `<article class="kpi"><span class="kpi-mark">${icon}</span><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div><div class="kpi-note ${noteClass}">${note}</div></article>`;
}
function emptyState(title, description, actionLabel, actionName, iconName = 'box') {
  return `<div class="empty-state"><div class="empty-icon">${icon(iconName, { size: 28 })}</div><strong>${title}</strong><p>${description}</p>${actionLabel ? `<button class="button button-gold" data-action="${actionName}">${actionLabel}</button>` : ''}</div>`;
}
function dashboardPage() {
  const t = totals();
  const soldUnits = state.products.reduce((sum, product) => sum + num(product.soldQuantity), 0);
  return `${heading('VISÃO GERAL', 'Controle seu negócio.', 'Uma visão clara do capital, estoque e resultado da operação.', `<button class="button button-gold" data-action="new-lot">${icon('plus', { size: 16 })}Novo lote</button>`)}
    <div class="kpi-grid">
      ${kpi('Investimento em lotes', money(t.invested), `${state.lots.length} lote(s) registrado(s)`, icon('wallet'))}
      ${kpi('Estoque estimado', money(t.stockValue), `${t.availableCount} unidade(s) disponíveis`, icon('box'))}
      ${kpi('Faturamento bruto', money(t.revenue), `${state.sales.length} venda(s) registrada(s)`, icon('trendUp'))}
      ${kpi('Lucro líquido realizado', money(t.realizedProfit), 'Após custos e taxas informados', icon('coins'), t.realizedProfit >= 0 ? 'positive' : 'negative')}
    </div>
    <div class="kpi-strip"><span>Produtos cadastrados <b>${state.products.length}</b></span><span>Unidades vendidas <b>${soldUnits}</b></span><span>Lotes ativos <b>${state.lots.filter(lot => statusForLot(lot) !== 'Finalizado').length}</b></span><span>Saldo de vendas líquido <b class="${t.revenue >= 0 ? 'green-text' : 'red-text'}">${money(state.sales.reduce((sum, sale) => sum + num(sale.netReceived), 0))}</b></span></div>
    <div class="dashboard-grid"><section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Evolução financeira</h2><div class="panel-subtitle">Faturamento e lucro líquido por mês · dados registrados</div></div><span class="badge badge-neutral">6 meses</span></div>${financeChart()}${state.sales.length ? '<div class="chart-legend"><span><i class="legend-dot" style="background:var(--gold)"></i>Faturamento líquido</span><span><i class="legend-dot" style="background:var(--green)"></i>Lucro realizado</span></div>' : ''}</section>
    <section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Distribuição do estoque</h2><div class="panel-subtitle">Unidades cadastradas</div></div></div>${stockDonut()}</section></div>
    <section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Desempenho por lote</h2><div class="panel-subtitle">Recuperação de capital com base nas vendas líquidas</div></div><button class="text-button" data-page="lots">Ver todos${icon('arrowRight', { size: 14 })}</button></div>${state.lots.length ? `<div class="table-wrap"><table><thead><tr><th>Lote</th><th>Origem</th><th class="numeric">Investido</th><th class="numeric">Recuperado</th><th>Progresso</th><th>Status</th></tr></thead><tbody>${state.lots.slice().reverse().slice(0,6).map(lot => { const recovery = lotRecovery(lot); return `<tr><td><strong>${escapeHTML(lot.name)}</strong><small>${dateBR(lot.date)}</small></td><td>${escapeHTML(lot.source || 'Não informada')}</td><td class="numeric">${money(lotTotal(lot))}</td><td class="numeric green-text">${money(state.sales.filter(sale => sale.lotId === lot.id).reduce((sum, sale) => sum + num(sale.netReceived), 0))}</td><td><div class="progress"><span style="width:${recovery}%"></span></div><small>${percent(recovery)}</small></td><td>${lotBadge(statusForLot(lot))}</td></tr>`; }).join('')}</tbody></table></div>` : emptyState('Seu primeiro lote começa aqui', 'Cadastre uma compra para acompanhar investimento, custo por item e recuperação do capital.', 'Cadastrar lote', 'new-lot')}</section>
    <div class="footer-note">Os indicadores são calculados a partir dos dados cadastrados neste navegador. Não há dados fictícios preenchidos.</div>`;
}
function monthLabel(date) { const text = date.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''); return text.charAt(0).toUpperCase() + text.slice(1); }
function financeChart() {
  const now = new Date(); const months = [];
  for (let offset = 5; offset >= 0; offset--) { const date = new Date(now.getFullYear(), now.getMonth() - offset, 1); months.push({ key: `${date.getFullYear()}-${date.getMonth()}`, label: monthLabel(date), revenue: 0, profit: 0 }); }
  for (const sale of state.sales) { const date = new Date(sale.date); const bucket = months.find(item => item.key === `${date.getFullYear()}-${date.getMonth()}`); if (bucket) { bucket.revenue += num(sale.netReceived); bucket.profit += num(sale.profit); } }
  const model = buildChartModel(months);
  if (!model.hasData) return emptyState('Ainda não há vendas nos últimos 6 meses', 'Registre a primeira venda para acompanhar faturamento líquido e lucro mês a mês.', 'Registrar venda', 'new-sale', 'chart');
  const linePath = key => model.points.map((point, i) => `${i ? 'L' : 'M'}${point.x.toFixed(2)},${point[key].toFixed(2)}`).join(' ');
  const zero = model.zeroPct.toFixed(2);
  const area = `${linePath('yProfit')} L100,${zero} L0,${zero} Z`;
  const summary = months.map(item => `${item.label}: faturamento líquido ${money(item.revenue)}, lucro ${money(item.profit)}`).join('; ');
  return `<div class="fin-chart" role="img" aria-label="Gráfico de faturamento líquido e lucro dos últimos seis meses. ${escapeHTML(summary)}">
    <div class="fin-chart-y" aria-hidden="true">${model.scale.ticks.map(tick => `<span style="top:${((1 - (tick - model.scale.min) / (model.scale.max - model.scale.min)) * 100).toFixed(2)}%">${formatAxisMoney(tick)}</span>`).join('')}</div>
    <div class="fin-chart-plot" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="profitFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#28b879" stop-opacity=".26"/><stop offset="100%" stop-color="#28b879" stop-opacity="0"/></linearGradient></defs>${model.scale.ticks.map(tick => { const y = ((1 - (tick - model.scale.min) / (model.scale.max - model.scale.min)) * 100).toFixed(2); return `<line class="${tick === 0 ? 'fin-axis-zero' : 'fin-grid'}" x1="0" x2="100" y1="${y}" y2="${y}" vector-effect="non-scaling-stroke"/>`; }).join('')}<path d="${area}" fill="url(#profitFill)"/><path class="fin-line-profit" d="${linePath('yProfit')}" fill="none" vector-effect="non-scaling-stroke"/><path class="fin-line-revenue" d="${linePath('yRevenue')}" fill="none" vector-effect="non-scaling-stroke"/></svg>
      ${model.points.map(point => `<i class="fin-dot fin-dot-profit" style="left:${point.x.toFixed(2)}%;top:${point.yProfit.toFixed(2)}%"></i><i class="fin-dot fin-dot-revenue" style="left:${point.x.toFixed(2)}%;top:${point.yRevenue.toFixed(2)}%"></i>`).join('')}
    </div>
    <div class="fin-chart-x" aria-hidden="true">${model.points.map(point => `<span style="left:${point.x.toFixed(2)}%">${point.label}</span>`).join('')}</div>
  </div>`;
}
function stockDonut() {
  const available = state.products.reduce((sum, product) => sum + availableQty(product), 0);
  const sold = state.products.reduce((sum, product) => sum + num(product.soldQuantity), 0);
  const reserved = state.products.reduce((sum, product) => sum + num(product.reservedQuantity), 0);
  if (available + sold + reserved === 0) return emptyState('Nenhuma unidade cadastrada', 'Cadastre produtos em um lote para acompanhar o estoque disponível, vendido e reservado.', 'Cadastrar produto', 'new-product');
  const total = Math.max(1, available + sold + reserved);
  const circumference = 2 * Math.PI * 39;
  const segments = [{ value: available, color: '#28B879' }, { value: sold, color: '#D6B15E' }, { value: reserved, color: '#626262' }];
  let offset = 0;
  const circles = segments.map(segment => { const length = segment.value / total * circumference; const circle = `<circle cx="54" cy="54" r="39" fill="none" stroke="${segment.color}" stroke-width="12" stroke-dasharray="${length} ${circumference - length}" stroke-dashoffset="${-offset}" transform="rotate(-90 54 54)"/>`; offset += length; return circle; }).join('');
  return `<div class="stock-layout"><svg class="donut" viewBox="0 0 108 108"><circle cx="54" cy="54" r="39" fill="none" stroke="#292929" stroke-width="12"/>${circles}<text x="54" y="52" fill="#F5F5F5" text-anchor="middle" font-size="17" font-weight="700" font-family="Plus Jakarta Sans, Inter, sans-serif">${available + sold + reserved}</text><text x="54" y="66" fill="#8E8E93" text-anchor="middle" font-size="7" letter-spacing=".6">UNIDADES</text></svg><div class="stock-legend"><div class="stock-line"><span><i class="legend-dot" style="background:#28B879"></i>Disponível</span><b>${available}</b></div><div class="stock-line"><span><i class="legend-dot" style="background:#D6B15E"></i>Vendido</span><b>${sold}</b></div><div class="stock-line"><span><i class="legend-dot" style="background:#626262"></i>Reservado</span><b>${reserved}</b></div></div></div>`;
}
function lotBadge(status) { const cls = status === 'Ativo' ? 'badge-green' : status === 'Em alerta' ? 'badge-red' : status === 'Finalizado' ? 'badge-neutral' : 'badge-gold'; return `<span class="badge ${cls}">${status}</span>`; }

function lotsPage() {
  const filtered = state.lots.filter(lot => lotFilter === 'all' || (lotFilter === 'active' && statusForLot(lot) === 'Ativo') || (lotFilter === 'analysis' && statusForLot(lot) === 'Em análise') || (lotFilter === 'finished' && statusForLot(lot) === 'Finalizado') || (lotFilter === 'alert' && statusForLot(lot) === 'Em alerta'));
  return `${heading('OPERAÇÃO / AQUISIÇÕES', 'Meus lotes', 'Controle o investimento, as despesas e a recuperação de cada compra.', `<button class="button button-gold" data-action="new-lot">${icon('plus', { size: 16 })}Novo lote</button>`)}
    <div class="tabs">${[['all','Todos'],['analysis','Em análise'],['active','Ativos'],['finished','Finalizados'],['alert','Em alerta']].map(([value,label]) => `<button class="tab ${lotFilter === value ? 'active' : ''}" data-lot-filter="${value}">${label}</button>`).join('')}</div>
    ${filtered.length ? `<div class="lot-card-grid">${filtered.slice().reverse().map(lot => { const recovery = lotRecovery(lot); const products = state.products.filter(product => product.lotId === lot.id); return `<article class="lot-card"><div class="lot-card-top"><div><h3>${escapeHTML(lot.name)}</h3><div class="lot-card-meta">${escapeHTML(lot.source || 'Origem não informada')} · ${dateBR(lot.date)}</div></div>${lotBadge(statusForLot(lot))}</div><div class="lot-card-total">${money(lotTotal(lot))}</div><div class="lot-details"><div><small>Valor pago</small><b>${money(lot.purchase)}</b></div><div><small>Frete</small><b>${money(lot.freight)}</b></div><div><small>Despesas</small><b>${money(lot.extra)}</b></div><div><small>Produtos cadastrados</small><b>${products.length}</b></div><div><small>Unidades cadastradas / previstas</small><b>${lotAllocationSummary(lot).registeredQuantity} / ${num(lot.quantity) || '—'}</b></div><div><small>Método de rateio</small><b>${lot.allocation === 'value' ? 'Por valor' : 'Por qtd.'}</b></div></div>${lotAllocationSummary(lot).pendingQuantity > 0 ? `<div class="allocation-warning">Cadastro parcial: ${lotAllocationSummary(lot).pendingQuantity} unidade(s) ainda não cadastradas. ${money(lotAllocationSummary(lot).unallocatedCost)} do custo permanece pendente de rateio.</div>` : ''}<div class="lot-recovery"><div class="lot-recovery-head"><span>Capital recuperado</span><b class="green-text">${percent(recovery)}</b></div><div class="progress"><span style="width:${recovery}%"></span></div></div><div class="row-actions" style="justify-content:flex-end;margin-top:10px"><button class="text-button" data-edit-lot="${lot.id}">Editar lote</button><button class="text-button" data-add-product-to="${lot.id}">${icon('plus', { size: 14 })}Produto</button><button class="danger-button" data-delete-lot="${lot.id}">Excluir</button></div></article>`; }).join('')}</div>` : emptyState('Nenhum lote nesta categoria', 'Cadastre um lote ou escolha outro filtro para visualizar seus registros.', 'Cadastrar lote', 'new-lot')}`;
}
function productCostLabel(product) { return unitCost(product); }
function productPrice(product) { return num(product.suggestedPrice); }
function productMargin(product) { const cost = productCostLabel(product), price = productPrice(product), fee = (num(product.feePercent ?? state.settings.feePercent) + num(product.taxPercent ?? state.settings.taxPercent)) / 100; return price > 0 && cost > 0 ? ((price * (1 - fee) - cost) / price) * 100 : null; }
function productsPage() {
  const products = state.products.filter(product => productFilter === 'all' || (productFilter === 'available' && availableQty(product) > 0) || (productFilter === 'sold' && num(product.soldQuantity) >= num(product.quantity)) || (productFilter === 'reserved' && num(product.reservedQuantity) > 0));
  return `${heading('OPERAÇÃO / ESTOQUE', 'Produtos', 'Cadastre cada item, acompanhe o custo rateado e controle as unidades disponíveis.', `<button class="button button-gold" data-action="new-product">${icon('plus', { size: 16 })}Novo produto</button>`)}
    <div class="toolbar"><input class="input" id="product-search" placeholder="Buscar por nome, marca, modelo ou código..." aria-label="Buscar produto"><select class="select" id="product-filter"><option value="all" ${productFilter === 'all' ? 'selected' : ''}>Todos os produtos</option><option value="available" ${productFilter === 'available' ? 'selected' : ''}>Disponíveis</option><option value="reserved" ${productFilter === 'reserved' ? 'selected' : ''}>Reservados</option><option value="sold" ${productFilter === 'sold' ? 'selected' : ''}>Sem estoque</option></select><button class="button button-ghost" data-action="export-products">Exportar CSV</button><button class="button button-ghost" id="download-product-template">Modelo CSV</button><label class="button button-ghost" for="import-products-csv" style="cursor:pointer">Importar CSV<input class="hidden" id="import-products-csv" type="file" accept=".csv,text/csv"></label></div>
    <div id="products-table">${productTable(products)}</div>`;
}
function productTable(products) {
  if (!products.length) return emptyState('Nenhum produto cadastrado', 'Adicione os produtos comprados para calcular custos unitários, preços e margens.', 'Cadastrar produto', 'new-product');
  return `<div class="table-wrap"><table><thead><tr><th>Produto</th><th>Lote</th><th class="numeric">Qtd. disp.</th><th class="numeric">Custo unitário</th><th class="numeric">Preço sugerido</th><th class="numeric">Margem estimada</th><th></th></tr></thead><tbody>${products.map(product => { const margin = productMargin(product); const lot = state.lots.find(item => item.id === product.lotId); return `<tr><td><div class="product-name">${product.photo ? `<img class="product-thumb" src="${product.photo}" alt="">` : `<span class="product-placeholder">${icon('products')}</span>`}<span><strong>${escapeHTML(product.name)}</strong><small>${escapeHTML([product.brand, product.model, product.condition, product.barcode].filter(Boolean).join(' · '))}</small></span></div></td><td>${escapeHTML(lot?.name || 'Avulso')}</td><td class="numeric">${availableQty(product)}</td><td class="numeric">${money(productCostLabel(product))}</td><td class="numeric gold-text">${money(productPrice(product))}</td><td class="numeric ${margin === null ? '' : margin >= 0 ? 'green-text' : 'red-text'}">${margin !== null ? `${percent(margin)}` : '—'}</td><td><div class="row-actions"><button class="text-button" data-edit-product="${product.id}">Editar</button>${availableQty(product) > 0 ? `<button class="text-button" data-product-id="${product.id}" data-stock-action="reserve">Reservar</button>` : ''}${num(product.reservedQuantity) > 0 ? `<button class="text-button" data-product-id="${product.id}" data-stock-action="release">Liberar</button>` : ''}<button class="danger-button" data-delete-product="${product.id}">Excluir</button></div></td></tr>`; }).join('')}</tbody></table></div>`;
}
function marketSearchLinks(query) {
  const q = String(query || '').trim();
  if (!q) return '<span class="modal-note">Digite um produto para abrir pesquisas externas.</span>';
  const encoded = encodeURIComponent(q);
  const links = [
    ['Google Shopping', `https://www.google.com/search?tbm=shop&q=${encoded}`],
    ['Mercado Livre', `https://lista.mercadolivre.com.br/${encoded.replace(/%20/g, '-')}`],
    ['Shopee', `https://shopee.com.br/search?keyword=${encoded}`],
    ['Amazon', `https://www.amazon.com.br/s?k=${encoded}`]
  ];
  return links.map(([label, url]) => `<a class="market-search-link" href="${url}" target="_blank" rel="noopener noreferrer">Pesquisar no ${label}${icon('external', { size: 14 })}</a>`).join('');
}
function marketProductMatches(query) {
  const normalized = normalizeSearchText(query);
  if (!normalized) return state.products;
  return state.products.filter(product => normalizeSearchText([product.name, product.brand, product.model, product.barcode, product.notes].join(' ')).includes(normalized));
}
function marketObservationsFor(productId) {
  return state.marketPrices.filter(item => item.productId === productId).sort((a, b) => Date.parse(b.observedAt || 0) - Date.parse(a.observedAt || 0));
}
function marketComparisonPanel(product) {
  if (!product) return `<section class="panel market-comparison-empty"><div class="empty-icon">${icon('search', { size: 28 })}</div><strong>Selecione um produto</strong><p>Escolha um item da sua lista para comparar seu preço com as referências de mercado registradas.</p></section>`;
  const observations = marketObservationsFor(product.id);
  const stats = summarizeMarketPrices(observations);
  const currentPrice = productPrice(product);
  const comparison = comparePriceToMarket(currentPrice, observations);
  const cost = unitCost(product);
  const statusText = comparison.status === 'below-market' ? 'Abaixo da média observada' : comparison.status === 'above-market' ? 'Acima da média observada' : comparison.status === 'near-market' ? 'Próximo da média observada' : comparison.status === 'no-reference' ? 'Sem referências registradas' : 'Sem preço sugerido';
  const history = observations.length ? `<div class="market-history">${observations.slice(0, 8).map(item => `<div class="market-history-row"><span><b>${escapeHTML(item.source)}</b><small>${escapeHTML(item.seller || 'Vendedor não informado')} · ${dateBR(item.observedAt)}</small>${item.url ? `<a href="${escapeHTML(item.url)}" target="_blank" rel="noopener noreferrer">Abrir anúncio${icon('external', { size: 14 })}</a>` : ''}</span><strong>${money(num(item.price) + num(item.shipping))}</strong><button class="danger-button" data-delete-market="${item.id}" aria-label="Excluir referência">Excluir</button></div>`).join('')}</div>` : '<div class="empty">Nenhuma referência de preço registrada para este produto.</div>';
  return `<section class="panel market-comparison"><div class="panel-heading"><div><div class="eyebrow">COMPARAÇÃO DE MERCADO</div><h2 class="panel-title">${escapeHTML(product.name)}</h2><div class="panel-subtitle">${escapeHTML([product.brand, product.model, product.barcode].filter(Boolean).join(' · ') || 'Dados do catálogo LOTEX')}</div></div><button class="button button-gold" id="add-market-observation">${icon('plus', { size: 16 })}Registrar preço</button></div>
    <div class="market-kpis"><div><small>Seu custo unitário</small><b>${money(cost)}</b></div><div><small>Seu preço sugerido</small><b class="gold-text">${money(currentPrice)}</b></div><div><small>Menor referência</small><b class="green-text">${stats.count ? money(stats.min) : '—'}</b></div><div><small>Média observada</small><b>${stats.count ? money(stats.average) : '—'}</b></div></div>
    <div class="market-position ${comparison.status}"><span>${statusText}</span><b>${comparison.differencePercent === null ? '—' : `${comparison.differencePercent > 0 ? '+' : ''}${percent(comparison.differencePercent)} vs. média`}</b></div>
    ${stats.count ? `<div class="market-range"><span>Faixa observada: ${money(stats.min)} – ${money(stats.max)}</span><span>${stats.count} referência(s) · última: ${dateBR(stats.latestDate)}</span></div>` : '<p class="modal-note">Registre preços encontrados manualmente nos sites de pesquisa. O LOTEX não coleta nem confirma preços automaticamente nesta versão.</p>'}
    <div class="market-history-title"><h3>Histórico de referências</h3><span class="badge badge-neutral">${observations.length} registro(s)</span></div>${history}</section>`;
}
function searchPage() {
  const matches = marketProductMatches(marketSearchQuery);
  if (!selectedMarketProductId || !state.products.some(product => product.id === selectedMarketProductId)) selectedMarketProductId = matches[0]?.id || '';
  const selected = state.products.find(product => product.id === selectedMarketProductId) || null;
  return `${heading('INTELIGÊNCIA / PESQUISA', 'Busca inteligente', 'Encontre itens no seu catálogo, abra pesquisas externas e registre preços observados para comparar oportunidades.')}
    <section class="search-hero"><div class="eyebrow">PESQUISA DE PRODUTOS</div><h2>Pesquise no LOTEX e no mercado.</h2><div class="search-row"><input class="input" id="smart-search" value="${escapeHTML(marketSearchQuery)}" placeholder="Nome, marca, modelo ou código de barras..."><button class="button button-gold" id="run-smart-search">Buscar</button></div><div class="market-search-links" id="market-search-links">${marketSearchLinks(marketSearchQuery)}</div><p class="modal-note">As pesquisas externas abrem sites em outra aba. Registre aqui o preço e o frete que você observar; não há raspagem automática nem preço inventado.</p></section>
    <div class="market-layout"><section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Produtos encontrados</h2><div class="panel-subtitle">Resultados do seu catálogo</div></div><span class="badge badge-neutral" id="search-count">${matches.length} produto(s)</span></div><div id="smart-results">${marketProductList(matches)}</div></section><div id="market-comparison-view">${marketComparisonPanel(selected)}</div></div>
    <section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Como funciona a comparação</h2><div class="panel-subtitle">Referências registradas por você, com data, origem e frete.</div></div></div><div class="market-help-grid"><div><b>1. Pesquise</b><p>Use os atalhos para abrir Google Shopping, Mercado Livre, Shopee ou Amazon.</p></div><div><b>2. Registre</b><p>Informe preço, frete, vendedor e link do anúncio encontrado.</p></div><div><b>3. Compare</b><p>O LOTEX calcula menor preço, média, mediana, maior preço e posição do seu preço sugerido.</p></div></div></section>`;
}
function marketProductList(products) {
  if (!products.length) return emptyState('Nenhum produto encontrado', 'Tente outra palavra ou cadastre o produto no módulo Produtos.', 'Cadastrar produto', 'new-product');
  return `<div class="market-product-list">${products.map(product => {
    const stats = summarizeMarketPrices(marketObservationsFor(product.id));
    const active = product.id === selectedMarketProductId;
    return `<button class="market-product-result ${active ? 'selected' : ''}" data-market-select="${product.id}"><span class="market-product-icon">${product.photo ? `<img src="${product.photo}" alt="">` : icon('products')}</span><span class="market-product-info"><b>${escapeHTML(product.name)}</b><small>${escapeHTML([product.brand, product.model, product.barcode].filter(Boolean).join(' · ') || 'Sem detalhes adicionais')}</small><em>${availableQty(product)} unidade(s) disponível(is)</em></span><span class="market-product-prices"><b>${money(productPrice(product))}</b><small>${stats.count ? `${stats.count} ref. · média ${money(stats.average)}` : 'Sem referência'}</small></span><span class="market-chevron">${icon('chevronRight', { size: 16 })}</span></button>`;
  }).join('')}</div>`;
}
function openMarketObservationForm(productId) {
  const product = state.products.find(item => item.id === productId);
  if (!product) return;
  openModal('Registrar preço observado', `Referência manual para ${escapeHTML(product.name)}. Informe o valor visto no anúncio; o LOTEX não consulta nem valida o site automaticamente.`, `
    <div class="field"><label>Origem da referência *</label><select class="select" name="source" required>${['Mercado Livre','Shopee','Amazon','Google Shopping','Loja física','Outro'].map(value => `<option>${value}</option>`).join('')}</select></div>
    <div class="field"><label>Nome do vendedor / loja</label><input class="input" name="seller" maxlength="100" placeholder="Ex.: Loja oficial"></div>
    <div class="form-grid"><div class="field"><label>Preço do produto (R$) *</label><input class="input" name="price" type="number" min="0.01" step=".01" required></div><div class="field"><label>Frete (R$)</label><input class="input" name="shipping" type="number" min="0" step=".01" value="0"></div></div>
    <div class="field"><label>Link do anúncio (opcional)</label><input class="input" name="url" type="url" placeholder="https://..."></div>
    <div class="form-grid"><div class="field"><label>Condição</label><select class="select" name="condition"><option>Mesmo estado do meu produto</option><option>Novo</option><option>Usado</option><option>Recondicionado</option></select></div><div class="field"><label>Data observada</label><input class="input" name="observedAt" type="date" value="${new Date().toISOString().slice(0,10)}" required></div></div>
    <div class="field"><label>Observação</label><textarea class="textarea" name="notes" rows="2" placeholder="Variações, disponibilidade, condição..."></textarea></div>`, async form => {
      const price = num(form.get('price')), shipping = num(form.get('shipping'));
      if (!(price > 0) || shipping < 0) throw new Error('Informe preço maior que zero e frete não negativo.');
      const url = String(form.get('url') || '').trim();
      if (url && !/^https?:\/\//i.test(url)) throw new Error('O link deve começar com http:// ou https://.');
      const record = { id: id(), productId, source: String(form.get('source')), seller: String(form.get('seller') || '').trim(), price, shipping, totalPrice: price + shipping, url, condition: String(form.get('condition')), observedAt: new Date(`${form.get('observedAt')}T12:00:00`).toISOString(), notes: String(form.get('notes') || '').trim(), createdAt: new Date().toISOString() };
      await writeItem('marketPrices', record);
      state.marketPrices.push(record);
      selectedMarketProductId = productId;
      renderPage();
      toast('Referência de mercado registrada.');
    });
}
async function deleteMarketObservation(observationId) {
  if (!await confirmDialog({ title: 'Excluir referência de preço?', message: 'Esta referência será removida do histórico do produto. Os demais dados não são afetados.', confirmLabel: 'Excluir', danger: true })) return;
  await deleteItem('marketPrices', observationId);
  state.marketPrices = state.marketPrices.filter(item => item.id !== observationId);
  renderPage();
  toast('Referência removida.');
}
function pricingPage() {
  const history = (state.settings.pricingHistory || []).slice(0, 6);
  return `${heading('PRECIFICAÇÃO / SIMULAÇÃO', 'Precificador', 'Simule o preço considerando custo real, tarifas fixas, taxas variáveis, impostos, publicidade e margem.', '')}
    <div class="price-grid"><section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Entradas e custos</h2><div class="panel-subtitle">Os resultados são atualizados em tempo real.</div></div></div>
      <div class="field"><label>Produto cadastrado (opcional)</label><select class="select" id="price-product"><option value="">Simulação manual</option>${state.products.map(product => `<option value="${product.id}">${escapeHTML(product.name)} — ${money(unitCost(product))}</option>`).join('')}</select></div>
      <div class="form-grid"><div class="field"><label>Custo de aquisição / rateado (R$)</label><input class="input" id="price-cost" type="number" min="0" step=".01" value="0"></div><div class="field"><label>Outras despesas por unidade (R$)</label><input class="input" id="price-extra" type="number" min="0" step=".01" value="0"></div><div class="field"><label>Embalagem (R$)</label><input class="input" id="price-packaging" type="number" min="0" step=".01" value="0"></div><div class="field"><label>Frete subsidiado por você (R$)</label><input class="input" id="price-shipping" type="number" min="0" step=".01" value="0"></div><div class="field"><label>Tarifa fixa por transação (R$)</label><input class="input" id="price-fixed-fee" type="number" min="0" step=".01" value="${num(state.settings.fixedTransactionFee).toFixed(2)}"></div><div class="field"><label>Taxas de venda (%)</label><input class="input" id="price-fees" type="number" min="0" max="99.9" step=".1" value="${state.settings.feePercent}"></div><div class="field"><label>Impostos (%)</label><input class="input" id="price-tax" type="number" min="0" max="99.9" step=".1" value="${state.settings.taxPercent}"></div><div class="field"><label>Publicidade/comissão extra (%)</label><input class="input" id="price-advertising" type="number" min="0" max="99.9" step=".1" value="${num(state.settings.advertisingPercent)}"></div></div>
      <div class="field"><label>Margem desejada sobre o preço de venda</label><div class="range-row"><input id="price-margin" type="range" min="0" max="80" step="1" value="${state.settings.targetMargin}"><span class="range-value" id="price-margin-label">${state.settings.targetMargin}%</span></div></div>
      <div class="form-grid"><div class="field"><label>Preço de venda manual (opcional)</label><input class="input" id="price-manual" type="number" min="0" step=".01" placeholder="Testar uma oferta"></div><div class="field"><label>Arredondamento do recomendado</label><select class="select" id="price-rounding"><option value="none" ${state.settings.priceRounding==='none'?'selected':''}>Centavos exatos</option><option value="ending90" ${state.settings.priceRounding==='ending90'?'selected':''}>Final ,90</option><option value="ending99" ${state.settings.priceRounding==='ending99'?'selected':''}>Final ,99</option><option value="integer" ${state.settings.priceRounding==='integer'?'selected':''}>Próximo real inteiro</option></select></div></div>
      <div class="price-actions"><button class="button button-gold" id="save-price-product" disabled>Aplicar preço no produto</button><button class="button button-ghost" id="save-price-simulation" disabled>Salvar simulação</button></div>
      <p class="modal-note">Margem calculada sobre o preço final de venda. A tarifa fixa é considerada uma vez por transação; ao simular uma unidade, representa uma venda de uma unidade.</p>
    </section><section class="panel" id="price-output"><div class="result-placeholder">${icon('pricing', { size: 28 })}<p>Preencha um custo maior que zero para visualizar o resultado.</p></div></section></div>
    <section class="panel price-history-panel"><div class="panel-heading"><div><h2 class="panel-title">Simulações recentes</h2><div class="panel-subtitle">Histórico salvo neste navegador.</div></div><span class="badge badge-neutral">${history.length} registro(s)</span></div>${history.length ? history.map(item => `<div class="list-row"><span><strong>${escapeHTML(item.productName || 'Simulação manual')}</strong><small>${dateBR(item.date)} · Margem-alvo ${percent(num(item.marginPercent))}</small></span><span class="numeric">${money(item.recommendedPrice)}</span></div>`).join('') : '<div class="empty">Nenhuma simulação salva ainda.</div>'}</section>`;
}
function calculatePrice() {
  const values = {
    cost: num($('#price-cost')?.value), fixedExpense: num($('#price-extra')?.value),
    packagingCost: num($('#price-packaging')?.value), shippingCost: num($('#price-shipping')?.value),
    fixedTransactionFee: num($('#price-fixed-fee')?.value), feePercent: num($('#price-fees')?.value),
    taxPercent: num($('#price-tax')?.value), advertisingPercent: num($('#price-advertising')?.value),
    marginPercent: num($('#price-margin')?.value), salePrice: num($('#price-manual')?.value), rounding: $('#price-rounding')?.value || 'none'
  };
  const output = $('#price-output');
  if (!output) return;
  $('#price-margin-label').textContent = `${Math.round(values.marginPercent)}%`;
  let result;
  try {
    result = calculatePricing(values);
  } catch (error) {
    output.innerHTML = `<div class="empty-state"><strong class="red-text">Não foi possível calcular</strong><p>${escapeHTML(error.message)}</p></div>`;
    lastPriceResult = null;
    $('#save-price-product').disabled = true;
    $('#save-price-simulation').disabled = true;
    return;
  }
  const productId = $('#price-product').value;
  const product = state.products.find(item => item.id === productId);
  lastPriceResult = { ...values, ...result, productId, productName: product?.name || 'Simulação manual' };
  $('#save-price-product').disabled = !productId;
  $('#save-price-simulation').disabled = false;
  const price = result.appliedPrice;
  const parts = [
    { label: 'Produto e despesas unitárias', value: result.acquisitionCost + result.otherFixedExpense + result.packagingCost + result.shippingCost, color: '#626262' },
    { label: 'Tarifa fixa', value: result.fixedTransactionFee, color: '#8B7548' },
    { label: 'Taxas, impostos e publicidade', value: result.fees + result.taxes + result.advertising, color: 'var(--gold)' },
    { label: 'Lucro líquido', value: Math.max(0, result.profit), color: 'var(--green)' }
  ];
  const sumParts = parts.reduce((sum, item) => sum + item.value, 0) || 1;
  const scenarios = buildPricingScenarios(values, [10, 20, 30, 40, 50]);
  output.innerHTML = `<div class="eyebrow">RESULTADO DA SIMULAÇÃO</div>
    <div class="finance-result-grid"><div class="finance-result-card"><div class="kpi-label">PREÇO MÍNIMO · PONTO DE EQUILÍBRIO</div><div class="finance-number">${money(result.breakEvenPrice)}</div></div><div class="finance-result-card featured"><div class="kpi-label">PREÇO RECOMENDADO</div><div class="finance-number gold-text">${money(result.recommendedPrice)}</div><small>Margem-alvo: ${percent(values.marginPercent)}</small></div></div>
    <div class="profit-highlight"><div><div class="kpi-label">LUCRO LÍQUIDO ESTIMADO ${values.salePrice > 0 ? 'NO PREÇO INFORMADO' : 'NO RECOMENDADO'}</div><div class="finance-number ${result.profit>=0?'green-text':'red-text'}">${money(result.profit)}</div></div><span class="badge ${result.profit>=0?'badge-green':'badge-red'}">Margem ${percent(result.actualMargin)}</span></div>
    <div class="finance-kpis"><div><small>ROI sobre custo</small><b class="${result.roi>=0?'green-text':'red-text'}">${percent(result.roi)}</b></div><div><small>Markup sobre custo</small><b>${percent(result.markup)}</b></div><div><small>Líquido após taxas</small><b>${money(result.netAfterVariableCosts)}</b></div></div>
    <div class="kpi-label">COMPOSIÇÃO FINANCEIRA · PREÇO APLICADO ${money(price)}</div><div class="price-breakdown">${parts.map(part=>`<span style="width:${Math.max(0,part.value/sumParts*100)}%;background:${part.color}"></span>`).join('')}</div><div class="finance-breakdown">${parts.map(part=>`<div><span><i style="background:${part.color}"></i>${part.label}</span><b>${money(part.value)}</b></div>`).join('')}</div>
    <div class="scenario-box"><div class="panel-heading"><h3 class="panel-title">Simulação por margem</h3><span class="panel-subtitle">Preço para cada objetivo</span></div><div class="scenario-grid">${scenarios.map(item=>`<div class="scenario-item"><small>${item.marginPercent}% margem</small><b>${item.valid?money(item.price):'—'}</b></div>`).join('')}</div></div>
    <p class="modal-note">O lucro estimado desconta custo, embalagem, frete informado, tarifa fixa, taxas percentuais, impostos e publicidade. O resultado real depende das despesas efetivas.</p>`;
}
async function savePriceSimulation() {
  if (!lastPriceResult) return;
  const record = { id: id(), date: new Date().toISOString(), productId: lastPriceResult.productId || '', productName: lastPriceResult.productName, cost: lastPriceResult.fixedCosts, recommendedPrice: lastPriceResult.recommendedPrice, appliedPrice: lastPriceResult.appliedPrice, profit: lastPriceResult.profit, marginPercent: lastPriceResult.marginPercent, actualMargin: lastPriceResult.actualMargin, roi: lastPriceResult.roi, feePercent: lastPriceResult.feePercent, taxPercent: lastPriceResult.taxPercent, advertisingPercent: lastPriceResult.advertisingPercent };
  state.settings.pricingHistory = [record, ...(state.settings.pricingHistory || [])].slice(0, 50);
  await saveSettings();
  toast('Simulação salva no histórico.');
  renderPage();
}
function assistantContext() {
  return {
    lots: state.lots,
    products: state.products.map(product => ({
      ...product,
      unitCost: unitCost(product),
      availableQuantity: availableQty(product),
      suggestedPrice: productPrice(product)
    })),
    sales: state.sales,
    marketPrices: state.marketPrices,
    settings: state.settings,
    lotCost: lotTotal
  };
}
function assistantPage() {
  const brief = buildAssistantBrief(assistantContext());
  const messages = state.assistantMessages.slice(-40);
  const conversation = messages.length ? messages.map(message => `<div class="assistant-message ${message.role === 'user' ? 'user' : 'bot'}"><div class="assistant-message-label">${message.role === 'user' ? 'VOCÊ' : 'ANALISTA LOTEX · LOCAL'}</div><div>${escapeHTML(message.content).replace(/\n/g, '<br>')}</div><small>${dateBR(message.createdAt)}</small></div>`).join('') : `<div class="assistant-welcome"><div class="assistant-avatar">${icon('assistant', { size: 22 })}</div><b>Olá! Sou o Analista LOTEX.</b><p>Posso resumir sua operação, analisar lotes, identificar produtos com margem baixa e apontar estoque antigo usando os dados cadastrados neste dispositivo.</p><div class="assistant-disclaimer">Modo local baseado em regras e dados do LOTEX. Não é um modelo generativo conectado à internet.</div></div>`;
  const alerts = brief.insights.slice(0, 7).map(item => `<div class="insight ${item.type === 'danger' ? 'danger' : item.type === 'warning' ? 'warning' : item.type === 'opportunity' ? 'opportunity' : ''}"><b>${escapeHTML(item.title)}</b><br>${escapeHTML(item.description)}${item.action ? `<small class="assistant-action-hint">Ação sugerida: ${escapeHTML(item.action)}</small>` : ''}</div>`).join('');
  const ranking = brief.productRanking.length ? brief.productRanking.slice(0, 3).map((row, index) => `<div class="assistant-rank-row"><span><b>${index + 1}. ${escapeHTML(row.product.name)}</b><small>${row.available} unidade(s) disponíveis · margem ${percent(row.margin)}</small></span><strong class="${row.profit >= 0 ? 'green-text' : 'red-text'}">${money(row.profit)}</strong></div>`).join('') : '<div class="empty">Cadastre produtos com custo e preço para montar o ranking.</div>';
  return `${heading('INTELIGÊNCIA / COPILOTO', 'Robô LOTEX', 'Análise da operação, alertas e simulações com base nos seus registros.')} 
    <div class="assistant-kpi-strip"><span><small>LOTES</small><b>${brief.kpis.lots}</b></span><span><small>PRODUTOS</small><b>${brief.kpis.products}</b></span><span><small>DISPONÍVEIS</small><b>${brief.kpis.availableUnits}</b></span><span><small>INVESTIMENTO</small><b>${money(brief.kpis.totalInvestment)}</b></span><span><small>LUCRO REALIZADO</small><b class="${brief.kpis.realizedProfit >= 0 ? 'green-text' : 'red-text'}">${money(brief.kpis.realizedProfit)}</b></span></div>
    <div class="assistant-layout assistant-layout-v2"><div class="assistant-main-column">
      <section class="panel assistant-chat-panel"><div class="panel-heading"><div><div class="eyebrow">ANALISTA LOTEX</div><h2 class="panel-title">Copiloto analítico</h2><div class="panel-subtitle">Respostas locais, explicáveis e vinculadas aos seus dados.</div></div><span class="badge badge-gold">MODO LOCAL</span></div>
        <div class="assistant-chat-log" id="assistant-chat-log">${conversation}</div>
        <div class="assistant-quick-prompts"><button class="tab" data-assistant-prompt="Faça um resumo da minha operação">Resumo da operação</button><button class="tab" data-assistant-prompt="Quais produtos têm melhor margem?">Melhor margem</button><button class="tab" data-assistant-prompt="Tenho estoque parado?">Estoque parado</button><button class="tab" data-assistant-prompt="Analise meus lotes e o capital recuperado">Analisar lotes</button><button class="tab" data-assistant-prompt="Como estão os preços de mercado?">Mercado</button></div>
        <form id="assistant-chat-form" class="assistant-chat-form"><input class="input" id="assistant-chat-input" maxlength="500" placeholder="Pergunte sobre seus lotes, produtos ou resultados..." autocomplete="off"><button class="button button-gold" type="submit">Enviar${icon('arrowUpRight', { size: 16 })}</button></form>
        <div class="assistant-chat-footer"><span>As respostas usam apenas os dados armazenados neste navegador.</span><button class="text-button" id="clear-assistant-history">Limpar conversa</button></div>
      </section>
      <section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Simulador: vale a pena comprar?</h2><div class="panel-subtitle">Teste uma oportunidade antes de comprometer seu capital.</div></div><span class="badge badge-neutral">CENÁRIO HIPOTÉTICO</span></div>
        <form id="assistant-purchase-form"><div class="form-grid"><div class="field"><label>Valor de aquisição (R$)</label><input class="input" name="acquisition" type="number" min="0" step=".01" required placeholder="Ex.: 3000"></div><div class="field"><label>Frete (R$)</label><input class="input" name="freight" type="number" min="0" step=".01" value="0"></div><div class="field"><label>Outras despesas (R$)</label><input class="input" name="extra" type="number" min="0" step=".01" value="0"></div><div class="field"><label>Quantidade de itens</label><input class="input" name="quantity" type="number" min="1" step="1" required placeholder="Ex.: 40"></div><div class="field"><label>Preço médio de revenda por unidade (R$)</label><input class="input" name="averageSalePrice" type="number" min="0" step=".01" required placeholder="Ex.: 150"></div><div class="field"><label>Perda / itens sem condição de venda (%)</label><input class="input" name="lossPercent" type="number" min="0" max="99.9" step=".1" value="10"></div><div class="field"><label>Taxas de venda (%)</label><input class="input" name="feePercent" type="number" min="0" max="99.9" step=".1" value="${num(state.settings.feePercent)}"></div><div class="field"><label>Impostos (%)</label><input class="input" name="taxPercent" type="number" min="0" max="99.9" step=".1" value="${num(state.settings.taxPercent)}"></div><div class="field"><label>Publicidade / comissão (%)</label><input class="input" name="advertisingPercent" type="number" min="0" max="99.9" step=".1" value="${num(state.settings.advertisingPercent)}"></div><div class="field"><label>Tarifa fixa média por unidade (R$)</label><input class="input" name="fixedFeePerUnit" type="number" min="0" step=".01" value="${num(state.settings.fixedTransactionFee)}"></div></div><button class="button button-gold" type="submit">Analisar oportunidade</button></form><div id="assistant-purchase-result" class="assistant-purchase-result"><div class="empty">Informe os dados do lote para estimar o resultado.</div></div>
      </section>
    </div><div class="assistant-side-column"><section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Alertas e oportunidades</h2><div class="panel-subtitle">Prioridades encontradas na sua operação.</div></div><button class="text-button" id="refresh-assistant">Atualizar</button></div>${alerts}</section><section class="panel"><h2 class="panel-title">Produtos com melhor lucro estimado</h2><div class="panel-subtitle">Estimativa por unidade disponível; não é lucro realizado.</div>${ranking}</section><section class="panel assistant-guardrail"><h2 class="panel-title">Como o Robô trabalha</h2><p>Na Parte 5, o analista é local e determinístico. Ele aplica regras aos seus dados, explica os motivos e não inventa preços ou informações externas.</p><p>Uma IA generativa poderá ser conectada futuramente por um serviço seguro, com limites de uso e custo explicitados.</p></section></div></div>`;
}
async function sendAssistantMessage(rawMessage) {
  const content = String(rawMessage || '').trim();
  if (!content) return;
  if (content.length > 500) { toast('A pergunta deve ter até 500 caracteres.', true); return; }
  const userMessage = { id: id(), role: 'user', content, createdAt: new Date().toISOString() };
  await writeItem('assistantMessages', userMessage);
  state.assistantMessages.push(userMessage);
  const answer = replyToAssistant(content, assistantContext());
  const botMessage = { id: id(), role: 'assistant', content: answer, createdAt: new Date().toISOString() };
  await writeItem('assistantMessages', botMessage);
  state.assistantMessages.push(botMessage);
  if (state.assistantMessages.length > 100) {
    const removed = state.assistantMessages.splice(0, state.assistantMessages.length - 100);
    for (const item of removed) await deleteItem('assistantMessages', item.id);
  }
  renderPage();
  $('#assistant-chat-log')?.scrollTo({ top: $('#assistant-chat-log').scrollHeight, behavior: 'smooth' });
}
async function clearAssistantHistory() {
  if (!await confirmDialog({ title: 'Limpar a conversa do Robô LOTEX?', message: 'Somente as mensagens da conversa serão apagadas. Seus lotes, produtos e vendas serão mantidos.', confirmLabel: 'Limpar conversa', danger: true })) return;
  await clearStore('assistantMessages');
  state.assistantMessages = [];
  renderPage();
  toast('Conversa limpa. Seus dados comerciais foram preservados.');
}
function renderPurchaseEvaluation(form) {
  const values = Object.fromEntries(['acquisition','freight','extra','quantity','averageSalePrice','lossPercent','feePercent','taxPercent','advertisingPercent','fixedFeePerUnit'].map(key => [key, num(form.get(key))]));
  const result = evaluateLotPurchase(values);
  $('#assistant-purchase-result').innerHTML = `<div class="assistant-evaluation ${result.viable ? 'positive' : 'negative'}"><div class="assistant-evaluation-head"><span class="eyebrow">RESULTADO DA SIMULAÇÃO</span><span class="badge ${result.viable ? 'badge-green' : 'badge-red'}">${result.viable ? 'Lucro projetado' : 'Prejuízo projetado'}</span></div><div class="assistant-evaluation-profit ${result.viable ? 'green-text' : 'red-text'}">${money(result.expectedProfit)}</div><div class="assistant-evaluation-grid"><div><small>Investimento total</small><b>${money(result.investment)}</b></div><div><small>Unidades vendáveis</small><b>${result.saleableUnits.toLocaleString('pt-BR',{maximumFractionDigits:2})}</b></div><div><small>Faturamento bruto estimado</small><b>${money(result.grossRevenue)}</b></div><div><small>ROI projetado</small><b class="${result.roi >= 0 ? 'green-text' : 'red-text'}">${percent(result.roi)}</b></div><div><small>Preço médio de equilíbrio</small><b>${money(result.breakEvenAveragePrice)}</b></div><div><small>Lucro por unidade vendável</small><b>${money(result.profitPerSaleableUnit)}</b></div></div><div class="assistant-assumptions"><b>Premissas da simulação</b>${result.assumptions.map(item => `<p>• ${escapeHTML(item)}</p>`).join('')}</div></div>`;
}
function buildInsights() {
  const t = totals(); const products = state.products.length; const available = t.availableCount; const sold = state.products.reduce((sum, item) => sum + num(item.soldQuantity), 0);
  const results = [];
  results.push({ type: 'warning', title: 'Visão do capital', text: `O investimento registrado em lotes é ${money(t.invested)}. O estoque disponível soma ${available} unidade(s), com valor potencial de venda de ${money(t.stockValue)} usando os preços cadastrados.` });
  results.push({ type: t.realizedProfit >= 0 ? '' : 'danger', title: 'Resultado das vendas', text: `${state.sales.length} venda(s) registradas, faturamento bruto de ${money(t.revenue)} e lucro líquido registrado de ${money(t.realizedProfit)}.` });
  results.push({ type: 'warning', title: 'Qualidade do cadastro', text: products ? `${products} produto(s) cadastrados. Confira se todos têm custo, preço sugerido e lote associados corretamente.` : 'Nenhum produto cadastrado ainda. Adicione os itens para começar a avaliar margem e giro.' });
  results.push({ type: '', title: 'Movimentação de estoque', text: `${available} unidade(s) disponíveis e ${sold} unidade(s) vendidas. Revise os itens reservados antes de registrar novas vendas.` });
  results.push({ type: state.marketPrices.length ? '' : 'warning', title: 'Referências de mercado', text: state.marketPrices.length ? `${state.marketPrices.length} referência(s) de preço registradas manualmente. Compare sempre itens de mesma condição, modelo e frete.` : 'Nenhuma referência de mercado cadastrada. Use a Busca inteligente para pesquisar em lojas e registrar preços observados.' });
  return results;
}
function opportunities() {
  const items = [];
  const lowMargin = state.products.filter(product => productPrice(product) > 0 && productMargin(product) < 10 && availableQty(product) > 0);
  if (lowMargin.length) items.push({ type: 'danger', title: `${lowMargin.length} produto(s) com margem abaixo de 10%`, text: 'Revise taxas, custo rateado e preço antes de vender.' });
  const noPrice = state.products.filter(product => !productPrice(product) && availableQty(product) > 0);
  if (noPrice.length) items.push({ type: 'warning', title: `${noPrice.length} produto(s) sem preço sugerido`, text: 'Use o Precificador para calcular um preço mínimo e recomendado.' });
  const emptyLots = state.lots.filter(lot => !state.products.some(product => product.lotId === lot.id));
  if (emptyLots.length) items.push({ type: 'warning', title: `${emptyLots.length} lote(s) sem produtos vinculados`, text: 'Cadastre os itens para que o sistema calcule o rateio individual.' });
  const marketSignals = buildCommercialOpportunities(state.products, state.marketPrices, { alertDays: state.settings.alertDays || 45 });
  items.push(...marketSignals);
  const unbenchmarked = state.products.filter(product => availableQty(product) > 0 && productPrice(product) > 0 && !state.marketPrices.some(item => item.productId === product.id));
  if (unbenchmarked.length) items.push({ type: 'warning', title: `${unbenchmarked.length} produto(s) sem referência de mercado`, text: 'Pesquise os preços em fontes externas e registre observações na Busca inteligente para comparar.' });
  if (!items.length) items.push({ type: '', title: 'Nenhum alerta identificado', text: 'Continue mantendo os custos, preços e movimentações atualizados.' });
  return items.slice(0, 10);
}
function salesPage() {
  const performance = summarizeSalesPerformance(state.sales);
  return `${heading('FINANCEIRO / MOVIMENTAÇÕES', 'Vendas', 'Registre vendas, taxas, despesas e lucro líquido realizado.', `<button class="button button-green" data-action="new-sale">${icon('plus', { size: 16 })}Registrar venda</button>`)}
    <div class="kpi-grid">${kpi('Total recebido', money(performance.revenue), `${performance.count} venda(s)`, icon('trendUp'))}${kpi('Taxas e despesas', money(performance.fees + performance.taxes + performance.advertising + performance.expenses), 'Inclui tarifas e publicidade', icon('minus'))}${kpi('Lucro líquido realizado', money(performance.profit), 'Após custos e despesas informados', icon('coins'), performance.profit >= 0 ? 'positive' : 'negative')}${kpi('Unidades vendidas', performance.units, 'Saídas registradas', icon('box'))}</div>
    <section class="panel"><div class="panel-heading"><h2 class="panel-title">Histórico de vendas</h2><button class="button button-ghost" data-action="export-sales">Exportar CSV</button></div>${state.sales.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Produto</th><th>Canal</th><th class="numeric">Qtd.</th><th class="numeric">Recebido</th><th class="numeric">Descontos</th><th class="numeric">Lucro líquido</th><th class="numeric">Margem</th></tr></thead><tbody>${state.sales.slice().reverse().map(sale => `<tr><td>${dateBR(sale.date)}</td><td><strong>${escapeHTML(sale.productName)}</strong></td><td>${escapeHTML(sale.channel || 'Não informado')}</td><td class="numeric">${sale.quantity}</td><td class="numeric">${money(sale.total)}</td><td class="numeric red-text">${money(num(sale.fees)+num(sale.taxes)+num(sale.advertising)+num(sale.extra)+num(sale.fixedFee))}</td><td class="numeric ${sale.profit >= 0 ? 'green-text' : 'red-text'}">${money(sale.profit)}</td><td class="numeric">${sale.total>0?percent(num(sale.profit)/num(sale.total)*100):'—'}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">Total</td><td class="numeric">${state.sales.reduce((sum, sale) => sum + num(sale.quantity), 0)}</td><td class="numeric">${money(state.sales.reduce((sum, sale) => sum + num(sale.total), 0))}</td><td class="numeric red-text">${money(state.sales.reduce((sum, sale) => sum + num(sale.fees) + num(sale.taxes) + num(sale.advertising) + num(sale.extra) + num(sale.fixedFee), 0))}</td><td class="numeric ${state.sales.reduce((sum, sale) => sum + num(sale.profit), 0) >= 0 ? 'green-text' : 'red-text'}">${money(state.sales.reduce((sum, sale) => sum + num(sale.profit), 0))}</td><td></td></tr></tfoot></table></div>` : emptyState('Nenhuma venda registrada', 'As vendas registradas aqui atualizam o estoque e o resultado financeiro.', 'Registrar venda', 'new-sale')}</section>`;
}
function statisticsPage() {
  const t = totals();
  const performance = summarizeSalesPerformance(state.sales);
  const monthly = groupSalesByMonth(state.sales, new Date(), 6);
  const ranked = state.products.map(product => {
    const cost = unitCost(product);
    const feePercent = num(product.feePercent ?? state.settings.feePercent);
    const taxPercent = num(product.taxPercent ?? state.settings.taxPercent);
    const advertisingPercent = num(product.advertisingPercent ?? state.settings.advertisingPercent);
    const price = productPrice(product);
    const profit = price > 0 ? price * (1 - (feePercent + taxPercent + advertisingPercent) / 100) - cost : null;
    return { product, cost, price, profit, roi: cost > 0 && profit !== null ? profit / cost * 100 : null };
  }).filter(item => item.profit !== null).sort((a,b) => b.profit-a.profit).slice(0,8);
  const maxRevenue = Math.max(1, ...monthly.map(item => item.revenue));
  return `${heading('FINANCEIRO / INDICADORES', 'Estatísticas', 'Indicadores calculados a partir dos seus registros reais.')}
    <div class="kpi-grid">${kpi('Investimento em lotes', money(t.invested), `${state.lots.length} lote(s)`, icon('wallet'))}${kpi('Valor potencial do estoque', money(t.stockValue), `${t.availableCount} unidade(s) disponíveis`, icon('box'))}${kpi('Faturamento bruto', money(performance.revenue), `${performance.count} venda(s)`, icon('trendUp'))}${kpi('Lucro realizado', money(performance.profit), `Margem ${percent(performance.marginPercent)} · ROI ${percent(performance.roiPercent)}`, icon('coins'), performance.profit >= 0 ? 'positive' : 'negative')}</div>
    <div class="dashboard-grid"><section class="panel"><div class="panel-heading"><div><h2 class="panel-title">Faturamento e lucro por mês</h2><div class="panel-subtitle">Últimos seis meses · valores registrados</div></div></div><div class="monthly-bars">${monthly.map(item=>`<div class="month-column"><div class="month-bar-wrap"><span class="month-revenue" style="height:${item.revenue/maxRevenue*100}%" title="Faturamento ${money(item.revenue)}"></span><span class="month-profit" style="height:${Math.max(0,item.profit)/maxRevenue*100}%" title="Lucro ${money(item.profit)}"></span></div><small>${item.label}</small><b>${money(item.revenue)}</b></div>`).join('')}</div><div class="chart-legend"><span><i class="legend-dot" style="background:var(--gold)"></i>Faturamento</span><span><i class="legend-dot" style="background:var(--green)"></i>Lucro</span></div></section><section class="panel"><h2 class="panel-title">Composição financeira</h2>${[['Custo dos produtos',performance.cost],['Taxas de venda',performance.fees],['Impostos',performance.taxes],['Publicidade',performance.advertising],['Outras despesas e tarifa fixa',performance.expenses],['Lucro líquido',performance.profit]].map(([label,value])=>`<div class="list-row"><span>${label}</span><b class="numeric ${label==='Lucro líquido'?(value>=0?'green-text':'red-text'):''}">${money(value)}</b></div>`).join('')}</section></div>
    <section class="panel"><h2 class="panel-title">Produtos com maior lucro estimado por unidade</h2><p class="panel-subtitle">Estimativa baseada no preço sugerido, custos e percentuais atuais; não representa lucro realizado.</p>${ranked.length?`<div class="table-wrap"><table><thead><tr><th>Produto</th><th class="numeric">Custo</th><th class="numeric">Preço</th><th class="numeric">Lucro estimado</th><th class="numeric">ROI estimado</th></tr></thead><tbody>${ranked.map(item=>`<tr><td><strong>${escapeHTML(item.product.name)}</strong></td><td class="numeric">${money(item.cost)}</td><td class="numeric">${money(item.price)}</td><td class="numeric ${item.profit>=0?'green-text':'red-text'}">${money(item.profit)}</td><td class="numeric">${percent(item.roi)}</td></tr>`).join('')}</tbody></table></div>`:emptyState('Sem dados suficientes','Cadastre produtos com custo e preço sugerido para montar o ranking.')}</section>
    <section class="panel"><h2 class="panel-title">Resumo por lote</h2>${state.lots.length?state.lots.map(lot=>`<div class="list-row"><span>${escapeHTML(lot.name)}<small>${statusForLot(lot)}</small></span><b class="numeric">${money(lotTotal(lot))}</b></div>`).join(''):emptyState('Nenhum lote cadastrado','Cadastre lotes para gerar estatísticas.')}</section>`;
}
function settingsPage() {
  return `${heading('SISTEMA / PREFERÊNCIAS', 'Configurações', 'Configure as regras financeiras e cuide da segurança dos seus dados.')}
    <div class="settings-layout"><section class="panel settings-nav">${[['finance','Preferências financeiras'],['data','Backup e dados'],['about','Sobre o LOTEX']].map(([tab,label]) => `<button class="${settingsTab === tab ? 'active' : ''}" data-settings-tab="${tab}">${label}</button>`).join('')}</section><section class="panel" id="settings-content">${settingsTab === 'finance' ? `<h2 class="panel-title">Regras financeiras</h2><div class="form-grid"><div class="field"><label>Taxa padrão de venda (%)</label><input class="input" id="setting-fee" type="number" min="0" max="99.9" step=".1" value="${state.settings.feePercent}"></div><div class="field"><label>Imposto padrão (%)</label><input class="input" id="setting-tax" type="number" min="0" max="99.9" step=".1" value="${state.settings.taxPercent}"></div><div class="field"><label>Publicidade/comissão adicional (%)</label><input class="input" id="setting-advertising" type="number" min="0" max="99.9" step=".1" value="${num(state.settings.advertisingPercent)}"></div><div class="field"><label>Tarifa fixa por transação (R$)</label><input class="input" id="setting-fixed-fee" type="number" min="0" step=".01" value="${num(state.settings.fixedTransactionFee).toFixed(2)}"></div><div class="field"><label>Margem desejada (%)</label><input class="input" id="setting-margin" type="number" min="0" max="80" step=".1" value="${state.settings.targetMargin}"></div><div class="field"><label>Método padrão de rateio</label><select class="select" id="setting-allocation"><option value="quantity" ${state.settings.allocation === 'quantity' ? 'selected' : ''}>Por quantidade</option><option value="value" ${state.settings.allocation === 'value' ? 'selected' : ''}>Proporcional ao valor de referência</option></select></div></div><div class="field"><label>Arredondamento padrão</label><select class="select" id="setting-rounding"><option value="none" ${state.settings.priceRounding==='none'?'selected':''}>Centavos exatos</option><option value="ending90" ${state.settings.priceRounding==='ending90'?'selected':''}>Final ,90</option><option value="ending99" ${state.settings.priceRounding==='ending99'?'selected':''}>Final ,99</option><option value="integer" ${state.settings.priceRounding==='integer'?'selected':''}>Próximo real inteiro</option></select></div><button class="button button-gold" id="save-settings">Salvar preferências</button><p class="modal-note">As alterações afetam novos cálculos e o rateio apresentado nos produtos vinculados aos lotes.</p>` : settingsTab === 'data' ? `<h2 class="panel-title">Backup e dados</h2><p class="muted">Exporte seus registros regularmente. Os dados desta versão ficam armazenados neste navegador e não são enviados para uma nuvem.</p><div class="toolbar"><button class="button button-gold" id="export-backup">Exportar backup completo (JSON)</button><label class="button button-ghost" for="import-backup" style="cursor:pointer">Restaurar backup<input id="import-backup" type="file" accept="application/json" class="hidden"></label></div><button class="button button-danger" id="clear-data">Apagar todos os dados</button><p class="modal-note">Apagar os dados é permanente neste navegador. Faça uma exportação antes.</p>` : `<h2 class="panel-title">LOTEX · Versão ${APP_VERSION}</h2><p class="muted">Plataforma independente de gestão de lotes, produtos, precificação e vendas.</p><p class="modal-note">Desenvolvimento inicial coordenado pelo ChatGPT, com revisão técnica prevista pelo Claude e direção visual baseada no blueprint do Gemini.</p>`}</section></div>`;
}

function bindPageEvents() {
  $$('[data-action]').forEach(button => button.addEventListener('click', () => handleAction(button.dataset.action)));
  $$('[data-page]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.page)));
  $$('[data-lot-filter]').forEach(button => button.addEventListener('click', () => { lotFilter = button.dataset.lotFilter; renderPage(); }));
  $$('[data-add-product-to]').forEach(button => button.addEventListener('click', () => openProductForm(button.dataset.addProductTo)));
  $$('[data-delete-lot]').forEach(button => button.addEventListener('click', () => deleteLot(button.dataset.deleteLot)));
  $$('[data-edit-lot]').forEach(button => button.addEventListener('click', () => openLotForm(button.dataset.editLot)));
  $$('[data-stock-action]').forEach(button => button.addEventListener('click', () => openStockAction(button.dataset.productId, button.dataset.stockAction)));
  $$('[data-edit-product]').forEach(button => button.addEventListener('click', () => openProductForm('', button.dataset.editProduct)));
  $$('[data-delete-product]').forEach(button => button.addEventListener('click', () => deleteProduct(button.dataset.deleteProduct)));
  $('#product-search')?.addEventListener('input', filterProducts);
  $('#product-filter')?.addEventListener('change', event => { productFilter = event.target.value; filterProducts(); });
  $('#run-smart-search')?.addEventListener('click', runSmartSearch);
  $('#smart-search')?.addEventListener('input', runSmartSearch);
  $('#smart-search')?.addEventListener('keydown', event => { if (event.key === 'Enter') runSmartSearch(); });
  bindMarketProductSelect();
  bindMarketComparisonActions();
  ['price-cost','price-extra','price-packaging','price-shipping','price-fixed-fee','price-fees','price-tax','price-advertising','price-margin','price-manual','price-rounding'].forEach(key => { $(`#${key}`)?.addEventListener('input', calculatePrice); $(`#${key}`)?.addEventListener('change', calculatePrice); });
  $('#price-product')?.addEventListener('change', event => { const product = state.products.find(item => item.id === event.target.value); if (product) { $('#price-cost').value = unitCost(product).toFixed(2); if (product.suggestedPrice) $('#price-manual').value = Number(product.suggestedPrice).toFixed(2); } calculatePrice(); });
  $('#save-price-product')?.addEventListener('click', applyPriceToProduct);
  $('#save-price-simulation')?.addEventListener('click', savePriceSimulation);
  $('#refresh-insights')?.addEventListener('click', () => { $('#analysis-output').innerHTML = buildInsights().map(item => `<div class="insight ${item.type}"><b>${item.title}</b><br>${item.text}</div>`).join(''); toast('Análise atualizada.'); });
  $('#assistant-chat-form')?.addEventListener('submit', async event => { event.preventDefault(); const input = $('#assistant-chat-input'); const message = input.value; input.value = ''; try { await sendAssistantMessage(message); } catch (error) { toast(error.message || 'Não foi possível salvar a mensagem.', true); } });
  $$('[data-assistant-prompt]').forEach(button => button.addEventListener('click', () => sendAssistantMessage(button.dataset.assistantPrompt).catch(error => toast(error.message, true))));
  $('#clear-assistant-history')?.addEventListener('click', clearAssistantHistory);
  $('#refresh-assistant')?.addEventListener('click', () => { renderPage(); toast('Análise local atualizada.'); });
  $('#assistant-purchase-form')?.addEventListener('submit', event => { event.preventDefault(); try { renderPurchaseEvaluation(new FormData(event.currentTarget)); } catch (error) { $('#assistant-purchase-result').innerHTML = `<div class="insight danger">${escapeHTML(error.message)}</div>`; } });
  $('#save-settings')?.addEventListener('click', saveFinancialSettings);
  $$('[data-settings-tab]').forEach(button => button.addEventListener('click', () => { settingsTab = button.dataset.settingsTab; renderPage(); }));
  $('#export-backup')?.addEventListener('click', exportBackup);
  $('#import-backup')?.addEventListener('change', importBackup);
  $('#clear-data')?.addEventListener('click', clearAllData);
  $('#export-products')?.addEventListener('click', () => exportCSV('products'));
  $('#download-product-template')?.addEventListener('click', downloadProductTemplate);
  $('#import-products-csv')?.addEventListener('change', importProductsCSV);
  $('#export-sales')?.addEventListener('click', () => exportCSV('sales'));
}
function handleAction(action) {
  if (action === 'new-lot') openLotForm();
  if (action === 'new-product') openProductForm();
  if (action === 'new-sale') openSaleForm();
  if (action === 'export-products') exportCSV('products');
  if (action === 'export-sales') exportCSV('sales');
}
function openModal(title, subtitle, formHTML, onSubmit) {
  $('#modal-root').innerHTML = `<div class="modal-backdrop"><section class="modal-panel" role="dialog" aria-modal="true"><div class="modal-head"><div><div class="eyebrow">LOTEX / CADASTRO</div><h2>${title}</h2><div class="modal-note">${subtitle || ''}</div></div><button class="modal-close" id="close-modal" aria-label="Fechar">${icon('close', { size: 18 })}</button></div><form id="modal-form">${formHTML}<div class="modal-footer"><button type="button" class="button button-ghost" id="cancel-modal">Cancelar</button><button class="button button-gold" type="submit">Salvar</button></div></form></section></div>`;
  $('#close-modal').onclick = closeModal; $('#cancel-modal').onclick = closeModal;
  $('.modal-backdrop').addEventListener('click', event => { if (event.target.classList.contains('modal-backdrop')) closeModal(); });
  $('#modal-form').addEventListener('submit', async event => { event.preventDefault(); const button = $('button[type="submit"]', event.currentTarget); button.disabled = true; button.setAttribute('aria-busy', 'true'); try { await onSubmit(new FormData(event.currentTarget)); closeModal(); } catch (error) { console.error(error); toast(error.message || 'Não foi possível salvar.', true); button.disabled = false; button.removeAttribute('aria-busy'); } });
}
function closeModal() { $('#modal-root').innerHTML = ''; }
/* Diálogo de confirmação no padrão visual do app (substitui window.confirm). Resolve true/false. */
function confirmDialog({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false }) {
  return new Promise(resolve => {
    const root = $('#confirm-root');
    const previousFocus = document.activeElement;
    root.innerHTML = `<div class="modal-backdrop confirm-backdrop"><section class="modal-panel confirm-panel" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message"><div class="confirm-icon ${danger ? 'danger' : ''}">${icon(danger ? 'alert' : 'info', { size: 22 })}</div><h2 id="confirm-title">${escapeHTML(title)}</h2><p id="confirm-message">${escapeHTML(message)}</p><div class="modal-footer"><button type="button" class="button button-ghost" id="confirm-cancel">${escapeHTML(cancelLabel)}</button><button type="button" class="button ${danger ? 'button-danger-solid' : 'button-gold'}" id="confirm-ok">${escapeHTML(confirmLabel)}</button></div></section></div>`;
    const finish = result => { document.removeEventListener('keydown', onKey, true); root.innerHTML = ''; previousFocus?.focus?.(); resolve(result); };
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
      if (event.key === 'Tab') { const buttons = [$('#confirm-cancel'), $('#confirm-ok')]; const index = buttons.indexOf(document.activeElement); event.preventDefault(); buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    $('#confirm-cancel').onclick = () => finish(false);
    $('#confirm-ok').onclick = () => finish(true);
    $('.confirm-backdrop').addEventListener('click', event => { if (event.target.classList.contains('confirm-backdrop')) finish(false); });
    $('#confirm-cancel').focus();
  });
}
function openLotForm(lotId = '') {
  const existing = state.lots.find(item => item.id === lotId);
  const lot = existing || { name: '', source: 'Leilão', date: new Date().toISOString().slice(0,10), purchase: 0, freight: 0, extra: 0, quantity: 0, allocation: state.settings.allocation, notes: '' };
  const dateValue = String(lot.date || new Date().toISOString()).slice(0,10);
  openModal(existing ? 'Editar lote' : 'Cadastrar lote', 'Informe aquisição, despesas e quantidade prevista. O LOTEX calcula o custo total e acompanha o rateio.', `
    <div class="field"><label>Nome do lote *</label><input class="input" name="name" required maxlength="90" value="${escapeHTML(lot.name)}" placeholder="Ex.: Lote de eletrônicos #001"></div>
    <div class="form-grid"><div class="field"><label>Origem</label><select class="select" name="source">${['Leilão','Logística reversa','Fornecedor','Estoque de loja','Outro'].map(value => `<option ${lot.source === value ? 'selected' : ''}>${value}</option>`).join('')}</select></div><div class="field"><label>Data de aquisição</label><input class="input" name="date" type="date" value="${dateValue}"></div><div class="field"><label>Valor pago (R$) *</label><input class="input" name="purchase" type="number" min="0" step=".01" required value="${num(lot.purchase).toFixed(2)}"></div><div class="field"><label>Frete (R$)</label><input class="input" name="freight" type="number" min="0" step=".01" value="${num(lot.freight).toFixed(2)}"></div><div class="field"><label>Despesas adicionais (R$)</label><input class="input" name="extra" type="number" min="0" step=".01" value="${num(lot.extra).toFixed(2)}"></div><div class="field"><label>Quantidade total prevista</label><input class="input" name="quantity" type="number" min="0" step="1" value="${num(lot.quantity)}"></div></div>
    <div class="field"><label>Método de rateio das despesas</label><select class="select" name="allocation"><option value="quantity" ${lot.allocation === 'quantity' ? 'selected' : ''}>Por quantidade</option><option value="value" ${lot.allocation === 'value' ? 'selected' : ''}>Proporcional ao valor de referência</option></select><div class="field-hint">Se o cadastro de produtos ainda estiver incompleto, o rateio por quantidade será provisório até todos os itens previstos serem cadastrados.</div></div>
    <div class="field"><label>Fornecedor / observações</label><textarea class="textarea" name="notes" rows="3">${escapeHTML(lot.notes || '')}</textarea></div>
    <div class="price-result" id="lot-live-total"><div class="kpi-label">CUSTO TOTAL REAL DO LOTE</div><div class="big-price">${money(lotTotal(lot))}</div><div class="kpi-note">Aquisição + frete + despesas adicionais.</div></div>`, async form => {
      const purchase = num(form.get('purchase')), freight = num(form.get('freight')), extra = num(form.get('extra'));
      const quantity = Math.max(0, Math.floor(num(form.get('quantity'))));
      const registered = state.products.filter(product => product.lotId === (existing?.id || '')).reduce((sum, product) => sum + num(product.quantity), 0);
      if (!String(form.get('name')).trim()) throw new Error('Informe o nome do lote.');
      if ([purchase, freight, extra, quantity].some(value => !Number.isFinite(value) || value < 0)) throw new Error('Confira os valores informados.');
      if (existing && quantity < registered) throw new Error(`A quantidade prevista não pode ser menor que as ${registered} unidade(s) já cadastradas nos produtos deste lote.`);
      const updated = { ...lot, id: existing?.id || id(), name: String(form.get('name')).trim(), source: form.get('source'), date: form.get('date') || new Date().toISOString(), purchase, freight, extra, quantity, allocation: form.get('allocation'), notes: String(form.get('notes') || ''), updatedAt: new Date().toISOString() };
      await writeItem('lots', updated);
      if (existing) state.lots = state.lots.map(item => item.id === existing.id ? updated : item);
      else state.lots.push(updated);
      render(); toast(existing ? 'Lote atualizado com sucesso.' : 'Lote cadastrado com sucesso.');
    });
  const updateTotal = () => { const p = num($('[name="purchase"]')?.value), f = num($('[name="freight"]')?.value), e = num($('[name="extra"]')?.value); const box = $('#lot-live-total'); if (box) box.querySelector('.big-price').textContent = money(p+f+e); };
  ['purchase','freight','extra'].forEach(name => $(`[name="${name}"]`)?.addEventListener('input', updateTotal));
  updateTotal();
}

async function readPhoto(file) {
  if (!file) return '';
  if (!file.type.startsWith('image/')) throw new Error('Selecione um arquivo de imagem.');
  if (file.size > 3 * 1024 * 1024) throw new Error('A foto deve ter no máximo 3 MB.');
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Falha ao ler a foto.')); reader.readAsDataURL(file); });
}
function openProductForm(lotId = '', productId = '') {
  const existing = state.products.find(product => product.id === productId);
  const product = existing || { name: '', brand: '', model: '', barcode: '', condition: 'Novo', quantity: 1, reservedQuantity: 0, soldQuantity: 0, lotId, referenceValue: 0, directUnitCost: 0, suggestedPrice: 0, photo: '', notes: '' };
  openModal(existing ? 'Editar produto' : 'Cadastrar produto', 'Cadastre os dados do item. Se vinculado a um lote, o custo unitário será calculado pelo rateio.', `
    <div class="field"><label>Nome do produto *</label><input class="input" name="name" required maxlength="100" value="${escapeHTML(product.name)}" placeholder="Ex.: Fone Bluetooth"></div>
    <div class="form-grid"><div class="field"><label>Marca</label><input class="input" name="brand" value="${escapeHTML(product.brand)}"></div><div class="field"><label>Modelo</label><input class="input" name="model" value="${escapeHTML(product.model)}"></div><div class="field"><label>Código de barras (EAN/GTIN)</label><input class="input" name="barcode" value="${escapeHTML(product.barcode)}"></div><div class="field"><label>Estado de conservação</label><select class="select" name="condition">${['Novo','Caixa aberta','Recondicionado','Usado - ótimo','Usado - bom','Avaria','Não testado'].map(value => `<option ${product.condition === value ? 'selected' : ''}>${value}</option>`).join('')}</select></div><div class="field"><label>Lote vinculado</label><select class="select" name="lotId"><option value="">Avulso / sem lote</option>${state.lots.map(lot => `<option value="${lot.id}" ${product.lotId === lot.id ? 'selected' : ''}>${escapeHTML(lot.name)}</option>`).join('')}</select></div><div class="field"><label>Quantidade total *</label><input class="input" name="quantity" type="number" min="1" step="1" required value="${product.quantity}"></div><div class="field"><label>Valor de referência por unidade (R$)</label><input class="input" name="referenceValue" type="number" min="0" step=".01" value="${product.referenceValue || 0}"><div class="field-hint">Usado para rateio proporcional ao valor quando escolhido.</div></div><div class="field"><label>Custo direto unitário (R$), se avulso</label><input class="input" name="directUnitCost" type="number" min="0" step=".01" value="${product.directUnitCost || 0}"></div><div class="field"><label>Preço de venda sugerido (R$)</label><input class="input" name="suggestedPrice" type="number" min="0" step=".01" value="${product.suggestedPrice || 0}"></div></div>
    <div class="price-result product-cost-preview" id="product-cost-preview"><div class="kpi-label">CUSTO UNITÁRIO ESTIMADO</div><div class="big-price">Calculando...</div><div class="kpi-note">O custo será atualizado conforme lote, quantidade e método de rateio.</div></div>
    <div class="field"><label>Fotografia do produto (opcional, até 3 MB)</label><input class="input" name="photo" type="file" accept="image/*"><div class="field-hint">A foto fica salva no armazenamento local deste navegador.</div></div><div class="field"><label>Observações</label><textarea class="textarea" name="notes" rows="2">${escapeHTML(product.notes || '')}</textarea></div>`, async form => {
      const quantity = Math.max(1, Math.floor(num(form.get('quantity'))));
      const lot = String(form.get('lotId') || '');
      if (existing && quantity < num(existing.soldQuantity) + num(existing.reservedQuantity)) throw new Error('A quantidade não pode ser menor que as unidades vendidas e reservadas.');
      const photoFile = form.get('photo'); const photo = photoFile && photoFile.size ? await readPhoto(photoFile) : product.photo;
      const updated = { ...product, id: product.id || id(), name: String(form.get('name')).trim(), brand: String(form.get('brand') || '').trim(), model: String(form.get('model') || '').trim(), barcode: String(form.get('barcode') || '').trim(), condition: form.get('condition'), lotId: lot, quantity, referenceValue: num(form.get('referenceValue')), directUnitCost: num(form.get('directUnitCost')), suggestedPrice: num(form.get('suggestedPrice')), photo, notes: String(form.get('notes') || '').trim(), updatedAt: new Date().toISOString() };
      await writeItem('products', updated);
      if (existing) state.products = state.products.map(item => item.id === existing.id ? updated : item); else state.products.push(updated);
      render(); toast(existing ? 'Produto atualizado.' : 'Produto cadastrado.');
    });
  const updateProductCostPreview = () => {
    const selectedLotId = String($('[name="lotId"]')?.value || '');
    const quantityNow = Math.max(1, Math.floor(num($('[name="quantity"]')?.value)));
    const referenceNow = num($('[name="referenceValue"]')?.value);
    const preview = $('#product-cost-preview');
    if (!preview) return;
    if (!selectedLotId) {
      preview.innerHTML = `<div class="kpi-label">CUSTO UNITÁRIO AVULSO</div><div class="big-price">${money(num($('[name="directUnitCost"]')?.value))}</div><div class="kpi-note">Produto sem lote vinculado: será usado o custo direto informado.</div>`;
      return;
    }
    const selectedLot = state.lots.find(item => item.id === selectedLotId);
    if (!selectedLot) { preview.textContent = 'Selecione um lote válido.'; return; }
    const siblings = state.products.filter(item => item.lotId === selectedLotId && item.id !== existing?.id);
    const draft = { id: existing?.id || '__lotex_preview__', quantity: quantityNow, referenceValue: referenceNow };
    const combined = [...siblings, draft];
    const allocation = allocateLotCost(lotTotal(selectedLot), combined, selectedLot.allocation || state.settings.allocation, selectedLot.quantity);
    const itemAllocation = allocation.find(item => item.productId === draft.id);
    const summary = summarizeLotAllocation(lotTotal(selectedLot), combined, selectedLot.quantity, selectedLot.allocation || state.settings.allocation);
    const note = summary.pendingQuantity > 0
      ? `Rateio provisório por quantidade: ${summary.pendingQuantity} unidade(s) prevista(s) ainda não cadastrada(s). ${money(summary.unallocatedCost)} permanece pendente.`
      : itemAllocation?.methodApplied === 'value' ? 'Rateio proporcional ao valor de referência, com cadastro completo.' : 'Rateio por quantidade considerando todos os itens cadastrados.';
    preview.innerHTML = `<div class="kpi-label">CUSTO UNITÁRIO ESTIMADO</div><div class="big-price">${money(itemAllocation?.unitCost || 0)}</div><div class="kpi-note">${escapeHTML(note)}</div>`;
  };
  ['lotId','quantity','referenceValue','directUnitCost'].forEach(name => {
    const field = $(`[name="${name}"]`);
    field?.addEventListener('input', updateProductCostPreview);
    field?.addEventListener('change', updateProductCostPreview);
  });
  updateProductCostPreview();
}
function openSaleForm() {
  const available = state.products.filter(product => availableQty(product) > 0);
  if (!available.length) { toast('Cadastre primeiro um produto com estoque disponível.', true); return; }
  openModal('Registrar venda', 'A venda pode ser parcial. O estoque será baixado somente pela quantidade informada.', `
    <div class="field"><label>Produto *</label><select class="select" name="productId" id="sale-product">${available.map(product => `<option value="${product.id}" data-price="${productPrice(product)}" data-cost="${unitCost(product)}" data-qty="${availableQty(product)}">${escapeHTML(product.name)} · ${availableQty(product)} disp.</option>`).join('')}</select></div>
    <div class="form-grid"><div class="field"><label>Quantidade *</label><input class="input" name="quantity" id="sale-quantity" type="number" min="1" step="1" value="1" required></div><div class="field"><label>Preço unitário recebido (R$) *</label><input class="input" name="unitPrice" id="sale-unit-price" type="number" min="0" step=".01" value="${productPrice(available[0])}" required></div><div class="field"><label>Taxa de venda (%)</label><input class="input" name="feePercent" type="number" min="0" max="99.9" step=".1" value="${state.settings.feePercent}"></div><div class="field"><label>Impostos (%)</label><input class="input" name="taxPercent" type="number" min="0" max="99.9" step=".1" value="${state.settings.taxPercent}"></div><div class="field"><label>Publicidade/comissão extra (%)</label><input class="input" name="advertisingPercent" type="number" min="0" max="99.9" step=".1" value="${num(state.settings.advertisingPercent)}"></div><div class="field"><label>Tarifa fixa por transação (R$)</label><input class="input" name="fixedFee" type="number" min="0" step=".01" value="${num(state.settings.fixedTransactionFee).toFixed(2)}"></div><div class="field"><label>Outras despesas totais (R$)</label><input class="input" name="extra" type="number" min="0" step=".01" value="0"></div><div class="field"><label>Canal de venda</label><select class="select" name="channel"><option>Venda direta</option><option>Shopee</option><option>Mercado Livre</option><option>Instagram / WhatsApp</option><option>Loja física</option><option>Outro</option></select></div></div>
    <div class="price-result" id="sale-preview"><div class="kpi-label">PRÉVIA DA VENDA</div><div class="big-price">${money(productPrice(available[0]))}</div><div class="kpi-note">Informe a quantidade e os custos para estimar o lucro.</div></div>`, async form => {
      const product = state.products.find(item => item.id === form.get('productId'));
      const quantity = Math.floor(num(form.get('quantity'))), unitPrice = num(form.get('unitPrice'));
      if (!product || quantity < 1 || quantity > availableQty(product)) throw new Error('Quantidade maior que o estoque disponível.');
      const extra = num(form.get('extra'));
      const total = unitPrice * quantity;
      const cost = unitCost(product) * quantity;
      const advertisingPercent = num(form.get('advertisingPercent'));
      const fixedFee = num(form.get('fixedFee'));
      const pricing = calculatePricing({ cost, fixedExpense: extra, fixedTransactionFee: fixedFee, feePercent: num(form.get('feePercent')), taxPercent: num(form.get('taxPercent')), advertisingPercent, marginPercent: 0, salePrice: total });
      const fees = pricing.fees;
      const taxes = pricing.taxes;
      const advertising = pricing.advertising;
      const profit = pricing.profit;
      const sale = { id: id(), productId: product.id, productName: product.name, lotId: product.lotId || '', quantity, unitPrice, total, fees, taxes, advertising, fixedFee, extra, cost, profit, netReceived: total - fees - taxes - advertising - fixedFee - extra, channel: form.get('channel'), date: new Date().toISOString() };
      product.soldQuantity = num(product.soldQuantity) + quantity;
      await writeItem('sales', sale); await writeItem('products', product);
      state.sales.push(sale); state.products = state.products.map(item => item.id === product.id ? product : item);
      render(); toast(`Venda registrada. Lucro calculado: ${money(profit)}.`);
    });
  const updateSalePreview = () => {
    const select = $('#sale-product'), chosen = available.find(item => item.id === select.value) || available[0];
    const quantity = Math.max(1, num($('#sale-quantity').value)), price = num($('#sale-unit-price').value), form = $('#modal-form');
    const max = availableQty(chosen); $('#sale-quantity').max = max;
    const fee = num($('[name="feePercent"]', form).value), tax = num($('[name="taxPercent"]', form).value), advertising = num($('[name="advertisingPercent"]', form).value), extra = num($('[name="extra"]', form).value), fixedFee = num($('[name="fixedFee"]', form).value);
    const total = price * quantity;
    let profit = total * (1-(fee+tax+advertising)/100) - extra - fixedFee - unitCost(chosen) * quantity;
    $('#sale-preview').innerHTML = `<div class="kpi-label">PRÉVIA DA VENDA · ${quantity} UN.</div><div class="big-price">${money(total)}</div><div class="kpi-note">Lucro estimado: <b class="${profit >= 0 ? 'green-text' : 'red-text'}">${money(profit)}</b> · Estoque após venda: ${Math.max(0,max-quantity)}</div>`;
  };
  ['sale-product','sale-quantity','sale-unit-price'].forEach(selector => $(`#${selector}`).addEventListener('input', updateSalePreview));
  $$('[name="feePercent"], [name="taxPercent"], [name="advertisingPercent"], [name="fixedFee"], [name="extra"]').forEach(input => input.addEventListener('input', updateSalePreview));
  updateSalePreview();
}
function openStockAction(productId, action) {
  const product = state.products.find(item => item.id === productId);
  if (!product) return;
  const isReserve = action === 'reserve';
  const maximum = isReserve ? availableQty(product) : num(product.reservedQuantity);
  if (maximum <= 0) { toast(isReserve ? 'Não há unidades disponíveis para reservar.' : 'Este produto não possui unidades reservadas.', true); return; }
  openModal(isReserve ? 'Reservar unidades' : 'Liberar reserva', isReserve ? 'As unidades reservadas deixam de aparecer como disponíveis, mas continuam no estoque.' : 'As unidades liberadas voltarão ao estoque disponível.', `
    <div class="field"><label>Produto</label><input class="input" value="${escapeHTML(product.name)}" disabled></div>
    <div class="field"><label>Quantidade (máximo: ${maximum})</label><input class="input" name="quantity" type="number" min="1" max="${maximum}" step="1" value="1" required></div>
    <div class="field"><label>Observação (opcional)</label><input class="input" name="note" maxlength="120" placeholder="Ex.: reservado para cliente"></div>
    <div class="price-result"><div class="kpi-label">ESTOQUE APÓS A OPERAÇÃO</div><div class="kpi-note">Disponível agora: ${availableQty(product)} · Reservado: ${num(product.reservedQuantity)}</div></div>`, async form => {
      const quantity = Math.floor(num(form.get('quantity')));
      if (quantity < 1 || quantity > maximum) throw new Error('Quantidade fora do limite disponível.');
      const next = { ...product, reservedQuantity: Math.max(0, num(product.reservedQuantity) + (isReserve ? quantity : -quantity)), stockHistory: [...(product.stockHistory || []), { id: id(), type: isReserve ? 'reserva' : 'liberação', quantity, note: String(form.get('note') || ''), date: new Date().toISOString() }] };
      await writeItem('products', next);
      state.products = state.products.map(item => item.id === productId ? next : item);
      render(); toast(isReserve ? 'Unidades reservadas.' : 'Reserva liberada.');
    });
}

function filterProducts() {
  const query = ($('#product-search')?.value || '').toLowerCase();
  const filter = $('#product-filter')?.value || productFilter;
  const results = state.products.filter(product => (filter === 'all' || (filter === 'available' && availableQty(product)>0) || (filter === 'sold' && num(product.soldQuantity)>=num(product.quantity)) || (filter === 'reserved' && num(product.reservedQuantity)>0)) && [product.name,product.brand,product.model,product.barcode].join(' ').toLowerCase().includes(query));
  $('#products-table').innerHTML = productTable(results);
  $$('[data-edit-product]').forEach(button => button.onclick = () => openProductForm('', button.dataset.editProduct));
  $$('[data-delete-product]').forEach(button => button.onclick = () => deleteProduct(button.dataset.deleteProduct));
  $$('[data-stock-action]').forEach(button => button.onclick = () => openStockAction(button.dataset.productId, button.dataset.stockAction));
}
function runSmartSearch() {
  marketSearchQuery = ($('#smart-search')?.value || '').trim();
  const results = marketProductMatches(marketSearchQuery);
  if (!results.some(product => product.id === selectedMarketProductId)) selectedMarketProductId = results[0]?.id || '';
  $('#search-count').textContent = `${results.length} produto(s)`;
  $('#smart-results').innerHTML = marketProductList(results);
  $('#market-search-links').innerHTML = marketSearchLinks(marketSearchQuery);
  const selected = state.products.find(product => product.id === selectedMarketProductId) || null;
  $('#market-comparison-view').innerHTML = marketComparisonPanel(selected);
  bindMarketProductSelect();
  bindMarketComparisonActions();
}
function bindMarketProductSelect() {
  $$('[data-market-select]').forEach(button => button.onclick = () => { selectedMarketProductId = button.dataset.marketSelect; renderPage(); });
}
function bindMarketComparisonActions() {
  $('#add-market-observation')?.addEventListener('click', () => openMarketObservationForm(selectedMarketProductId));
  $$('[data-delete-market]').forEach(button => button.addEventListener('click', () => deleteMarketObservation(button.dataset.deleteMarket)));
}
async function deleteLot(lotId) {
  const linked = state.products.filter(product => product.lotId === lotId);
  if (!await confirmDialog({ title: 'Excluir este lote?', message: linked.length ? `Este lote possui ${linked.length} produto(s). Eles serão mantidos como avulsos, com o custo unitário atual preservado. O lote será removido.` : 'O lote será removido. Esta ação não pode ser desfeita.', confirmLabel: 'Excluir lote', danger: true })) return;
  for (const product of linked) { const preservedUnitCost = unitCost(product); product.lotId = ''; product.directUnitCost = preservedUnitCost; await writeItem('products', product); }
  await deleteItem('lots', lotId); state.lots = state.lots.filter(lot => lot.id !== lotId); state.products = state.products.map(product => linked.find(item => item.id === product.id) || product); render(); toast('Lote removido. Produtos vinculados foram preservados como avulsos.');
}
async function deleteProduct(productId) {
  const hasSales = state.sales.some(sale => sale.productId === productId);
  if (hasSales) { toast('Este produto possui vendas no histórico. Não pode ser excluído para preservar a rastreabilidade.', true); return; }
  if (!await confirmDialog({ title: 'Excluir este produto?', message: 'O produto e as referências de preço ligadas a ele serão removidos. Esta ação não pode ser desfeita.', confirmLabel: 'Excluir produto', danger: true })) return;
  await deleteItem('products', productId); state.products = state.products.filter(product => product.id !== productId);
  const linkedReferences = state.marketPrices.filter(item => item.productId === productId);
  for (const reference of linkedReferences) await deleteItem('marketPrices', reference.id);
  state.marketPrices = state.marketPrices.filter(item => item.productId !== productId);
  render(); toast('Produto e referências de mercado excluídos.');
}
async function applyPriceToProduct() {
  if (!lastPriceResult?.productId) return;
  const product = state.products.find(item => item.id === lastPriceResult.productId);
  if (!product) return;
  product.suggestedPrice = lastPriceResult.recommendedPrice;
  product.pricingSnapshot = { date: new Date().toISOString(), recommendedPrice: lastPriceResult.recommendedPrice, breakEvenPrice: lastPriceResult.breakEvenPrice, targetMargin: lastPriceResult.marginPercent, feePercent: lastPriceResult.feePercent, taxPercent: lastPriceResult.taxPercent, advertisingPercent: lastPriceResult.advertisingPercent, estimatedProfit: lastPriceResult.profit, estimatedROI: lastPriceResult.roi };
  await writeItem('products', product); state.products = state.products.map(item => item.id === product.id ? product : item); toast('Preço recomendado aplicado ao produto.');
}
async function saveFinancialSettings() {
  const fee = num($('#setting-fee').value), tax = num($('#setting-tax').value), margin = num($('#setting-margin').value);
  const advertising = num($('#setting-advertising')?.value), fixedFee = num($('#setting-fixed-fee')?.value), rounding = $('#setting-rounding')?.value || 'none';
  if ([fee,tax,margin,advertising,fixedFee].some(value => value < 0) || fee + tax + advertising >= 100 || fee + tax + advertising + margin >= 100 || margin > 80) { toast('Confira taxas, publicidade e margem. A soma percentual precisa ficar abaixo de 100%.', true); return; }
  state.settings.feePercent = fee; state.settings.taxPercent = tax; state.settings.advertisingPercent = advertising; state.settings.fixedTransactionFee = fixedFee; state.settings.targetMargin = margin; state.settings.priceRounding = rounding; state.settings.allocation = $('#setting-allocation').value;
  await saveSettings(); toast('Preferências financeiras salvas.');
}
function exportBackup() {
  const backup = { app: 'LOTEX', version: APP_VERSION, exportedAt: new Date().toISOString(), data: state }; 
  downloadFile('lotex-backup.json', JSON.stringify(backup, null, 2), 'application/json'); toast('Backup exportado.');
}
async function importBackup(event) {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const backup = JSON.parse(await file.text()); const data = backup.data || backup;
    if (!Array.isArray(data.lots) || !Array.isArray(data.products) || !Array.isArray(data.sales)) throw new Error('Formato do backup inválido.');
    if (!await confirmDialog({ title: 'Restaurar este backup?', message: 'Os lotes, produtos, vendas, referências e conversa atuais deste navegador serão substituídos pelo conteúdo do arquivo. Exporte um backup antes se quiser guardar os dados atuais.', confirmLabel: 'Restaurar backup', danger: true })) return;
    const marketPrices = Array.isArray(data.marketPrices) ? data.marketPrices : [];
    const assistantMessages = Array.isArray(data.assistantMessages) ? data.assistantMessages : [];
    await replaceStores({ lots: data.lots, products: data.products, sales: data.sales, marketPrices, assistantMessages });
    state = { ...state, lots: data.lots, products: data.products, sales: data.sales, marketPrices, assistantMessages, settings: { ...defaultSettings, ...(data.settings || {}) } };
    await saveSettings(); render(); toast('Backup restaurado com sucesso.');
  } catch (error) { toast(error.message || 'Não foi possível restaurar o backup.', true); }
  finally { event.target.value = ''; }
}
async function clearAllData() {
  if (!await confirmDialog({ title: 'Apagar todos os dados?', message: 'Lotes, produtos, vendas, referências de preço e conversa serão apagados permanentemente deste navegador. Não há como desfazer. Exporte um backup antes de continuar.', confirmLabel: 'Apagar tudo', danger: true })) return;
  for (const store of ['lots','products','sales','marketPrices','assistantMessages']) await clearStore(store);
  state = { lots: [], products: [], sales: [], marketPrices: [], assistantMessages: [], settings: { ...defaultSettings } }; await saveSettings(); render(); toast('Dados locais apagados.');
}
function downloadProductTemplate() {
  const rows = [
    ['nome','marca','modelo','codigo_barras','condicao','lote','quantidade','valor_referencia_unitario','preco_sugerido','custo_direto_avulso','observacoes'],
    ['Fone Bluetooth','Exemplo','Modelo 01','7890000000000','Novo','Nome exato do lote',1,100,150,0,'Exclua esta linha de exemplo antes de importar']
  ];
  const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g,'""')}"`).join(';')).join('\r\n');
  downloadFile('modelo-importacao-produtos-lotex.csv','\ufeff'+csv,'text/csv;charset=utf-8');
  toast('Modelo CSV baixado. Preencha e importe o arquivo.');
}
function parseCSVLine(line, delimiter) {
  const values=[]; let value='', quoted=false;
  for(let i=0;i<line.length;i++){
    const char=line[i];
    if(char==='"' && line[i+1]==='"' && quoted){value+='"';i++;}
    else if(char==='"') quoted=!quoted;
    else if(char===delimiter && !quoted){values.push(value);value='';}
    else value+=char;
  }
  values.push(value); return values;
}
async function importProductsCSV(event) {
  const file=event.target.files?.[0]; if(!file)return;
  try {
    const text=(await file.text()).replace(/^\uFEFF/,'');
    const lines=text.split(/\r?\n/).filter(line=>line.trim());
    if(lines.length<2) throw new Error('O CSV não possui linhas de produtos.');
    const delimiter=(lines[0].match(/;/g)||[]).length >= (lines[0].match(/,/g)||[]).length ? ';' : ',';
    const headers=parseCSVLine(lines[0],delimiter).map(h=>h.trim().toLowerCase());
    const index=name=>headers.indexOf(name);
    if(index('nome')<0 || index('quantidade')<0) throw new Error('O arquivo precisa ter as colunas nome e quantidade. Baixe o modelo CSV do LOTEX.');
    const imported=[];
    for(let lineNo=1;lineNo<lines.length;lineNo++){
      const row=parseCSVLine(lines[lineNo],delimiter); const val=name=>row[index(name)]?.trim()||'';
      const name=val('nome'); if(!name) continue;
      const lotName=val('lote'); const lot=state.lots.find(item=>item.name.toLowerCase()===lotName.toLowerCase());
      if(lotName && !lot) throw new Error(`Linha ${lineNo+1}: o lote "${lotName}" não existe. Use o nome exato ou deixe em branco.`);
      const quantity=Math.floor(Number(val('quantidade')));
      if(!Number.isFinite(quantity)||quantity<1) throw new Error(`Linha ${lineNo+1}: quantidade inválida.`);
      const condition=val('condicao')||'Não testado';
      const allowed=['Novo','Caixa aberta','Recondicionado','Usado - ótimo','Usado - bom','Avaria','Não testado'];
      if(!allowed.includes(condition)) throw new Error(`Linha ${lineNo+1}: condição "${condition}" inválida.`);
      const moneyValue=name=>{const raw=String(val(name)||'0').trim().replace(/\s/g,'');const normalized=raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw;return Number(normalized);};
      const product={id:id(),name,brand:val('marca'),model:val('modelo'),barcode:val('codigo_barras'),condition,quantity,reservedQuantity:0,soldQuantity:0,lotId:lot?.id||'',referenceValue:moneyValue('valor_referencia_unitario'),suggestedPrice:moneyValue('preco_sugerido'),directUnitCost:moneyValue('custo_direto_avulso'),photo:'',notes:val('observacoes'),createdAt:new Date().toISOString()};
      if([product.referenceValue,product.suggestedPrice,product.directUnitCost].some(v=>!Number.isFinite(v)||v<0)) throw new Error(`Linha ${lineNo+1}: valores financeiros inválidos.`);
      imported.push(product);
    }
    if(!imported.length) throw new Error('Nenhum produto válido foi encontrado.');
    if(!await confirmDialog({ title: 'Importar produtos?', message: `${imported.length} produto(s) do arquivo CSV serão adicionados ao LOTEX. Os produtos atuais não serão alterados.`, confirmLabel: 'Importar' })) return;
    for(const product of imported) await writeItem('products',product);
    state.products.push(...imported); render(); toast(`${imported.length} produto(s) importado(s).`);
  } catch(error) { toast(error.message||'Falha ao importar CSV.',true); }
  finally { event.target.value=''; }
}

function exportCSV(kind) {
  let rows;
  if (kind === 'products') rows = [['Nome','Marca','Modelo','Código','Lote','Quantidade','Vendidos','Custo unitário','Preço sugerido','Status'], ...state.products.map(product => [product.name,product.brand,product.model,product.barcode,state.lots.find(lot=>lot.id===product.lotId)?.name||'',product.quantity,product.soldQuantity,unitCost(product),product.suggestedPrice,availableQty(product)>0?'Disponível':'Sem estoque'])];
  else rows = [['Data','Produto','Canal','Quantidade','Total','Taxas','Impostos','Publicidade','Tarifa fixa','Outras despesas','Custo','Lucro líquido'], ...state.sales.map(sale => [dateBR(sale.date),sale.productName,sale.channel,sale.quantity,sale.total,sale.fees,sale.taxes,sale.advertising,sale.fixedFee,sale.extra,sale.cost,sale.profit])];
  const csv = rows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g,'""')}"`).join(';')).join('\r\n');
  downloadFile(`lotex-${kind}.csv`, '\ufeff'+csv, 'text/csv;charset=utf-8'); toast('CSV exportado.');
}
function downloadFile(name, content, type) { const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function openQuickActions() {
  $('#modal-root').innerHTML = `<div class="search-overlay"><div class="search-box"><div class="modal-head"><div><div class="eyebrow">AÇÃO RÁPIDA</div><h2 class="quick-title">O que deseja fazer?</h2></div><button class="modal-close" id="close-quick" aria-label="Fechar">${icon('close', { size: 18 })}</button></div><div class="quick-actions-grid"><button class="button button-gold" data-quick="new-lot">${icon('plus', { size: 16 })}Novo lote</button><button class="button button-ghost" data-quick="new-product">${icon('plus', { size: 16 })}Novo produto</button><button class="button button-ghost" data-quick="new-sale">Registrar venda</button><button class="button button-ghost" data-quick="pricing">Simular preço</button></div></div></div>`;
  $('#close-quick').onclick = closeModal;
  $$('[data-quick]').forEach(button => button.onclick = () => { const action = button.dataset.quick; closeModal(); if (action === 'new-lot') openLotForm(); if (action === 'new-product') openProductForm(); if (action === 'new-sale') openSaleForm(); if (action === 'pricing') navigate('pricing'); });
}
function openMobileMenu() {
  const menu = ['search','assistant','sales','statistics','settings'];
  $('#modal-root').innerHTML = `<div class="search-overlay"><div class="search-box"><div class="modal-head"><div class="eyebrow">NAVEGAÇÃO LOTEX</div><button class="modal-close" id="close-menu" aria-label="Fechar">${icon('close', { size: 18 })}</button></div>${menu.map(page => `<button class="search-result" data-menu-page="${page}"><b>${pageTitle(page)}</b>${icon('chevronRight', { size: 16 })}</button>`).join('')}</div></div>`;
  $('#close-menu').onclick = closeModal;
  $$('[data-menu-page]').forEach(button => button.onclick = () => { const page = button.dataset.menuPage; closeModal(); navigate(page); });
}
function openGlobalSearch() {
  $('#modal-root').innerHTML = `<div class="search-overlay"><div class="search-box"><input class="input" id="global-query" placeholder="Buscar em produtos e lotes..." autofocus><div class="search-results" id="global-results"><div class="empty">Digite para pesquisar.</div></div><div class="modal-note" style="margin-top:10px">Pressione Esc para fechar · Pesquisa apenas nos seus registros</div></div></div>`;
  const overlay = $('.search-overlay'); overlay.addEventListener('click', event => { if (event.target === overlay) closeModal(); });
  $('#global-query').focus();
  $('#global-query').addEventListener('input', event => {
    const query = event.target.value.toLowerCase().trim();
    const results = [ ...state.products.filter(product => [product.name,product.brand,product.model,product.barcode].join(' ').toLowerCase().includes(query)).slice(0,7).map(product => ({ type: 'Produto', name: product.name, page: 'products' })), ...state.lots.filter(lot => lot.name.toLowerCase().includes(query)).slice(0,5).map(lot => ({ type: 'Lote', name: lot.name, page: 'lots' })) ];
    $('#global-results').innerHTML = query ? (results.length ? results.map(item => `<div class="search-result" data-go-search="${item.page}"><span><b>${escapeHTML(item.name)}</b><small class="search-result-type">${item.type}</small></span>${icon('chevronRight', { size: 16 })}</div>`).join('') : '<div class="empty">Nenhum resultado encontrado.</div>') : '<div class="empty">Digite para pesquisar.</div>';
    $$('[data-go-search]').forEach(button => button.onclick = () => { const page = button.dataset.goSearch; closeModal(); navigate(page); });
  });
}
function toast(message, error = false) { const root = $('#toast-root'); const item = document.createElement('div'); item.className = `toast${error ? ' error' : ''}`; item.setAttribute('role', error ? 'alert' : 'status'); item.innerHTML = `${icon(error ? 'alert' : 'check', { size: 16 })}<span></span>`; item.lastChild.textContent = message; root.appendChild(item); setTimeout(() => item.remove(), error ? 6000 : 3500); }
function updateConnection() { const status = $('#sync-status'); if (status) { const online = navigator.onLine; $('span', status).textContent = online ? 'Salvo localmente' : 'Offline · dados locais'; status.classList.toggle('offline', !online); } }
window.addEventListener('online', updateConnection); window.addEventListener('offline', updateConnection);
window.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); openGlobalSearch(); } if (event.key === 'Escape') closeModal(); });

async function init() {
  try { await initDatabase(); await loadState(); render(); }
  catch (error) { console.error(error); $('#app').innerHTML = `<div class="boot">LOTEX <span>Não foi possível iniciar o banco local: ${escapeHTML(error.message)}. Abra em um navegador atualizado e em endereço HTTP/HTTPS.</span></div>`; return; }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Service Worker indisponível:', error));
}
init();
