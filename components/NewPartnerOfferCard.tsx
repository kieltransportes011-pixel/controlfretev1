import React, { useEffect, useState } from 'react';
import { Handshake, X } from 'lucide-react';
import { supabase } from '../supabase';
import { Partner, PartnerOffer } from '../types';
import { getSeenOffers, isOfferExpired, isRecentOffer, markOffersSeen, NEW_OFFER_DAYS, OPEN_PARTNER_KEY } from '../utils/partners';

export interface NewPartnerOffer { offer: PartnerOffer; partner: Partner }

// Ofertas de parceiros criadas nos últimos dias que este usuário ainda não viu.
// Só leitura: as mesmas tabelas que a tela Parceiros já lê.
export const useNewPartnerOffers = (userId: string, enabled = true) => {
  const [items, setItems] = useState<NewPartnerOffer[]>([]);

  useEffect(() => {
    if (!enabled) { setItems([]); return; }
    let cancelled = false;
    (async () => {
      const since = new Date(Date.now() - NEW_OFFER_DAYS * 86400000).toISOString();
      const { data: offers, error } = await supabase
        .from('partner_offers').select('*').eq('is_active', true).gte('created_at', since)
        .order('created_at', { ascending: false }).limit(10);
      if (cancelled || error || !offers?.length) return;
      const seen = new Set(getSeenOffers(userId));
      const fresh = (offers as PartnerOffer[]).filter(o => !seen.has(o.id) && !isOfferExpired(o.valid_until) && isRecentOffer(o.created_at));
      if (!fresh.length) return;
      const ids = Array.from(new Set(fresh.map(o => o.partner_id)));
      const { data: partners } = await supabase.from('partners').select('*').in('id', ids).eq('is_active', true);
      if (cancelled || !partners) return;
      const byId = new Map((partners as Partner[]).map(p => [p.id, p]));
      setItems(fresh.filter(o => byId.has(o.partner_id)).map(o => ({ offer: o, partner: byId.get(o.partner_id)! })));
    })();
    return () => { cancelled = true; };
  }, [userId, enabled]);

  const dismissAll = () => { markOffersSeen(userId, items.map(i => i.offer.id)); setItems([]); };
  return { items, dismissAll };
};

interface Props { items: NewPartnerOffer[]; onDismiss: () => void; onOpen: () => void }

// Aviso do Início: "Novo parceiro" ou "Novo benefício", um por vez, some depois de visto.
export const NewPartnerOfferCard: React.FC<Props> = ({ items, onDismiss, onOpen }) => {
  if (!items.length) return null;
  const { offer, partner } = items[0];
  const partnerIsNew = isRecentOffer(partner.created_at);
  const open = () => {
    try { sessionStorage.setItem(OPEN_PARTNER_KEY, partner.id); } catch { /* abre a lista */ }
    onOpen();
  };
  const place = [partner.city, partner.state].filter(Boolean).join(' - ');
  return (
    <div data-testid="aviso-parceiro" className="relative p-4 rounded-2xl text-white bg-gradient-to-r from-pink-600 to-rose-500 shadow-lg shadow-pink-500/20">
      <button onClick={onDismiss} aria-label="Fechar" className="absolute top-2.5 right-2.5 p-1 rounded-lg bg-white/10 hover:bg-white/20"><X className="w-4 h-4" /></button>
      <div className="flex items-center gap-3 pr-8">
        {partner.logo_url ? (
          <img src={partner.logo_url} alt={partner.name} className="w-11 h-11 rounded-xl object-cover bg-white shrink-0" />
        ) : (
          <div className="bg-white/20 p-2.5 rounded-xl shrink-0"><Handshake className="w-6 h-6" /></div>
        )}
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-widest opacity-90">
            {partnerIsNew ? 'Novo parceiro' : 'Novo benefício'}{items.length > 1 ? ` · +${items.length - 1}` : ''}
          </p>
          <p className="text-sm font-black leading-tight line-clamp-2">{offer.title}</p>
          <p className="text-[11px] font-bold opacity-90 truncate">{partner.name}{place ? ` · ${place}` : ''}</p>
        </div>
      </div>
      <button onClick={open} className="mt-3 w-full bg-white text-pink-600 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest">Ver benefício</button>
    </div>
  );
};
