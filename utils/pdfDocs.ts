import { jsPDF } from 'jspdf';
import type { AppSettings, Expense, ExtraIncome, Freight } from '../types';
import type { RouteWeek } from './routeWeek';

// PDFs de verdade para o recibo e o fechamento (antes dependiam da janela de impressão,
// que funciona mal no celular e no app Android). Desenhados direto, sem print de tela.

const BLUE: [number, number, number] = [59, 130, 246];
const INK: [number, number, number] = [30, 41, 59];
const MUTED: [number, number, number] = [100, 116, 139];
const LINE: [number, number, number] = [226, 232, 240];
const RED: [number, number, number] = [239, 68, 68];
const GREEN: [number, number, number] = [16, 185, 129];
const AMBER: [number, number, number] = [245, 158, 11];

const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0).replace(/ /g, ' ');
const brDate = (iso?: string) => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const sourceLabel = (s?: string) => (s === 'COMPANY' ? 'Empresa' : s === 'DRIVER' ? 'Motorista' : 'Reserva');

async function loadImage(url?: string): Promise<{ data: string; w: number; h: number } | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const data = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = bad; r.readAsDataURL(blob); });
    const dims = await new Promise<{ w: number; h: number }>((ok, bad) => { const i = new Image(); i.onload = () => ok({ w: i.width, h: i.height }); i.onerror = bad; i.src = data; });
    return { data, ...dims };
  } catch {
    return null; // sem logo o PDF sai do mesmo jeito
  }
}

const issuerAddress = (s: AppSettings) => {
  const l1 = [[s.issuerAddressStreet, s.issuerAddressNumber].filter(Boolean).join(', '), s.issuerAddressNeighborhood].filter(Boolean).join(' - ');
  const l2 = [s.issuerAddressCity, s.issuerAddressState].filter(Boolean).join(' - ');
  return [l1, l2, s.issuerAddressZip ? `CEP: ${s.issuerAddressZip}` : ''].filter(Boolean);
};

const label = (doc: jsPDF, text: string, x: number, y: number) => {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text(text.toUpperCase(), x, y);
};
const value = (doc: jsPDF, text: string, x: number, y: number, size = 11, bold = false, maxW = 80) => {
  doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...INK);
  const lines = doc.splitTextToSize(text, maxW); doc.text(lines, x, y); return lines.length;
};
const section = (doc: jsPDF, title: string, y: number) => {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...BLUE); doc.text(title.toUpperCase(), 20, y);
  doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.line(20, y + 2, 190, y + 2);
};

export async function buildReceiptPdf(freight: Freight, settings: AppSettings): Promise<Blob> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const id = freight.id.substring(0, 8).toUpperCase();
  let y = 24;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.setTextColor(...INK); doc.text('RECIBO DE FRETE', 105, y, { align: 'center' });
  doc.setFont('courier', 'normal'); doc.setFontSize(10); doc.setTextColor(...MUTED); doc.text(`#${id}`, 105, y + 7, { align: 'center' });
  y += 12;
  const logo = await loadImage(settings.issuerLogoUrl);
  if (logo) {
    const h = 16, w = Math.min(50, (logo.w / logo.h) * h);
    doc.addImage(logo.data, 105 - w / 2, y, w, h);
    y += h + 4;
  }
  doc.setDrawColor(...BLUE); doc.setLineWidth(0.8); doc.line(20, y, 190, y);
  y += 12;

  section(doc, 'Informações do emissor', y); y += 10;
  label(doc, 'Emissor / Empresa', 20, y); if (settings.issuerDoc) label(doc, 'CPF / CNPJ', 110, y);
  value(doc, settings.issuerName || 'Control Frete Usuário', 20, y + 6, 12, true);
  if (settings.issuerDoc) value(doc, settings.issuerDoc, 110, y + 6);
  y += 14;
  if (settings.issuerPhone) { label(doc, 'Contato', 20, y); value(doc, settings.issuerPhone, 20, y + 6); y += 13; }
  const addr = issuerAddress(settings);
  if (addr.length) { label(doc, 'Endereço', 20, y); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(addr, 20, y + 6); y += 8 + addr.length * 5; }
  y += 4;

  section(doc, 'Detalhes do cliente e serviço', y); y += 10;
  label(doc, 'Cliente', 20, y); label(doc, 'Data do serviço', 110, y);
  value(doc, freight.client || 'Cliente Avulso', 20, y + 6, 12, true); value(doc, brDate(freight.date), 110, y + 6);
  y += 14;
  if (freight.origin || freight.destination) {
    if (freight.origin) label(doc, 'Origem', 20, y); if (freight.destination) label(doc, 'Destino', 110, y);
    const n1 = freight.origin ? value(doc, freight.origin, 20, y + 6, 10) : 1;
    const n2 = freight.destination ? value(doc, freight.destination, 110, y + 6, 10) : 1;
    y += 9 + Math.max(n1, n2) * 5;
  }
  if (freight.description) { label(doc, 'Descrição / Mercadoria', 20, y); const n = value(doc, freight.description, 20, y + 6, 10, false, 170); y += 9 + n * 5; }
  y += 4;

  section(doc, 'Pagamento', y); y += 10;
  label(doc, 'Forma de pagamento', 20, y); label(doc, 'Situação', 110, y);
  value(doc, freight.paymentMethod || 'PIX', 20, y + 6, 11, true);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.setTextColor(...(freight.status === 'PAID' ? GREEN : AMBER));
  doc.text(freight.status === 'PAID' ? 'PAGO INTEGRAL' : freight.status === 'PARTIAL' ? 'PAGO PARCIAL' : 'PENDENTE', 110, y + 6);
  y += 18;

  const boxH = freight.pendingValue > 0 ? 38 : 26;
  doc.setFillColor(248, 250, 252); doc.setDrawColor(...LINE); doc.roundedRect(20, y, 170, boxH, 3, 3, 'FD');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.text('VALOR TOTAL DO FRETE', 184, y + 8, { align: 'right' });
  doc.setFontSize(24); doc.setTextColor(...BLUE); doc.text(brl(freight.totalValue), 184, y + 19, { align: 'right' });
  if (freight.pendingValue > 0) {
    doc.setFontSize(9.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED);
    doc.text(`Valor recebido: ${brl(freight.receivedValue)}`, 184, y + 27, { align: 'right' });
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...RED); doc.text(`Saldo a receber: ${brl(freight.pendingValue)}`, 184, y + 33, { align: 'right' });
  }
  y += boxH + 30;

  doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.3); doc.line(65, y, 145, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text('ASSINATURA DO RESPONSÁVEL', 105, y + 5, { align: 'center' });
  doc.setFontSize(7.5); doc.setTextColor(148, 163, 184); doc.text('Recibo gerado eletronicamente através do sistema Control Frete.', 105, 285, { align: 'center' });
  return doc.output('blob');
}

export interface ClosureInput {
  title: string; period: string; docId: string;
  freights: Freight[]; expenses: Expense[]; extraIncomes: ExtraIncome[]; settings: AppSettings;
}

export const closureTotals = (freights: Freight[], expenses: Expense[], extraIncomes: ExtraIncome[]) => {
  const totalFreights = freights.reduce((a, f) => a + f.totalValue, 0);
  const totalExtra = extraIncomes.reduce((a, e) => a + e.value, 0);
  const bySrc = (src: string) => extraIncomes.filter(e => e.source === src).reduce((a, e) => a + e.value, 0);
  const exp = (src: string) => expenses.filter(e => e.source === src).reduce((a, e) => a + e.value, 0);
  const company = freights.reduce((a, f) => a + f.companyValue, 0) + bySrc('COMPANY');
  const driver = freights.reduce((a, f) => a + f.driverValue, 0) + bySrc('DRIVER');
  const reserve = freights.reduce((a, f) => a + f.reserveValue, 0) + bySrc('RESERVE');
  const totalExpenses = expenses.reduce((a, e) => a + e.value, 0);
  return { totalIncome: totalFreights + totalExtra, totalExpenses, netCompany: company - exp('COMPANY'), netDriver: driver - exp('DRIVER'), netReserve: reserve - exp('RESERVE') };
};

export async function buildClosurePdf(input: ClosureInput): Promise<Blob> {
  const { settings, freights, expenses, extraIncomes } = input;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const t = closureTotals(freights, expenses, extraIncomes);
  let y = 20;
  const logo = await loadImage(settings.issuerLogoUrl);
  let x = 20;
  if (logo) { const h = 14, w = Math.min(40, (logo.w / logo.h) * h); doc.addImage(logo.data, 20, y - 4, w, h); x = 24 + w; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...INK); doc.text(settings.issuerName || 'Control Frete', x, y + 1);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  const info = [settings.issuerDoc ? `CPF/CNPJ: ${settings.issuerDoc}` : '', settings.issuerPhone ? `Contato: ${settings.issuerPhone}` : ''].filter(Boolean);
  if (info.length) doc.text(info, x, y + 6);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...BLUE); doc.text(input.title.toUpperCase(), 190, y + 1, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.text(`Período: ${input.period}`, 190, y + 7, { align: 'right' });
  doc.setFontSize(7.5); doc.text(`Documento digital CF-REL-${input.docId}`, 190, y + 12, { align: 'right' });
  y += 20; doc.setDrawColor(...BLUE); doc.setLineWidth(0.6); doc.line(20, y, 190, y); y += 6;

  const cards: Array<[string, string, [number, number, number]]> = [
    ['Total bruto', brl(t.totalIncome), INK], ['Total despesas', '-' + brl(t.totalExpenses), RED],
    ['Saldo empresa', brl(t.netCompany), GREEN], ['Saldo motorista', brl(t.netDriver), GREEN],
  ];
  cards.forEach(([l, v, c], i) => {
    const cx = 20 + i * 43; doc.setFillColor(248, 250, 252); doc.setDrawColor(...LINE); doc.roundedRect(cx, y, 40, 18, 2, 2, 'FD');
    label(doc, l, cx + 3, y + 6); doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...c); doc.text(v, cx + 3, y + 13.5);
  });
  y += 26;

  const ensure = (need: number) => { if (y + need > 280) { doc.addPage(); y = 20; } };
  const table = (title: string, head: string[], widths: number[], rows: string[][], alignRight: number[] = []) => {
    ensure(20); section(doc, title, y); y += 8;
    const drawHead = () => {
      doc.setFillColor(241, 245, 249); doc.rect(20, y - 4, 170, 6.5, 'F'); let cx = 20;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
      head.forEach((h, i) => {
        if (alignRight.includes(i)) doc.text(h.toUpperCase(), cx + widths[i] - 2, y, { align: 'right' }); else doc.text(h.toUpperCase(), cx + 2, y);
        cx += widths[i];
      });
      y += 6;
    };
    drawHead();
    if (!rows.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.text('Nada registrado neste período.', 22, y + 2); y += 9; return; }
    rows.forEach(r => {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...INK);
      const wrapped = r.map((c, i) => doc.splitTextToSize(c, widths[i] - 4) as string[]);
      const h = Math.max(...wrapped.map(w => w.length)) * 4.2 + 2.5;
      if (y + h > 282) { doc.addPage(); y = 20; drawHead(); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...INK); }
      let cx = 20;
      wrapped.forEach((w, i) => {
        if (alignRight.includes(i)) doc.text(w, cx + widths[i] - 2, y + 1, { align: 'right' }); else doc.text(w, cx + 2, y + 1);
        cx += widths[i];
      });
      y += h; doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(20, y - 2.5, 190, y - 2.5);
    });
    y += 4;
  };

  table('Fretes do período', ['Data', 'Cliente', 'Origem / destino', 'Valor'], [20, 55, 65, 30],
    freights.map(f => [brDate(f.date).slice(0, 5), f.client || '', f.origin ? `${f.origin} > ${f.destination || ''}` : '---', brl(f.totalValue)]), [3]);
  if (expenses.length) table('Despesas', ['Data', 'Descrição', 'Origem do dinheiro', 'Valor'], [20, 80, 40, 30],
    expenses.map(e => [brDate(e.date).slice(0, 5), e.description, sourceLabel(e.source), '-' + brl(e.value)]), [3]);
  if (extraIncomes.length) table('Entradas extras', ['Data', 'Descrição', 'Destino', 'Valor'], [20, 80, 40, 30],
    extraIncomes.map(e => [brDate(e.date).slice(0, 5), e.description, sourceLabel(e.source), brl(e.value)]), [3]);
  table('Consolidado final', ['Item', 'Valor'], [140, 30], [
    ['Total bruto (fretes e entradas extras)', brl(t.totalIncome)], ['Total de despesas', '-' + brl(t.totalExpenses)],
    ['Saldo empresa', brl(t.netCompany)], ['Saldo motorista', brl(t.netDriver)], ['Saldo reserva', brl(t.netReserve)],
  ], [1]);

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(148, 163, 184);
    doc.text(`Gerado pelo Control Frete em ${new Date().toLocaleDateString('pt-BR')}  ·  página ${p} de ${pages}`, 105, 290, { align: 'center' });
  }
  return doc.output('blob');
}

// ---------- Conferência da semana (rotas porta a porta) ----------

const durTxt = (min: number) => { const h = Math.floor(min / 60); const m = min % 60; return h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`; };
const WD = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

export async function buildRouteWeekPdf(input: { week: RouteWeek; period: string; driver?: string; settings?: AppSettings }): Promise<Blob> {
  const { week: w, settings } = input;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 22;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...INK); doc.text('Conferência da semana', 20, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...BLUE); doc.text('ROTAS PORTA A PORTA', 190, y, { align: 'right' });
  y += 6;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED);
  const who = [settings?.issuerName || input.driver, w.clients.length ? `Rotas: ${w.clients.join(', ')}` : ''].filter(Boolean).join('  ·  ');
  doc.text(`${brDate(w.start)} a ${brDate(w.end)}${who ? `  ·  ${who}` : ''}`, 20, y);
  y += 5; doc.setDrawColor(...BLUE); doc.setLineWidth(0.6); doc.line(20, y, 190, y); y += 7;

  const cards: Array<[string, string, [number, number, number]]> = [
    ['Ganhou na semana', brl(w.gross), INK], ['Pacotes entregues', String(w.packages), INK],
    ['Por pacote', w.perPackage !== null ? brl(w.perPackage) : '—', GREEN], ['Por hora', w.perHour !== null ? brl(w.perHour) : '—', GREEN],
  ];
  cards.forEach(([l, v, c], i) => {
    const cx = 20 + i * 43; doc.setFillColor(248, 250, 252); doc.setDrawColor(...LINE); doc.roundedRect(cx, y, 40, 18, 2, 2, 'FD');
    label(doc, l, cx + 3, y + 6); doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...c); doc.text(v, cx + 3, y + 13.5);
  });
  y += 27;

  const head = ['Dia', 'Plataforma', 'Paradas', 'Pacotes', 'Devolv.', 'Horas', 'Km', 'Valor'];
  const widths = [22, 38, 18, 18, 16, 18, 14, 26];
  const right = [2, 3, 4, 5, 6, 7];
  const row = (cells: string[], bold = false) => {
    let cx = 20;
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(9); doc.setTextColor(...INK);
    cells.forEach((c, i) => {
      const t = (doc.splitTextToSize(c, widths[i] - 3) as string[])[0] || '';
      if (right.includes(i)) doc.text(t, cx + widths[i] - 2, y, { align: 'right' }); else doc.text(t, cx + 2, y);
      cx += widths[i];
    });
    y += 7; doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(20, y - 4.5, 190, y - 4.5);
  };
  doc.setFillColor(241, 245, 249); doc.rect(20, y - 4.5, 170, 7, 'F');
  let cx = 20;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
  head.forEach((h, i) => { if (right.includes(i)) doc.text(h.toUpperCase(), cx + widths[i] - 2, y, { align: 'right' }); else doc.text(h.toUpperCase(), cx + 2, y); cx += widths[i]; });
  y += 7;
  w.days.forEach((d, i) => {
    if (!d.routes) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.text(`${WD[i]} ${brDate(d.date).slice(0, 5)}`, 22, y); doc.text('sem rota', 62, y); y += 7; doc.setDrawColor(...LINE); doc.line(20, y - 4.5, 190, y - 4.5); return; }
    row([`${WD[i]} ${brDate(d.date).slice(0, 5)}`, d.clients.join(', '), `${d.deliveredStops}/${d.totalStops}`, String(d.packages), String(d.returns), durTxt(d.minutes), d.km ? String(Math.round(d.km)) : '—', brl(d.gross)]);
  });
  doc.setFillColor(248, 250, 252); doc.rect(20, y - 4.5, 170, 7, 'F');
  row(['Total', `${w.workedDays} ${w.workedDays === 1 ? 'dia' : 'dias'}`, String(w.stops), String(w.packages), String(w.returns), durTxt(w.minutes), w.km ? String(Math.round(w.km)) : '—', brl(w.gross)], true);

  y += 6;
  section(doc, 'Resumo', y); y += 9;
  const lines: Array<[string, string]> = [
    ['Ganhou nas rotas', brl(w.gross)],
    ['Abastecimento e pedágio da semana', '-' + brl(w.costs)],
    ['Sobrou', brl(w.net)],
  ];
  if (w.perKm !== null) lines.push(['Por km rodado', brl(w.perKm)]);
  lines.forEach(([l, v], i) => {
    doc.setFont('helvetica', i === 2 ? 'bold' : 'normal'); doc.setFontSize(10); doc.setTextColor(...(i === 1 ? RED : INK));
    doc.text(l, 22, y); doc.text(v, 188, y, { align: 'right' }); y += 6.5;
  });
  y += 4;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  doc.text(doc.splitTextToSize('Use esta folha para conferir com o extrato da plataforma. Os números vêm de cada "Fechar o dia" da Minha rota de hoje. Se o valor pago for diferente, os dias e pacotes estão aqui.', 166), 22, y);
  doc.setFontSize(7.5); doc.setTextColor(148, 163, 184);
  doc.text(`Gerado pelo Control Frete em ${new Date().toLocaleDateString('pt-BR')}`, 105, 290, { align: 'center' });
  return doc.output('blob');
}
