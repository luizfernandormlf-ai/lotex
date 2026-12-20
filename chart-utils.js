'use strict';

/* Utilidades puras (testáveis em Node) para o gráfico "Evolução financeira". */

/** Escala "bonita" para o eixo Y: devolve { min, max, step, ticks } com 3 a 6 marcas. */
export function niceScale(minValue, maxValue, targetTicks = 4) {
  const lo = Math.min(0, Number.isFinite(minValue) ? minValue : 0);
  let hi = Number.isFinite(maxValue) ? maxValue : 0;
  if (hi <= lo) hi = lo + 1;
  const rawStep = (hi - lo) / Math.max(1, targetTicks);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const residual = rawStep / magnitude;
  const nice = residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10;
  const step = nice * magnitude;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let value = min; value <= max + step / 1000; value += step) ticks.push(Math.round(value * 1e6) / 1e6);
  return { min, max, step, ticks };
}

/** Rótulo compacto em reais para ticks: R$ 0, R$ 500, R$ 1,5 mil, R$ 2 mi. */
export function formatAxisMoney(value) {
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : '';
  const trim = number => number.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  if (abs >= 1_000_000) return `${sign}R$ ${trim(abs / 1_000_000)} mi`;
  if (abs >= 1_000) return `${sign}R$ ${trim(abs / 1_000)} mil`;
  return `${sign}R$ ${trim(abs)}`;
}

/** Monta o modelo do gráfico: meses (já agregados), escala e posições em % (0 = topo). */
export function buildChartModel(months) {
  const values = months.flatMap(item => [item.revenue, item.profit]);
  const hasData = values.some(value => Math.abs(value) > 0.0049);
  const scale = niceScale(Math.min(0, ...values), Math.max(0, ...values));
  const span = scale.max - scale.min;
  const yPct = value => (1 - (value - scale.min) / span) * 100;
  const xPct = index => months.length > 1 ? (index / (months.length - 1)) * 100 : 50;
  return {
    hasData,
    scale,
    zeroPct: yPct(0),
    points: months.map((item, index) => ({ ...item, x: xPct(index), yRevenue: yPct(item.revenue), yProfit: yPct(item.profit) }))
  };
}
