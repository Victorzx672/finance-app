/** "AAAA-MM" de 2000-01 a 2100-12 (anos fora disso não fazem sentido e "0000-01" quebraria somarMes). */
export const MES_REGEX = /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/;

export const MAX_PARCELAS = 60;

/** Teto de compras parceladas por conta (protege o banco grátis). */
export const MAX_COMPRAS_PARCELADAS = 300;

export const atingiuLimiteDeCompras = (quantidade: number) => quantidade >= MAX_COMPRAS_PARCELADAS;

const indice = (mes: string) => {
  const [ano, m] = mes.split("-").map(Number);
  return ano * 12 + (m - 1);
};

/** Soma (ou subtrai) meses a um "AAAA-MM". */
export function somarMes(mes: string, delta: number) {
  const i = indice(mes) + delta;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** Número da parcela (1..total) que cai em `mes`, ou null se não cai nesse mês. */
export function numeroDaParcela(
  p: { mesInicio: string; totalParcelas: number },
  mes: string
) {
  const n = indice(mes) - indice(p.mesInicio) + 1;
  return n >= 1 && n <= p.totalParcelas ? n : null;
}
