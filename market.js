export function normalizeSearchText(value = '') {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

export function getMarketPriceValue(observation) {
  const direct = Number(observation?.totalPrice);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const price = Number(observation?.price);
  const shipping = Number(observation?.shipping || 0);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(shipping) || shipping < 0) return 0;
  return price + shipping;
}

export function summarizeMarketPrices(observations = []) {
  const valid = observations
    .map(item => ({ ...item, comparablePrice: getMarketPriceValue(item) }))
    .filter(item => item.comparablePrice > 0)
    .sort((a, b) => a.comparablePrice - b.comparablePrice);
  if (!valid.length) return { count: 0, min: null, average: null, median: null, max: null, latestDate: null, values: [] };
  const values = valid.map(item => item.comparablePrice);
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  const latest = valid
    .filter(item => item.observedAt && !Number.isNaN(Date.parse(item.observedAt)))
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0];
  return {
    count: values.length,
    min: values[0],
    average: values.reduce((sum, value) => sum + value, 0) / values.length,
    median,
    max: values.at(-1),
    latestDate: latest?.observedAt || null,
    values
  };
}

export function comparePriceToMarket(currentPrice, observations = []) {
  const price = Number(currentPrice);
  const stats = summarizeMarketPrices(observations);
  if (!Number.isFinite(price) || price <= 0) return { status: 'missing-price', differencePercent: null, stats };
  if (!stats.count) return { status: 'no-reference', differencePercent: null, stats };
  const differencePercent = ((price - stats.average) / stats.average) * 100;
  let status = 'near-market';
  if (differencePercent <= -10) status = 'below-market';
  else if (differencePercent >= 15) status = 'above-market';
  return { status, differencePercent, stats };
}

export function buildCommercialOpportunities(products = [], observations = [], options = {}) {
  const now = options.now ? new Date(options.now) : new Date();
  const alertDays = Math.max(1, Number(options.alertDays) || 45);
  const available = product => Math.max(0, Number(product.quantity || 0) - Number(product.soldQuantity || 0) - Number(product.reservedQuantity || 0));
  const results = [];
  for (const product of products) {
    if (available(product) <= 0) continue;
    const price = Number(product.suggestedPrice || 0);
    const linked = observations.filter(item => item.productId === product.id);
    const comparison = comparePriceToMarket(price, linked);
    if (comparison.status === 'below-market') {
      results.push({
        type: 'opportunity', priority: 2,
        title: `${product.name}: preço abaixo da referência`,
        text: `O preço cadastrado está ${Math.abs(comparison.differencePercent).toFixed(1)}% abaixo da média das ${comparison.stats.count} referência(s) registradas. Confira a condição e os custos antes de reajustar.`
      });
    } else if (comparison.status === 'above-market') {
      results.push({
        type: 'warning', priority: 3,
        title: `${product.name}: preço acima da referência`,
        text: `O preço cadastrado está ${comparison.differencePercent.toFixed(1)}% acima da média observada. Verifique se o produto tem diferenciais que sustentem esse valor.`
      });
    }
    const createdAt = product.createdAt || product.dateAdded || product.date;
    const createdTime = createdAt ? Date.parse(createdAt) : NaN;
    if (Number.isFinite(createdTime)) {
      const days = Math.floor((now.getTime() - createdTime) / 86400000);
      if (days >= alertDays) results.push({
        type: 'warning', priority: 4,
        title: `${product.name}: estoque há ${days} dias`,
        text: `Há unidades disponíveis há pelo menos ${alertDays} dias (limite configurado). Considere revisar preço, divulgação e liquidez.`
      });
    }
  }
  return results.sort((a, b) => a.priority - b.priority).slice(0, 12);
}
