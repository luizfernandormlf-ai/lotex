import { normalizeSearchText, summarizeMarketPrices, comparePriceToMarket, buildCommercialOpportunities } from './market.js';

const n = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = value => `${Number(value || 0).toFixed(1).replace('.', ',')}%`;
const daysBetween = (date, now) => {
  const timestamp = Date.parse(date || '');
  return Number.isFinite(timestamp) ? Math.max(0, Math.floor((now.getTime() - timestamp) / 86400000)) : null;
};

function netSale(sale) {
  if (Number.isFinite(Number(sale.netReceived))) return n(sale.netReceived);
  return n(sale.total) - n(sale.fees) - n(sale.taxes) - n(sale.advertising) - n(sale.extra) - n(sale.fixedFee);
}

function estimateProduct(product, settings = {}) {
  const cost = n(product.unitCost ?? product.cost);
  const price = n(product.suggestedPrice ?? product.price);
  const available = Number.isFinite(Number(product.availableQuantity))
    ? Math.max(0, n(product.availableQuantity))
    : Math.max(0, n(product.quantity) - n(product.soldQuantity) - n(product.reservedQuantity));
  const variableRate = (n(product.feePercent ?? settings.feePercent) + n(product.taxPercent ?? settings.taxPercent) + n(product.advertisingPercent ?? settings.advertisingPercent)) / 100;
  const fixedFee = n(settings.fixedTransactionFee);
  if (cost <= 0 || price <= 0 || variableRate < 0 || variableRate >= 1) {
    return { cost, price, available, profit: null, margin: null, roi: null, estimatedStockProfit: null };
  }
  // Para triagem, a tarifa fixa configurada é considerada por unidade. A venda real
  // continua usando o cálculo completo do módulo financeiro e suas transações.
  const profit = price * (1 - variableRate) - cost - fixedFee;
  return {
    cost, price, available, profit,
    margin: profit / price * 100,
    roi: cost > 0 ? profit / cost * 100 : null,
    estimatedStockProfit: profit * available
  };
}

export function buildAssistantBrief(context = {}) {
  const now = context.now ? new Date(context.now) : new Date();
  const lots = Array.isArray(context.lots) ? context.lots : [];
  const products = Array.isArray(context.products) ? context.products : [];
  const sales = Array.isArray(context.sales) ? context.sales : [];
  const marketPrices = Array.isArray(context.marketPrices) ? context.marketPrices : [];
  const settings = context.settings || {};
  const lotCost = typeof context.lotCost === 'function' ? context.lotCost : lot => n(lot.purchase) + n(lot.freight) + n(lot.extra);
  const productRows = products.map(product => ({
    product,
    ...estimateProduct(product, settings),
    ageDays: daysBetween(product.createdAt || product.dateAdded || product.date, now)
  }));
  const availableRows = productRows.filter(row => row.available > 0);
  const totalInvestment = lots.reduce((sum, lot) => sum + lotCost(lot), 0);
  const totalRevenue = sales.reduce((sum, sale) => sum + n(sale.total), 0);
  const totalNetReceived = sales.reduce((sum, sale) => sum + netSale(sale), 0);
  const realizedProfit = sales.reduce((sum, sale) => sum + n(sale.profit), 0);
  const availableUnits = availableRows.reduce((sum, row) => sum + row.available, 0);
  const soldUnits = products.reduce((sum, product) => sum + n(product.soldQuantity), 0);
  const reservedUnits = products.reduce((sum, product) => sum + n(product.reservedQuantity), 0);
  const stockPotential = availableRows.reduce((sum, row) => sum + row.price * row.available, 0);
  const marketStats = marketPrices.length ? summarizeMarketPrices(marketPrices) : { count: 0 };

  const lotAnalysis = lots.map(lot => {
    const linkedProducts = products.filter(product => product.lotId === lot.id);
    const registeredUnits = linkedProducts.reduce((sum, product) => sum + n(product.quantity), 0);
    const expectedUnits = n(lot.quantity);
    const pendingUnits = Math.max(0, expectedUnits - registeredUnits);
    const invested = lotCost(lot);
    const linkedSales = sales.filter(sale => sale.lotId === lot.id);
    const recovered = linkedSales.reduce((sum, sale) => sum + netSale(sale), 0);
    const recoveryPercent = invested > 0 ? recovered / invested * 100 : 0;
    const availableValue = linkedProducts.reduce((sum, product) => {
      const row = estimateProduct(product, settings);
      return sum + row.price * row.available;
    }, 0);
    return { lot, linkedProducts, registeredUnits, expectedUnits, pendingUnits, invested, recovered, recoveryPercent, availableValue, salesCount: linkedSales.length };
  });

  const ranking = productRows
    .filter(row => row.profit !== null && row.available > 0)
    .sort((a, b) => b.profit - a.profit)
    .slice(0, 5);

  const insights = [];
  const push = (type, priority, title, description, action = '') => insights.push({ type, priority, title, description, action });

  const incompleteLots = lotAnalysis.filter(row => row.pendingUnits > 0);
  if (incompleteLots.length) {
    const pending = incompleteLots.reduce((sum, row) => sum + row.pendingUnits, 0);
    push('warning', 1, `${incompleteLots.length} lote(s) com cadastro incompleto`, `${pending} unidade(s) previstas ainda não foram cadastradas. O rateio pode permanecer provisório e parte do custo continuará pendente.`, 'Conferir lotes');
  }

  const missingCost = productRows.filter(row => row.available > 0 && row.cost <= 0);
  if (missingCost.length) push('warning', 2, `${missingCost.length} produto(s) sem custo conhecido`, 'Não é seguro estimar lucro ou margem enquanto o custo rateado ou direto estiver zerado.', 'Revisar produtos');

  const missingPrice = productRows.filter(row => row.available > 0 && row.price <= 0);
  if (missingPrice.length) push('warning', 3, `${missingPrice.length} produto(s) sem preço sugerido`, 'Calcule um preço mínimo e uma meta de margem no Precificador.', 'Abrir precificador');

  const negative = productRows.filter(row => row.available > 0 && row.profit !== null && row.profit < 0);
  if (negative.length) push('danger', 0, `${negative.length} produto(s) com lucro unitário estimado negativo`, `Exemplo: ${negative.slice(0, 3).map(row => `${row.product.name} (${brl(row.profit)})`).join('; ')}. Revise custo rateado, taxas e preço antes de vender.`, 'Revisar preços');

  const lowMargin = productRows.filter(row => row.available > 0 && row.margin !== null && row.margin >= 0 && row.margin < 10);
  if (lowMargin.length) push('warning', 4, `${lowMargin.length} produto(s) com margem estimada abaixo de 10%`, 'A margem projetada é pequena e pode ser consumida por despesas não cadastradas, descontos ou devoluções.', 'Revisar preços');

  const alertDays = Math.max(1, n(settings.alertDays) || 45);
  const stale = productRows.filter(row => row.available > 0 && row.ageDays !== null && row.ageDays >= alertDays);
  if (stale.length) push('warning', 5, `${stale.length} produto(s) com estoque há ${alertDays} dias ou mais`, `${stale.slice(0, 4).map(row => `${row.product.name} (${row.ageDays} dias)`).join('; ')}. Avalie divulgação, preço e liquidez.`, 'Ver estoque');

  const marketSignals = buildCommercialOpportunities(products, marketPrices, { alertDays, now });
  for (const item of marketSignals) push(item.type === 'opportunity' ? 'opportunity' : 'warning', 6 + (item.priority || 0), item.title, item.text, 'Ver busca inteligente');

  const noLotProducts = products.filter(product => !product.lotId && n(product.directUnitCost) <= 0 && n(product.cost) <= 0 && n(product.unitCost) <= 0);
  if (noLotProducts.length) push('warning', 7, `${noLotProducts.length} produto(s) avulso(s) sem custo direto`, 'Produtos sem vínculo com lote precisam ter o custo direto informado para permitir análises confiáveis.', 'Revisar produtos');

  if (!insights.length) push('success', 9, 'Nenhum alerta prioritário encontrado', 'Os dados atuais não geraram alertas pelas regras locais. Continue registrando custos, vendas e referências de mercado para melhorar as análises.');

  insights.sort((a, b) => a.priority - b.priority);

  return {
    generatedAt: now.toISOString(),
    kpis: {
      lots: lots.length,
      products: products.length,
      availableUnits,
      soldUnits,
      reservedUnits,
      totalInvestment,
      totalRevenue,
      totalNetReceived,
      realizedProfit,
      stockPotential,
      marketReferences: marketStats.count || 0,
      pendingLotUnits: incompleteLots.reduce((sum, row) => sum + row.pendingUnits, 0)
    },
    insights,
    lotAnalysis: lotAnalysis.sort((a, b) => a.recoveryPercent - b.recoveryPercent),
    productRanking: ranking,
    staleProducts: stale,
    negativeProducts: negative,
    lowMarginProducts: lowMargin
  };
}

export function evaluateLotPurchase(input = {}) {
  const acquisition = n(input.acquisition);
  const freight = n(input.freight);
  const extra = n(input.extra);
  const quantity = Math.floor(n(input.quantity));
  const averageSalePrice = n(input.averageSalePrice);
  const lossPercent = n(input.lossPercent);
  const feePercent = n(input.feePercent);
  const taxPercent = n(input.taxPercent);
  const advertisingPercent = n(input.advertisingPercent);
  const fixedFeePerUnit = n(input.fixedFeePerUnit);
  const variableRate = (feePercent + taxPercent + advertisingPercent) / 100;

  const values = [acquisition, freight, extra, quantity, averageSalePrice, lossPercent, feePercent, taxPercent, advertisingPercent, fixedFeePerUnit];
  if (values.some(value => !Number.isFinite(value) || value < 0)) throw new Error('Todos os valores precisam ser números não negativos.');
  if (acquisition + freight + extra <= 0) throw new Error('Informe o investimento previsto para o lote.');
  if (quantity < 1 || averageSalePrice <= 0) throw new Error('Informe a quantidade e o preço médio esperado por unidade.');
  if (lossPercent >= 100) throw new Error('A perda estimada precisa ser menor que 100%.');
  if (variableRate >= 1) throw new Error('Taxas, impostos e publicidade precisam somar um valor menor que 100%.');

  const investment = acquisition + freight + extra;
  const saleableUnits = quantity * (1 - lossPercent / 100);
  const grossRevenue = saleableUnits * averageSalePrice;
  const variableCosts = grossRevenue * variableRate;
  const fixedCosts = saleableUnits * fixedFeePerUnit;
  const netAfterSellingCosts = grossRevenue - variableCosts - fixedCosts;
  const expectedProfit = netAfterSellingCosts - investment;
  const roi = investment > 0 ? expectedProfit / investment * 100 : 0;
  const breakEvenAveragePrice = saleableUnits > 0 ? (investment / saleableUnits + fixedFeePerUnit) / (1 - variableRate) : null;
  const profitPerSaleableUnit = saleableUnits > 0 ? expectedProfit / saleableUnits : null;

  return {
    investment, quantity, saleableUnits, grossRevenue, variableCosts, fixedCosts,
    netAfterSellingCosts, expectedProfit, roi, breakEvenAveragePrice,
    profitPerSaleableUnit, viable: expectedProfit > 0,
    assumptions: [
      `Considera ${saleableUnits.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} unidade(s) vendável(is) após perda estimada de ${pct(lossPercent)}.`,
      'Assume que todas as unidades vendáveis serão comercializadas pelo preço médio informado.',
      'A tarifa fixa foi aplicada por unidade vendável, conforme o campo preenchido.',
      'Não inclui despesas que não foram informadas, tempo de estoque, devoluções ou variação de demanda.'
    ]
  };
}

export function replyToAssistant(message, context = {}) {
  const query = normalizeSearchText(message);
  const brief = buildAssistantBrief(context);
  const fmt = value => brl(value);
  if (!query) return 'Digite uma pergunta ou escolha uma das sugestões para eu analisar seus dados.';

  if (/^(oi|ola|bom dia|boa tarde|boa noite|ajuda|menu)$/.test(query)) {
    return 'Olá! Sou o Analista local do LOTEX. Posso resumir sua operação, apontar produtos com margem baixa, identificar estoque antigo, analisar lotes, comparar suas referências de mercado e simular uma compra. Minhas respostas usam os dados registrados neste navegador; não sou uma IA generativa conectada à internet.';
  }
  if (query.includes('estoque parado') || query.includes('parado') || query.includes('sem giro')) {
    if (!brief.staleProducts.length) return `Não encontrei produtos que ultrapassem o limite atual de ${n(context.settings?.alertDays) || 45} dias com unidades disponíveis. Isso não comprova que todo o estoque esteja girando; depende das datas cadastradas.`;
    return `Encontrei ${brief.staleProducts.length} produto(s) com estoque acima do limite configurado:\n${brief.staleProducts.slice(0, 8).map(row => `• ${row.product.name}: ${row.ageDays} dias, ${row.available} unidade(s) disponíveis, preço sugerido ${fmt(row.price)}.`).join('\n')}\nSugestão: confira condição, preço, anúncio e procura antes de oferecer desconto.`;
  }
  if (query.includes('margem') || query.includes('lucro') || query.includes('rentavel') || query.includes('rentabilidade') || query.includes('melhor produto')) {
    if (brief.productRanking.length) {
      const lines = brief.productRanking.map((row, index) => `${index + 1}. ${row.product.name}: lucro unitário estimado ${fmt(row.profit)}, margem ${pct(row.margin)} e ROI estimado ${pct(row.roi)}.`);
      const negative = brief.negativeProducts.length ? `\nAtenção: ${brief.negativeProducts.length} produto(s) têm lucro estimado negativo.` : '';
      return `Ranking estimado dos produtos disponíveis (não é lucro realizado):\n${lines.join('\n')}${negative}\nAs estimativas usam custo, preço sugerido e percentuais configurados. Confira custos adicionais antes de decidir.`;
    }
    return 'Ainda não há produtos com custo e preço válidos suficientes para estimar rentabilidade. Cadastre os produtos e confira o rateio dos lotes.';
  }
  if (query.includes('mercado') || query.includes('concorr') || query.includes('referencia') || query.includes('preco observado')) {
    return `Há ${brief.kpis.marketReferences} referência(s) de mercado registradas manualmente. O LOTEX compara somente observações que você cadastrou; ele não está coletando preços automaticamente. Acesse Busca Inteligente, pesquise o mesmo modelo e condição, confira frete e registre o valor observado.`;
  }
  if (query.includes('vale a pena') || query.includes('simular compra') || query.includes('comprar um lote')) {
    return 'Para avaliar uma compra nova, use o simulador “Vale a pena comprar?” nesta tela. Informe investimento total, quantidade, preço médio de revenda, perda estimada e taxas. A simulação mostrará ponto de equilíbrio, lucro e ROI projetados com as hipóteses informadas.';
  }
  if (query.includes('lote') || query.includes('capital recuperado') || query.includes('compra')) {
    if (!brief.lotAnalysis.length) return 'Você ainda não cadastrou lotes. Registre o valor pago, frete, despesas e quantidade prevista para começar a analisar investimento e recuperação de capital.';
    const rows = brief.lotAnalysis.map(row => `${row.lot.name}: investimento ${fmt(row.invested)}, recebido líquido registrado ${fmt(row.recovered)}, recuperação ${pct(row.recoveryPercent)}, unidades pendentes de cadastro ${row.pendingUnits}.`);
    return `Análise dos lotes cadastrados:\n${rows.join('\n')}\nA recuperação considera as vendas vinculadas ao lote e os valores líquidos registrados. Lotes sem vendas vinculadas aparecem com recuperação de 0%.`;
  }
  if (query.includes('resumo') || query.includes('operacao') || query.includes('meu negocio') || query.includes('como estou') || query.includes('analise') || query.includes('investimento') || query.includes('saldo')) {
    return `Resumo da operação:\n• ${brief.kpis.lots} lote(s) cadastrados e investimento de ${fmt(brief.kpis.totalInvestment)}.\n• ${brief.kpis.products} produto(s), ${brief.kpis.availableUnits} unidade(s) disponíveis, ${brief.kpis.soldUnits} vendidas e ${brief.kpis.reservedUnits} reservadas.\n• Faturamento registrado: ${fmt(brief.kpis.totalRevenue)}; lucro líquido registrado nas vendas: ${fmt(brief.kpis.realizedProfit)}.\n• Valor potencial do estoque ao preço sugerido: ${fmt(brief.kpis.stockPotential)}.\n• ${brief.insights.length} alerta(s)/observação(ões) identificados.\nImportante: valor potencial do estoque não é lucro e o resultado depende de vender as unidades e pagar as despesas correspondentes.`;
  }
  if (query.includes('vale a pena') || query.includes('simular compra') || query.includes('comprar um lote')) {
    return 'Para avaliar uma compra nova, use o simulador “Vale a pena comprar?” nesta tela. Informe investimento total, quantidade, preço médio de revenda, perda estimada e taxas. A simulação mostrará ponto de equilíbrio, lucro e ROI projetados com as hipóteses informadas.';
  }

  const productMatch = (context.products || []).find(product => {
    const terms = [product.name, product.brand, product.model].filter(Boolean).map(normalizeSearchText);
    return terms.some(term => term.length > 2 && query.includes(term));
  });
  if (productMatch) {
    const row = brief.productRanking.find(item => item.product.id === productMatch.id) || estimateProduct(productMatch, context.settings || {});
    const status = row.profit === null ? 'Ainda faltam custo e/ou preço para calcular uma estimativa.' : `Com preço sugerido de ${fmt(row.price)} e custo estimado de ${fmt(row.cost)}, o lucro unitário estimado é ${fmt(row.profit)} e a margem é ${pct(row.margin)}.`;
    const market = summarizeMarketPrices(briefMarketFor(context.marketPrices || [], productMatch.id));
    const marketText = market.count ? ` Foram cadastradas ${market.count} referência(s) de mercado, com média observada de ${fmt(market.average)} incluindo frete.` : ' Não há referências de mercado registradas para este produto.';
    return `${productMatch.name}: ${status}${marketText} Essa é uma estimativa local, não uma garantia de venda.`;
  }

  return 'Ainda não reconheço essa pergunta no modo local. Tente: “Faça um resumo da minha operação”, “Quais produtos têm melhor margem?”, “Tenho estoque parado?”, “Analise meus lotes” ou “Como está o preço de mercado?”. Para perguntas livres, será necessária uma integração com um modelo de IA externo, configurada com segurança.';
}

function briefMarketFor(observations, productId) {
  return observations.filter(item => item.productId === productId);
}
