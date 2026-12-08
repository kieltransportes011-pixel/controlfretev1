// Natal 2026: logo com gorrinho de Natal até 31/12 às 23:59 (horário de Brasília).
// Em 01/01/2027 00:00 tudo volta sozinho para a logo normal, sem nova publicação.
// As imagens de Natal são as mesmas da logo normal com "-natal" no nome (pasta public/).
export const CHRISTMAS_LOGO_END = new Date('2027-01-01T00:00:00-03:00').getTime();

export const isChristmasLogoActive = (now: number = Date.now()) => now < CHRISTMAS_LOGO_END;

/** Troca "/logo-symbol.png" por "/logo-symbol-natal.png" enquanto o Natal estiver valendo. */
export const brandLogo = (path: '/logo-official.png' | '/logo-symbol.png' | '/logo.png', now: number = Date.now()) =>
    isChristmasLogoActive(now) ? path.replace('.png', '-natal.png') : path;

/** Ícone da aba do navegador: usa o de Natal até o fim do Natal. */
export const applyChristmasFavicon = (now: number = Date.now()) => {
    if (!isChristmasLogoActive(now) || typeof document === 'undefined') return;
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((link) => {
        link.href = brandLogo('/logo.png', now);
    });
};
