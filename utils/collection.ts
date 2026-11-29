// Cobrança pelo WhatsApp: monta a mensagem e o link para o cliente.
// Sem dependências, para poder ser testado sozinho.

const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
const brDate = (iso?: string | null) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
const norm = (s?: string | null) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// Telefone brasileiro para o formato do WhatsApp (55 + DDD + número). Vazio se não der para usar.
export const toWhatsAppNumber = (phone?: string | null) => {
  let d = (phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = d.replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) return '55' + d;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  return '';
};

// Acha o telefone do cliente pelo nome escrito no frete.
export const findClientPhone = (clientName: string | undefined, clients: Array<{ name: string; phone?: string | null }>) => {
  const n = norm(clientName);
  if (!n) return '';
  const c = clients.find(c => norm(c.name) === n);
  return c?.phone || '';
};

export const dueText = (daysUntilDue: number) => {
  if (daysUntilDue === 999) return '';
  if (daysUntilDue < -1) return `venceu há ${-daysUntilDue} dias`;
  if (daysUntilDue === -1) return 'venceu ontem';
  if (daysUntilDue === 0) return 'vence hoje';
  if (daysUntilDue === 1) return 'vence amanhã';
  return `vence em ${daysUntilDue} dias`;
};

export interface CollectionFreight {
  client?: string; date: string; origin?: string; destination?: string;
  totalValue: number; pendingValue: number; dueDate?: string;
}

export const buildCollectionMessage = (f: CollectionFreight, daysUntilDue: number, issuerName?: string) => {
  const first = (f.client || '').trim();
  const lines: string[] = [];
  lines.push(first ? `Olá, ${first}! Tudo bem?` : 'Olá! Tudo bem?');
  const route = f.origin && f.destination ? ` de ${f.origin} para ${f.destination}` : '';
  lines.push(`Passando para lembrar do pagamento do frete${route} do dia ${brDate(f.date)}.`);
  lines.push('');
  lines.push(`*Valor em aberto:* ${brl(f.pendingValue)}`);
  if (f.pendingValue < f.totalValue) lines.push(`(total do frete ${brl(f.totalValue)}, já recebido ${brl(f.totalValue - f.pendingValue)})`);
  if (f.dueDate) {
    const when = dueText(daysUntilDue);
    lines.push(`*Vencimento:* ${brDate(f.dueDate)}${when ? ` (${when})` : ''}`);
  }
  lines.push('');
  lines.push('Qualquer dúvida, estou à disposição. Obrigado!');
  if (issuerName?.trim()) lines.push(issuerName.trim());
  return lines.join('\n');
};

export const buildWhatsAppLink = (phone: string | undefined | null, text: string) => {
  const n = toWhatsAppNumber(phone);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
};
