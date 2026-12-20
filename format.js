'use strict';

/* Formatação de números para exibição em PT-BR. */

/** Percentual com uma casa decimal e vírgula: 30 → "30,0%". Valores inválidos viram "0,0%". */
export function percent(value, digits = 1) {
  const number = Number.isFinite(Number(value)) ? Number(value) : 0;
  return `${number.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}
