/**
 * Motor financeiro do LOTEX.
 * Margem é percentual do preço de venda. Taxas percentuais incidem sobre a venda;
 * custos e tarifas fixas entram no custo-base da transação.
 */
const finite = (value, label) => {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number)) throw new Error(`${label} precisa ser um número válido.`);
  return number;
};

export function roundPrice(price, strategy = 'none') {
  const amount = finite(price, 'Preço');
  if (amount < 0) throw new Error('O preço não pode ser negativo.');
  const cents = Math.ceil(amount * 100 - 1e-9);
  if (strategy === 'integer') return Math.ceil(cents / 100);
  if (strategy === 'ending90' || strategy === 'ending99') {
    const ending = strategy === 'ending90' ? 90 : 99;
    let whole = Math.floor(cents / 100);
    let candidate = whole * 100 + ending;
    if (candidate < cents) candidate = (whole + 1) * 100 + ending;
    return candidate / 100;
  }
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function calculatePricing({
  cost,
  fixedExpense = 0,
  packagingCost = 0,
  shippingCost = 0,
  fixedTransactionFee = 0,
  feePercent = 0,
  taxPercent = 0,
  advertisingPercent = 0,
  marginPercent = 0,
  salePrice = 0,
  rounding = 'none'
}) {
  const acquisitionCost = finite(cost, 'Custo de aquisição');
  const otherFixedExpense = finite(fixedExpense, 'Despesas fixas');
  const packaging = finite(packagingCost, 'Embalagem');
  const shipping = finite(shippingCost, 'Frete');
  const transactionFee = finite(fixedTransactionFee, 'Tarifa fixa');
  const feeRate = finite(feePercent, 'Taxa de venda') / 100;
  const taxRate = finite(taxPercent, 'Imposto') / 100;
  const advertisingRate = finite(advertisingPercent, 'Publicidade') / 100;
  const marginRate = finite(marginPercent, 'Margem') / 100;
  const manualPrice = finite(salePrice, 'Preço manual');
  const variableRate = feeRate + taxRate + advertisingRate;
  const fixedCosts = acquisitionCost + otherFixedExpense + packaging + shipping + transactionFee;

  const amounts = [acquisitionCost, otherFixedExpense, packaging, shipping, transactionFee, feeRate, taxRate, advertisingRate, marginRate, manualPrice];
  if (amounts.some(value => !Number.isFinite(value))) throw new Error('Existem valores financeiros inválidos.');
  if (amounts.slice(0, 5).some(value => value < 0)) throw new Error('Custos e despesas não podem ser negativos.');
  if ([feeRate, taxRate, advertisingRate, marginRate].some(value => value < 0)) throw new Error('Taxas, publicidade e margem não podem ser negativas.');
  if (variableRate >= 1) throw new Error('A soma de taxas, impostos e publicidade precisa ser menor que 100%.');
  if (variableRate + marginRate >= 1) throw new Error('Taxas, impostos, publicidade e margem precisam somar menos de 100%.');
  if (fixedCosts <= 0) throw new Error('O custo total precisa ser maior que zero.');

  const breakEvenPrice = fixedCosts / (1 - variableRate);
  const rawRecommendedPrice = fixedCosts / (1 - variableRate - marginRate);
  const recommendedPrice = roundPrice(rawRecommendedPrice, rounding);
  const appliedPrice = manualPrice > 0 ? manualPrice : recommendedPrice;
  const fees = appliedPrice * feeRate;
  const taxes = appliedPrice * taxRate;
  const advertising = appliedPrice * advertisingRate;
  const totalVariableCosts = fees + taxes + advertising;
  const netAfterVariableCosts = appliedPrice - totalVariableCosts;
  const totalCosts = fixedCosts + totalVariableCosts;
  const profit = appliedPrice - totalCosts;
  const roi = fixedCosts > 0 ? profit / fixedCosts * 100 : 0;
  const actualMargin = appliedPrice > 0 ? profit / appliedPrice * 100 : 0;
  const markup = totalCosts > 0 ? profit / totalCosts * 100 : 0;

  return {
    acquisitionCost, otherFixedExpense, packagingCost: packaging, shippingCost: shipping,
    fixedTransactionFee: transactionFee, fixedCosts, baseCost: fixedCosts,
    feeRate, taxRate, advertisingRate, marginRate, variableRate,
    fees, taxes, advertising, totalVariableCosts, netAfterVariableCosts, totalCosts,
    breakEvenPrice, rawRecommendedPrice, recommendedPrice, appliedPrice,
    profit, roi, actualMargin, markup, rounding
  };
}

export function buildPricingScenarios(options, margins = [10, 20, 30, 40, 50]) {
  return margins
    .filter(margin => Number(margin) >= 0)
    .map(marginPercent => {
      try {
        const result = calculatePricing({ ...options, marginPercent, salePrice: 0 });
        return { marginPercent, price: result.recommendedPrice, profit: result.profit, roi: result.roi, valid: true };
      } catch (error) {
        return { marginPercent, price: null, profit: null, roi: null, valid: false, reason: error.message };
      }
    });
}

export function summarizeSalesPerformance(sales = []) {
  if (!Array.isArray(sales)) throw new Error('A lista de vendas é inválida.');
  const summary = sales.reduce((acc, sale) => {
    const total = finite(sale.total, 'Faturamento da venda');
    const cost = finite(sale.cost, 'Custo da venda');
    const fees = finite(sale.fees, 'Taxas da venda');
    const taxes = finite(sale.taxes, 'Impostos da venda');
    const advertising = finite(sale.advertising, 'Publicidade da venda');
    const extra = finite(sale.extra, 'Despesas adicionais da venda');
    const fixedFee = finite(sale.fixedFee, 'Tarifa fixa da venda');
    const profit = sale.profit === undefined
      ? total - cost - fees - taxes - advertising - extra - fixedFee
      : finite(sale.profit, 'Lucro da venda');
    acc.revenue += total;
    acc.cost += cost;
    acc.fees += fees;
    acc.taxes += taxes;
    acc.advertising += advertising;
    acc.expenses += extra + fixedFee;
    acc.profit += profit;
    acc.units += Math.max(0, finite(sale.quantity, 'Quantidade'));
    acc.count += 1;
    return acc;
  }, { revenue: 0, cost: 0, fees: 0, taxes: 0, advertising: 0, expenses: 0, profit: 0, units: 0, count: 0 });
  summary.netReceived = summary.revenue - summary.fees - summary.taxes - summary.advertising - summary.expenses;
  summary.marginPercent = summary.revenue > 0 ? summary.profit / summary.revenue * 100 : 0;
  summary.roiPercent = summary.cost > 0 ? summary.profit / summary.cost * 100 : 0;
  summary.averageTicket = summary.count > 0 ? summary.revenue / summary.count : 0;
  return summary;
}

export function groupSalesByMonth(sales = [], referenceDate = new Date(), monthCount = 6) {
  const count = Math.max(1, Math.min(36, Math.floor(Number(monthCount) || 6)));
  const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - count + 1, 1);
  const buckets = Array.from({ length: count }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth() + index, 1);
    return { year: date.getFullYear(), month: date.getMonth(), label: date.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }), revenue: 0, profit: 0, units: 0, sales: 0 };
  });
  for (const sale of sales) {
    const date = new Date(sale.date);
    if (Number.isNaN(date.getTime())) continue;
    const bucket = buckets.find(item => item.year === date.getFullYear() && item.month === date.getMonth());
    if (!bucket) continue;
    bucket.revenue += finite(sale.total, 'Faturamento');
    bucket.profit += sale.profit === undefined
      ? finite(sale.total, 'Faturamento') - finite(sale.cost, 'Custo') - finite(sale.fees, 'Taxas') - finite(sale.taxes, 'Impostos') - finite(sale.advertising, 'Publicidade') - finite(sale.extra, 'Despesas') - finite(sale.fixedFee, 'Tarifa fixa')
      : finite(sale.profit, 'Lucro');
    bucket.units += Math.max(0, finite(sale.quantity, 'Quantidade'));
    bucket.sales += 1;
  }
  return buckets;
}

export function allocateLotCost(lotTotal, products, method = 'quantity', expectedQuantity = 0) {
  const totalCost = Number(lotTotal);
  if (!Number.isFinite(totalCost) || totalCost < 0) throw new Error('O custo total do lote deve ser um número não negativo.');
  if (!Array.isArray(products)) throw new Error('A lista de produtos do lote é inválida.');

  const normalized = products.map(product => ({
    ...product,
    quantity: Math.max(0, Number(product.quantity) || 0),
    referenceValue: Math.max(0, Number(product.referenceValue) || 0)
  }));
  const registeredQuantity = normalized.reduce((sum, product) => sum + product.quantity, 0);
  const plannedQuantity = Math.max(0, Number(expectedQuantity) || 0);
  const denominatorQuantity = Math.max(registeredQuantity, plannedQuantity);
  const incomplete = plannedQuantity > registeredQuantity;
  const canAllocateByValue = method === 'value' && normalized.length > 0 && !incomplete && normalized.every(product => product.referenceValue > 0);
  const appliedMethod = canAllocateByValue ? 'value' : 'quantity';
  const totalWeight = canAllocateByValue
    ? normalized.reduce((sum, product) => sum + product.referenceValue * product.quantity, 0)
    : denominatorQuantity;
  if (totalWeight <= 0) {
    return normalized.map(product => ({ productId: product.id, allocatedTotal: 0, unitCost: 0, provisional: incomplete, methodApplied: appliedMethod, pendingQuantity: plannedQuantity }));
  }
  return normalized.map(product => {
    const weight = canAllocateByValue ? product.referenceValue * product.quantity : product.quantity;
    const allocatedTotal = totalCost * weight / totalWeight;
    return { productId: product.id, allocatedTotal, unitCost: product.quantity > 0 ? allocatedTotal / product.quantity : 0, provisional: incomplete || (method === 'value' && !canAllocateByValue), methodApplied: appliedMethod, pendingQuantity: Math.max(0, plannedQuantity - registeredQuantity) };
  });
}

export function summarizeLotAllocation(lotTotal, products, expectedQuantity = 0, method = 'quantity') {
  const allocations = allocateLotCost(lotTotal, products, method, expectedQuantity);
  const registeredQuantity = products.reduce((sum, product) => sum + Math.max(0, Number(product.quantity) || 0), 0);
  const plannedQuantity = Math.max(0, Number(expectedQuantity) || 0);
  const allocatedTotal = allocations.reduce((sum, item) => sum + item.allocatedTotal, 0);
  return { allocations, registeredQuantity, plannedQuantity, pendingQuantity: Math.max(0, plannedQuantity - registeredQuantity), allocatedTotal, unallocatedCost: Math.max(0, Number(lotTotal) - allocatedTotal), isComplete: plannedQuantity === 0 || registeredQuantity >= plannedQuantity, appliedMethod: allocations[0]?.methodApplied || (method === 'value' ? 'value' : 'quantity') };
}
