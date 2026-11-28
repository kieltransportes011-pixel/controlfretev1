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
