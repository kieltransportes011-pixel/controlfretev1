// Planilha do mês para o contador (CSV que abre no Excel e no Google Planilhas).
// Ponto e vírgula como separador e vírgula nos centavos, que é o padrão do Excel em português.

export interface AccountingRow {
  date: string;          // YYYY-MM-DD
  kind: 'FRETE' | 'ENTRADA_EXTRA' | 'DESPESA' | 'CONTA_PAGA';
  category?: string;
  description: string;
  origin?: string;
  destination?: string;
  value: number;         // sempre positivo
  received?: number;
  pending?: number;
  status?: string;
}

const KIND_LABEL: Record<AccountingRow['kind'], string> = {
  FRETE: 'Receita de frete',
  ENTRADA_EXTRA: 'Entrada extra',
  DESPESA: 'Despesa',
  CONTA_PAGA: 'Conta paga',
};
const CATEGORY_LABEL: Record<string, string> = {
  FUEL: 'Combustível', MAINTENANCE: 'Manutenção', TOLL: 'Pedágio', FOOD: 'Alimentação', OTHER: 'Outros',
};
const STATUS_LABEL: Record<string, string> = { PAID: 'Recebido', PARTIAL: 'Recebido em parte', PENDING: 'A receber' };

const money = (v: number | undefined) => (v == null ? '' : v.toFixed(2).replace('.', ','));
const brDate = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const cell = (s: string | undefined) => {
  const t = (s ?? '').replace(/\r?\n/g, ' ');
  return /[;"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export const accountingTotals = (rows: AccountingRow[]) => {
  const income = rows.filter(r => r.kind === 'FRETE' || r.kind === 'ENTRADA_EXTRA').reduce((s, r) => s + r.value, 0);
  const expense = rows.filter(r => r.kind === 'DESPESA' || r.kind === 'CONTA_PAGA').reduce((s, r) => s + r.value, 0);
  const pending = rows.filter(r => r.kind === 'FRETE').reduce((s, r) => s + (r.pending || 0), 0);
  return { income, expense, result: income - expense, pending };
};

export const buildAccountingCsv = (rows: AccountingRow[], header: { name?: string; doc?: string; period: string }) => {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const t = accountingTotals(sorted);
  const lines: string[] = [];
  lines.push(`Relatório para o contador;${cell(header.period)}`);
  if (header.name) lines.push(`Nome;${cell(header.name)}`);
  if (header.doc) lines.push(`CPF/CNPJ;${cell(header.doc)}`);
  lines.push('');
  lines.push(['Data', 'Tipo', 'Categoria', 'Descrição ou cliente', 'Origem', 'Destino', 'Valor (R$)', 'Recebido (R$)', 'A receber (R$)', 'Situação'].join(';'));
  for (const r of sorted) {
    lines.push([
      brDate(r.date), KIND_LABEL[r.kind], cell(r.category ? (CATEGORY_LABEL[r.category] || r.category) : ''), cell(r.description),
      cell(r.origin), cell(r.destination), money(r.value), money(r.received), money(r.pending), cell(r.status ? (STATUS_LABEL[r.status] || r.status) : ''),
    ].join(';'));
  }
  lines.push('');
  lines.push(`Total de entradas;${money(t.income)}`);
  lines.push(`Total de saídas;${money(t.expense)}`);
  lines.push(`Resultado;${money(t.result)}`);
  lines.push(`Fretes ainda a receber;${money(t.pending)}`);
  return '﻿' + lines.join('\r\n');
};
