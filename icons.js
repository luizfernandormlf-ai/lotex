'use strict';

/* Conjunto único de ícones SVG inline do LOTEX: viewBox 24, traço 1,5, currentColor.
   Ícones são decorativos por padrão (aria-hidden); use o rótulo do botão ao redor para acessibilidade. */
const PATHS = {
  dashboard: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  lots: '<path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3Z"/><path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9"/>',
  products: '<path d="M20.5 13.2 13.2 20.5a2 2 0 0 1-2.8 0L3.5 13.6V3.5h10.1l6.9 6.9a2 2 0 0 1 0 2.8Z"/><circle cx="8" cy="8" r="1.2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  pricing: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.2"/><circle cx="17" cy="17" r="2.2"/>',
  assistant: '<path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7-5.6-1.9L10.1 9 12 3.5Z"/><path d="M19 3.5v3M17.5 5h3"/>',
  sales: '<path d="M4 8h15l-3.5-3.5M20 16H5l3.5 3.5"/>',
  statistics: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="m7.5 15 3.5-4 3 2.5 4.5-6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrowRight: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  arrowUpRight: '<path d="M7 17 17 7M8 7h9v9"/>',
  trendUp: '<path d="m4 16 5-5 4 4 7-8"/><path d="M15 7h5v5"/>',
  wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H19v14H6.5A2.5 2.5 0 0 1 4 16.5v-9Z"/><path d="M19 9.5h-3a1.8 1.8 0 0 0 0 3.6h3"/>',
  box: '<path d="M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16V8Z"/><path d="m3.5 8 8.5 4.5L20.5 8M12 12.5v8"/>',
  coins: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/><path d="M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  minus: '<path d="M5 12h14"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4L12 4Z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14"/>',
  upload: '<path d="M12 15V4m-4.5 4.5L12 4l4.5 4.5M5 19.5h14"/>',
  external: '<path d="M14 4h6v6M20 4 11 13M18 14v5H5V6h5"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>'
};

export const ICON_NAMES = Object.freeze(Object.keys(PATHS));

/** Retorna o SVG inline do ícone. `size` em px; `className` opcional. */
export function icon(name, { size = 18, className = '' } = {}) {
  const body = PATHS[name];
  if (!body) throw new Error(`Ícone desconhecido: ${name}`);
  const cls = `icon${className ? ` ${className}` : ''}`;
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}
