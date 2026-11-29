// Piso mínimo de frete da ANTT, Tabela A (carga lotação).
// Fonte: Portaria SUROC nº 22/2026 (Anexo II da Resolução ANTT nº 5.867/2020), vigente desde 30/09/2026.
// Valores transcritos de teraserv.com.br e conferidos com ciotonline.com.br; não foram conferidos no texto oficial.
// A ANTT reajusta em janeiro e julho, e quando o diesel varia mais de 5%: ATUALIZAR esta tabela a cada portaria nova.
// Piso = distância (km) × CCD + CC. Não inclui pedágio, que é pago à parte (vale-pedágio).

export const ANTT_TABLE_VERSION = 'Portaria SUROC nº 22/2026, vigente desde 30/09/2026';
export const ANTT_OFFICIAL_CALCULATOR = 'https://calculadorafrete.antt.gov.br/';
export const ANTT_AXLES = [2, 3, 4, 5, 6, 7, 9] as const;
export type Axles = typeof ANTT_AXLES[number];

type Row = { label: string; ccd: (number | null)[]; cc: (number | null)[] };
// Ordem das colunas: 2, 3, 4, 5, 6, 7, 9 eixos. null = não se aplica a esse número de eixos.
export const ANTT_TABLE_A: Record<string, Row> = {
  carga_geral: { label: 'Carga geral', ccd: [4.0738, 5.2177, 5.9180, 6.8284, 7.5347, 8.2727, 9.4114], cc: [451.84, 541.86, 588.86, 657.56, 671.93, 831.66, 903.32] },
  granel_solido: { label: 'Granel sólido', ccd: [4.1056, 5.2555, 5.9476, 6.8548, 7.5641, 8.2316, 9.4318], cc: [460.59, 552.24, 597.00, 664.83, 680.01, 820.34, 908.91] },
  granel_liquido: { label: 'Granel líquido', ccd: [4.1796, 5.3511, 6.1019, 7.0226, 7.7372, 8.3700, 9.5909], cc: [471.98, 569.57, 621.52, 693.08, 709.72, 840.50, 934.76] },
  frigorificada: { label: 'Frigorificada ou aquecida', ccd: [4.8234, 6.1659, 7.0345, 8.0623, 8.8911, 9.8134, 11.1479], cc: [520.07, 623.27, 686.63, 757.98, 772.35, 982.76, 1067.06] },
  conteinerizada: { label: 'Conteinerizada', ccd: [null, 5.2282, 5.8755, 6.7910, 7.4986, 8.2292, 9.3486], cc: [null, 544.75, 577.15, 647.29, 662.01, 819.69, 886.05] },
  neogranel: { label: 'Neogranel', ccd: [3.6743, 5.2162, 5.9453, 6.8284, 7.5347, 8.2727, 9.4114], cc: [451.84, 541.44, 596.35, 657.56, 671.93, 831.66, 903.32] },
  perigosa_granel_solido: { label: 'Perigosa (granel sólido)', ccd: [4.8756, 6.0354, 6.7644, 7.6715, 8.3808, 9.0666, 10.2747], cc: [608.79, 703.16, 753.03, 820.86, 836.04, 981.39, 1072.15] },
  perigosa_granel_liquido: { label: 'Perigosa (granel líquido)', ccd: [4.9621, 6.1436, 6.8986, 7.8193, 8.5339, 9.1849, 10.4138], cc: [632.58, 732.90, 789.96, 861.51, 878.16, 1013.95, 1110.41] },
  perigosa_frigorificada: { label: 'Perigosa (frigorificada ou aquecida)', ccd: [5.4315, 6.7869, 7.6718, 8.6996, 9.5284, 10.4745, 11.8192], cc: [630.88, 737.63, 807.63, 878.98, 893.35, 1110.28, 1197.43] },
  perigosa_conteinerizada: { label: 'Perigosa (conteinerizada)', ccd: [null, 5.6126, 6.2966, 7.2121, 7.9198, 8.6686, 9.7960], cc: [null, 645.45, 682.95, 753.10, 767.81, 930.51, 999.06] },
  perigosa_carga_geral: { label: 'Perigosa (carga geral)', ccd: [4.4482, 5.6021, 6.3392, 7.2495, 7.9558, 8.7121, 9.8588], cc: [549.81, 642.55, 694.66, 763.36, 777.73, 942.48, 1016.33] },
  granel_pressurizada: { label: 'Granel pressurizada', ccd: [null, null, null, 7.1929, 7.9452, null, 9.9531], cc: [null, null, null, 757.81, 784.82, null, 1052.26] },
};

export const availableAxles = (cargo: string): Axles[] =>
  ANTT_AXLES.filter((_, i) => ANTT_TABLE_A[cargo]?.ccd[i] != null);

export const anttFloor = (cargo: string, axles: number, km: number) => {
  const row = ANTT_TABLE_A[cargo];
  const i = ANTT_AXLES.indexOf(axles as Axles);
  if (!row || i < 0 || row.ccd[i] == null || row.cc[i] == null || !(km > 0)) return null;
  const ccd = row.ccd[i] as number, cc = row.cc[i] as number;
  return { ccd, cc, floor: Math.round((km * ccd + cc) * 100) / 100 };
};

// Quanto o frete combinado (sem pedágio) fica abaixo ou acima do piso.
export const compareWithFloor = (freightWithoutToll: number, floor: number) => {
  const diff = Math.round((freightWithoutToll - floor) * 100) / 100;
  return { below: diff < 0, diff };
};
