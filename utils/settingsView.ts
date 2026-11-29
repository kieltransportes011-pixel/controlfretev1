// Contas e textos da tela Ajustes. Sem dependências, para poder ser testado fora do app.

export interface SplitPart { id: string; label: string; percent: number }

export const splitTotal = (parts: SplitPart[]) => parts.reduce((s, p) => s + (Number(p.percent) || 0), 0);

// "Empresa 40% · Motorista 40% · Reserva 20%"
export const splitSummary = (parts: SplitPart[]) =>
  parts.map(p => `${p.label || 'Sem nome'} ${Number(p.percent) || 0}%`).join(' · ');

// Valor de cada parte num frete de exemplo.
export const splitExample = (percent: number, base = 1000) => Math.round((base * (Number(percent) || 0)) / 100);

export const clampPercent = (n: number) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

export const SPLIT_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#a855f7', '#ef4444', '#06b6d4', '#64748b'];

// CPF (até 11 dígitos) ou CNPJ (12 a 14), conforme a pessoa digita.
export const maskDoc = (value: string) => {
  const d = (value || '').replace(/\D/g, '').slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
};

export const maskCEP = (value: string) => {
  const d = (value || '').replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

export const maskUF = (value: string) => (value || '').replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase();

export interface ReceiptFields { name: string; doc: string; phone: string }

// O que falta no recibo, na ordem de importância.
export const receiptMissing = (f: ReceiptFields) => {
  const missing: string[] = [];
  if (!f.name.trim()) missing.push('nome');
  if ((f.doc || '').replace(/\D/g, '').length < 11) missing.push('CPF/CNPJ');
  if ((f.phone || '').replace(/\D/g, '').length < 10) missing.push('telefone');
  return missing;
};

export const receiptSummary = (f: ReceiptFields) => {
  const missing = receiptMissing(f);
  const name = f.name.trim() || 'Sem nome';
  return missing.length ? `${name} · falta ${missing.filter(m => m !== 'nome').join(' e ') || 'nome'}` : `${name} · completo`;
};

export const initials = (name?: string) => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

const pad = (n: number) => String(n).padStart(2, '0');
const br = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

export type PlanTone = 'pro' | 'trial' | 'free';
// Texto do selo do plano no topo.
export const planBadge = (o: { isActive: boolean; isTrial?: boolean; daysRemaining?: number; premiumUntil?: string | null }): { label: string; tone: PlanTone } => {
  if (o.isActive && !o.isTrial) {
    const d = o.premiumUntil ? new Date(o.premiumUntil) : null;
    return { label: d && !isNaN(d.getTime()) ? `PRO até ${br(d)}` : 'PRO', tone: 'pro' };
  }
  if (o.isTrial) {
    const n = o.daysRemaining || 0;
    return { label: `Teste PRO · ${n} ${n === 1 ? 'dia' : 'dias'}`, tone: 'trial' };
  }
  return { label: 'Plano grátis', tone: 'free' };
};

// Comparação simples para saber se há mudança não salva.
export const sameJSON = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
