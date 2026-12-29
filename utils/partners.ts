// Ajudas da área Control Frete Parceiros (só front-end).

// Oferta vale até o fim do dia de valid_until (horário do aparelho).
export const isOfferExpired = (validUntil?: string | null, now = new Date()) => {
    if (!validUntil) return false;
    const end = new Date(validUntil + 'T23:59:59');
    return end.getTime() < now.getTime();
};

// Só os dígitos, com 55 na frente quando a pessoa digitou DDD + número.
export const normalizeWhatsapp = (raw?: string | null) => {
    const digits = (raw || '').replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 11) return '55' + digits;
    return digits;
};

// Aceita DDD + número (10 ou 11 dígitos), com ou sem o 55.
export const isValidWhatsapp = (raw?: string | null) => {
    const digits = normalizeWhatsapp(raw);
    return digits.startsWith('55') && (digits.length === 12 || digits.length === 13);
};

// (11) 99999-8888 a partir de 5511999998888.
export const formatWhatsapp = (digits?: string | null) => {
    const d = (digits || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return digits || '';
};

// Como o motorista vê o andamento do pedido em "Meus benefícios".
export const DRIVER_LEAD_STATUS: Record<string, { label: string; hint: string; tone: 'amber' | 'blue' | 'green' | 'slate' }> = {
    novo: { label: 'Enviado', hint: 'A equipe Control Frete vai te chamar no WhatsApp.', tone: 'amber' },
    contatado: { label: 'Em atendimento', hint: 'Já falamos com você. Fale com o parceiro para usar.', tone: 'blue' },
    convertido: { label: 'Benefício usado', hint: 'Pronto! Você já usou esse benefício.', tone: 'green' },
    descartado: { label: 'Encerrado', hint: 'Este pedido foi encerrado.', tone: 'slate' },
};

// Parceiro sem estado cadastrado atende o Brasil todo (online, nacional).
export const ALL_STATES = 'Todo o Brasil';
export const matchesState = (partnerState: string | null | undefined, selected: string) =>
    selected === ALL_STATES || !partnerState || partnerState.toUpperCase() === selected;

// Oferta "nova" para o aviso do Início: criada nos últimos N dias.
export const NEW_OFFER_DAYS = 10;
export const isRecentOffer = (createdAt: string, now = new Date(), days = NEW_OFFER_DAYS) =>
    now.getTime() - new Date(createdAt).getTime() <= days * 86400000;

// Avisos do Início já fechados ou vistos (por usuário, no aparelho).
const seenKey = (userId: string) => `cf_parceiros_vistos_${userId}`;
export const getSeenOffers = (userId: string): string[] => {
    try { return JSON.parse(localStorage.getItem(seenKey(userId)) || '[]'); } catch { return []; }
};
export const markOffersSeen = (userId: string, ids: string[]) => {
    try {
        const all = Array.from(new Set([...getSeenOffers(userId), ...ids])).slice(-100);
        localStorage.setItem(seenKey(userId), JSON.stringify(all));
    } catch { /* só não lembra */ }
};

// Abrir um parceiro específico quando o motorista vem do aviso do Início.
export const OPEN_PARTNER_KEY = 'cf_abrir_parceiro';

export const PARTNER_CATEGORIES = ['Pneus', 'Peças', 'Combustível', 'Oficina Mecânica', 'Funilaria e Pintura', 'Alimentação', 'Hospedagem', 'Documentação', 'Seguros', 'Outros'];

export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

// Novidades de Parceiros (vitrine nova, aviso no Início, páginas "Seja um parceiro" e "Conferir código"):
// sem role, responde só se já foi liberado para todos (usado nos links mandados a parceiros).
// por enquanto só para admin. Para liberar a todos: VITE_PARCEIROS_V2=on na Vercel.
export const partnersV2Enabled = (role?: string) =>
    (import.meta as any).env?.VITE_PARCEIROS_V2 === 'on' || role === 'admin';
