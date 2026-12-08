import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../supabase';
import { User, Partner, PartnerOffer, PartnerLead } from '../types';
import { Button } from './Button';
import { Card } from './Card';
import {
    Handshake, ArrowLeft, Loader2, Search, Copy, CheckCircle, Star,
    MessageCircle, Globe, MapPin, Wrench, Fuel, Utensils, Building2,
    FileText, Package, Disc, Tag, Sparkles, ChevronRight, Gift, Clock, Share2, Paintbrush
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
    isOfferExpired, isValidWhatsapp, normalizeWhatsapp, formatWhatsapp, DRIVER_LEAD_STATUS,
    ALL_STATES, matchesState, OPEN_PARTNER_KEY, markOffersSeen, partnersV2Enabled
} from '../utils/partners';

interface PartnersProps {
    user: User;
    onBack: () => void;
}

type PartnersView = 'LIST' | 'DETAIL' | 'MINE';

const STATE_KEY = 'cf_parceiros_estado';
const SIGNUP_URL = 'https://www.controlfrete.com.br/seja-parceiro';
const CHECK_CODE_URL = 'https://www.controlfrete.com.br/conferir-codigo';

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
    'Pneus': Disc,
    'Peças': Package,
    'Combustível': Fuel,
    'Alimentação': Utensils,
    'Hospedagem': Building2,
    'Oficina Mecânica': Wrench,
    'Documentação': FileText,
    'Funilaria e Pintura': Paintbrush,
};

// Fundo da capa quando o parceiro ainda não tem foto.
const CATEGORY_GRADIENTS: Record<string, string> = {
    'Pneus': 'from-slate-800 to-slate-600',
    'Peças': 'from-blue-800 to-blue-600',
    'Combustível': 'from-amber-600 to-orange-500',
    'Alimentação': 'from-red-600 to-orange-500',
    'Hospedagem': 'from-indigo-700 to-violet-600',
    'Oficina Mecânica': 'from-slate-700 to-blue-700',
    'Funilaria e Pintura': 'from-rose-700 to-pink-600',
    'Documentação': 'from-emerald-700 to-teal-600',
};
const getGradient = (category: string) => CATEGORY_GRADIENTS[category] || 'from-brand to-blue-600';

const STATUS_TONES: Record<string, string> = {
    amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
    blue: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
    green: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
    slate: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

const PartnerLogo: React.FC<{ partner: Partner; size: 'sm' | 'md' | 'lg' }> = ({ partner, size }) => {
    const box = size === 'lg' ? 'w-16 h-16 rounded-xl' : size === 'md' ? 'w-12 h-12 rounded-lg' : 'w-10 h-10 rounded-lg';
    const icon = size === 'lg' ? 'w-8 h-8' : size === 'md' ? 'w-6 h-6' : 'w-5 h-5';
    const Icon = getCategoryIcon(partner.category);
    return partner.logo_url ? (
        <img src={partner.logo_url} alt={partner.name} className={`${box} object-cover bg-white border border-slate-200 dark:border-slate-700 shrink-0`} />
    ) : (
        <div className={`${box} bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0`}>
            <Icon className={`${icon} text-slate-400`} />
        </div>
    );
};

const getCategoryIcon = (category: string) => CATEGORY_ICONS[category] || Tag;

export const Partners: React.FC<PartnersProps> = ({ user, onBack }) => {
    const [view, setView] = useState<PartnersView>('LIST');
    const [partners, setPartners] = useState<Partner[]>([]);
    const [offers, setOffers] = useState<PartnerOffer[]>([]);
    const [myLeads, setMyLeads] = useState<PartnerLead[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedPartner, setSelectedPartner] = useState<Partner | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
    const [selectedState, setSelectedState] = useState<string>(() => {
        try { return localStorage.getItem(STATE_KEY) || ALL_STATES; } catch { return ALL_STATES; }
    });
    const [sendingOfferId, setSendingOfferId] = useState<string | null>(null);
    const [codeCopied, setCodeCopied] = useState(false);
    // Janela que pede o WhatsApp antes de registrar o interesse.
    const [phoneRequest, setPhoneRequest] = useState<{ partner: Partner; offer: PartnerOffer } | null>(null);
    const [phoneInput, setPhoneInput] = useState('');
    const [phoneError, setPhoneError] = useState(false);
    const { error: showError, success: showSuccess } = useToast();

    useEffect(() => {
        fetchData();
    }, [user.id]);

    const fetchData = async () => {
        try {
            setLoading(true);
            const [partnersRes, offersRes, leadsRes] = await Promise.all([
                supabase.from('partners').select('*').order('is_featured', { ascending: false }).order('name'),
                supabase.from('partner_offers').select('*').order('created_at', { ascending: false }),
                supabase.from('partner_leads').select('*').eq('user_id', user.id),
            ]);
            if (partnersRes.error) throw partnersRes.error;
            setPartners(partnersRes.data || []);
            setOffers(offersRes.data || []);
            setMyLeads(leadsRes.data || []);
            // Quem abriu a vitrine já viu as ofertas novas: o aviso do Início some.
            markOffersSeen(user.id, (offersRes.data || []).map((o: PartnerOffer) => o.id));
            // Veio do aviso do Início: abre direto o parceiro da oferta.
            const openId = sessionStorage.getItem(OPEN_PARTNER_KEY);
            if (openId) {
                sessionStorage.removeItem(OPEN_PARTNER_KEY);
                const target = (partnersRes.data || []).find((p: Partner) => p.id === openId);
                if (target) { setSelectedPartner(target); setView('DETAIL'); }
            }
        } catch (error) {
            console.error('Error fetching partners:', error);
            showError('Não foi possível carregar os parceiros.');
        } finally {
            setLoading(false);
        }
    };

    const categories = useMemo(() => {
        const set = new Set(partners.map(p => p.category));
        return ['Todos', ...Array.from(set)];
    }, [partners]);

    const getPartnerOffers = (partnerId: string) => offers.filter(o => o.partner_id === partnerId && o.is_active && !isOfferExpired(o.valid_until));

    const states = useMemo(() => {
        const set = new Set(partners.map(p => (p.state || '').toUpperCase()).filter(Boolean));
        return [ALL_STATES, ...Array.from(set).sort()];
    }, [partners]);

    const chooseState = (st: string) => {
        setSelectedState(st);
        try { localStorage.setItem(STATE_KEY, st); } catch { /* só não lembra */ }
    };

    const filteredPartners = useMemo(() => {
        const term = searchTerm.trim().toLowerCase();
        return partners.filter(p => {
            if (selectedCategory !== 'Todos' && p.category !== selectedCategory) return false;
            if (!matchesState(p.state, selectedState)) return false;
            if (term && !p.name.toLowerCase().includes(term) && !(p.city || '').toLowerCase().includes(term)) return false;
            return true;
        });
    }, [partners, selectedCategory, selectedState, searchTerm]);

    // Destaques do topo: parceiros marcados como destaque, com benefício ativo, no estado escolhido.
    const featured = useMemo(
        () => partners.filter(p => p.is_featured && matchesState(p.state, selectedState) && getPartnerOffers(p.id).length > 0),
        [partners, offers, selectedState]
    );

    const myRequests = useMemo(
        () => [...myLeads].sort((a, b) => b.created_at.localeCompare(a.created_at)),
        [myLeads]
    );

    const openPartner = (partner: Partner) => { setSelectedPartner(partner); setView('DETAIL'); window.scrollTo(0, 0); };

    const handleShareSignup = () => {
        const text = `Você tem empresa que atende caminhoneiro? Cadastre seu desconto no Control Frete Parceiros e apareça para os motoristas do app: ${SIGNUP_URL}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    };

    const hasLeadForOffer = (offerId: string) => myLeads.some(l => l.offer_id === offerId);

    const handleCopyCode = async () => {
        if (!user.partner_code) return;
        await navigator.clipboard.writeText(user.partner_code);
        setCodeCopied(true);
        setTimeout(() => setCodeCopied(false), 2000);
    };

    const openPhoneRequest = (partner: Partner, offer: PartnerOffer) => {
        // Sugere o último WhatsApp que a pessoa já informou em outro pedido.
        const lastPhone = [...myLeads].reverse().find(l => l.user_phone)?.user_phone;
        setPhoneInput(lastPhone ? formatWhatsapp(lastPhone) : '');
        setPhoneError(false);
        setPhoneRequest({ partner, offer });
    };

    const handleConfirmPhone = async () => {
        if (!phoneRequest) return;
        if (!isValidWhatsapp(phoneInput)) {
            setPhoneError(true);
            return;
        }
        const { partner, offer } = phoneRequest;
        setPhoneRequest(null);
        await handleSendInterest(partner, offer, normalizeWhatsapp(phoneInput));
    };

    const handleSendInterest = async (partner: Partner, offer: PartnerOffer, phone: string) => {
        setSendingOfferId(offer.id);
        try {
            const { error } = await supabase.from('partner_leads').insert([{
                user_id: user.id,
                partner_id: partner.id,
                offer_id: offer.id,
                user_name: user.name,
                user_phone: phone,
                user_partner_code: user.partner_code,
                status: 'novo',
            }]);
            if (error) throw error;
            setMyLeads(prev => [...prev, {
                id: 'temp', user_id: user.id, partner_id: partner.id, offer_id: offer.id, user_phone: phone,
                status: 'novo', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
            }]);
            showSuccess('Pronto! Vamos te chamar no WhatsApp com o benefício.');
        } catch (error: any) {
            console.error('Error registering lead:', error);
            showError('Erro ao registrar interesse: ' + error.message);
        } finally {
            setSendingOfferId(null);
        }
    };

    const handleTalkToPartner = (partner: Partner) => {
        if (!partner.whatsapp_phone) return;
        const codeSuffix = user.partner_code ? ` (código ${user.partner_code})` : '';
        const checkLine = user.partner_code && partnersV2Enabled() ? `\n\nConfira meu código: ${CHECK_CODE_URL}?c=${user.partner_code}` : '';
        const message = `Olá! Sou usuário do Control Frete${codeSuffix} e gostaria de utilizar o benefício oferecido pelo Control Frete Parceiros.${checkLine}`;
        window.open(`https://wa.me/${partner.whatsapp_phone}?text=${encodeURIComponent(message)}`, '_blank');
    };

    const tabButton = (id: 'LIST' | 'MINE', label: React.ReactNode) => (
        <button
            onClick={() => setView(id)}
            className={`flex-1 py-2 rounded-lg text-xs font-black uppercase tracking-wide transition-colors ${(view === id || (id === 'LIST' && view === 'DETAIL'))
                ? 'bg-white dark:bg-slate-700 text-brand dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400'}`}
        >
            {label}
        </button>
    );

    return (
        <div className="space-y-5 pb-24">
            <header className="flex items-center gap-4">
                <Button variant="ghost" onClick={() => view === 'DETAIL' ? setView('LIST') : onBack()} className="p-2">
                    <ArrowLeft className="w-6 h-6" />
                </Button>
                <div>
                    <h1 className="text-2xl font-bold text-base-text dark:text-white">Control Frete Parceiros</h1>
                    <p className="text-slate-500 dark:text-slate-400 text-sm">
                        Benefícios e condições especiais para quem trabalha com transporte.
                    </p>
                </div>
            </header>

            {view !== 'DETAIL' && (
                <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800/60 rounded-xl" data-testid="abas-parceiros">
                    {tabButton('LIST', 'Parceiros')}
                    {tabButton('MINE', <>Meus benefícios{myLeads.length > 0 ? ` (${myLeads.length})` : ''}</>)}
                </div>
            )}

            {view === 'LIST' && (
                <div className="space-y-5">
                    {loading ? (
                        <div className="flex justify-center p-8">
                            <Loader2 className="w-8 h-8 animate-spin text-brand" />
                        </div>
                    ) : (
                        <>
                            {featured.length > 0 && (
                                <div data-testid="destaques">
                                    <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-[0.12em] mb-2 flex items-center gap-1.5">
                                        <Star className="w-3.5 h-3.5 text-amber-500 fill-current" /> Destaques
                                    </h3>
                                    <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 [scrollbar-width:none]">
                                        {featured.map(partner => {
                                            const offer = getPartnerOffers(partner.id)[0];
                                            return (
                                                <button
                                                    key={partner.id}
                                                    onClick={() => openPartner(partner)}
                                                    className={`relative snap-start shrink-0 w-[85%] sm:w-80 h-44 rounded-2xl overflow-hidden text-left text-white bg-gradient-to-br ${getGradient(partner.category)}`}
                                                >
                                                    {partner.cover_image_url && (
                                                        <img src={partner.cover_image_url} alt="" className="absolute inset-0 w-full h-full object-cover" />
                                                    )}
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                                                    <div className="relative h-full flex flex-col justify-end p-4 gap-2">
                                                        <div className="flex items-center gap-2">
                                                            <PartnerLogo partner={partner} size="sm" />
                                                            <div className="min-w-0">
                                                                <p className="font-black text-sm truncate">{partner.name}</p>
                                                                <p className="text-[10px] font-bold uppercase tracking-wide opacity-80 truncate">
                                                                    {partner.category}{partner.city || partner.state ? ` · ${[partner.city, partner.state].filter(Boolean).join(' - ')}` : ''}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <p className="text-base font-black leading-tight line-clamp-2">{offer.title}</p>
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div className="flex gap-2">
                                <div className="relative flex-1">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                    <input
                                        type="text"
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        placeholder="Buscar parceiro ou cidade..."
                                        className="w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                    />
                                </div>
                                {states.length > 1 && (
                                    <label className="relative shrink-0 flex items-center gap-1.5 pl-3 pr-2 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-white">
                                        <MapPin className="w-4 h-4 text-brand" />
                                        <select
                                            value={selectedState}
                                            onChange={e => chooseState(e.target.value)}
                                            aria-label="Estado"
                                            data-testid="filtro-estado"
                                            className="bg-transparent outline-none pr-1 py-3 appearance-none cursor-pointer"
                                        >
                                            {states.map(st => <option key={st} value={st}>{st === ALL_STATES ? 'Brasil' : st}</option>)}
                                        </select>
                                    </label>
                                )}
                            </div>

                            {categories.length > 2 && (
                                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none]">
                                    {categories.map(cat => (
                                        <button
                                            key={cat}
                                            onClick={() => setSelectedCategory(cat)}
                                            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wide transition-colors ${selectedCategory === cat
                                                ? 'bg-brand text-white'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                                }`}
                                        >
                                            {cat}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {filteredPartners.length === 0 ? (
                                <div className="text-center py-10 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                                    <Handshake className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                                    <p className="text-slate-500 font-medium">
                                        {partners.length === 0 ? 'Os primeiros parceiros estão chegando.' : 'Nenhum parceiro encontrado.'}
                                    </p>
                                    {selectedState !== ALL_STATES && partners.length > 0 && (
                                        <button onClick={() => chooseState(ALL_STATES)} className="mt-2 text-xs font-black uppercase tracking-wide text-brand">Ver o Brasil todo</button>
                                    )}
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {filteredPartners.map(partner => {
                                        const partnerOffers = getPartnerOffers(partner.id);
                                        const mainOffer = partnerOffers[0];
                                        return (
                                            <Card
                                                key={partner.id}
                                                className="p-4 hover:shadow-md transition-shadow cursor-pointer border border-slate-200 dark:border-slate-800"
                                                onClick={() => openPartner(partner)}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <PartnerLogo partner={partner} size="md" />
                                                    <div className="min-w-0 flex-1">
                                                        <h4 className="font-bold text-base-text dark:text-white truncate flex items-center gap-1.5">
                                                            {partner.name}
                                                            {partner.is_featured && <Star className="w-3.5 h-3.5 text-amber-500 fill-current shrink-0" />}
                                                        </h4>
                                                        <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wide truncate">
                                                            {partner.category}
                                                            {partner.city || partner.state ? ` · ${[partner.city, partner.state].filter(Boolean).join(' - ')}` : ' · Todo o Brasil'}
                                                        </p>
                                                    </div>
                                                    <ChevronRight className="w-5 h-5 text-slate-300 shrink-0" />
                                                </div>
                                                {mainOffer ? (
                                                    <div className="mt-3 flex items-center gap-2 p-2.5 rounded-xl bg-brand/5 dark:bg-brand/10">
                                                        <Sparkles className="w-4 h-4 text-brand dark:text-brand-300 shrink-0" />
                                                        <p className="text-sm text-slate-700 dark:text-slate-200 font-bold line-clamp-1 flex-1">{mainOffer.title}</p>
                                                        {partnerOffers.length > 1 && (
                                                            <span className="text-[10px] font-black text-brand dark:text-brand-300 shrink-0">+{partnerOffers.length - 1}</span>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <p className="mt-3 text-xs text-slate-400">Benefício novo em breve.</p>
                                                )}
                                            </Card>
                                        );
                                    })}
                                </div>
                            )}

                            {user.partner_code && (
                                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                    <div className="w-9 h-9 rounded-full bg-pink-100 dark:bg-pink-900/30 flex items-center justify-center shrink-0">
                                        <Handshake className="w-4 h-4 text-pink-500" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Seu código: mostre ao parceiro</p>
                                        <p className="text-base text-slate-800 dark:text-white font-mono font-bold tracking-wider">{user.partner_code}</p>
                                    </div>
                                    <button onClick={handleCopyCode} className="p-2 text-slate-400 hover:text-brand transition-colors shrink-0" title="Copiar código">
                                        {codeCopied ? <CheckCircle className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                                    </button>
                                </div>
                            )}

                            <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center gap-3">
                                <div className="flex-1">
                                    <p className="text-sm font-black text-slate-800 dark:text-white">Conhece uma empresa que atende caminhoneiro?</p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Oficina, borracharia, posto ou restaurante. Mande o convite para virar parceiro.</p>
                                </div>
                                <button onClick={handleShareSignup} className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-green-600 text-white text-[11px] font-black uppercase tracking-wide">
                                    <Share2 className="w-3.5 h-3.5" /> Indicar
                                </button>
                            </div>
                        </>
                    )}
                </div>
            )}

            {view === 'MINE' && (
                <div className="space-y-3" data-testid="meus-beneficios">
                    {loading ? (
                        <div className="flex justify-center p-8"><Loader2 className="w-8 h-8 animate-spin text-brand" /></div>
                    ) : myRequests.length === 0 ? (
                        <div className="text-center py-12 px-6 bg-slate-50 dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                            <Gift className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                            <p className="text-slate-600 dark:text-slate-300 font-bold">Você ainda não pediu nenhum benefício.</p>
                            <p className="text-xs text-slate-500 mt-1">Escolha um parceiro e toque em "Quero esse Benefício".</p>
                            <button onClick={() => setView('LIST')} className="mt-4 px-4 py-2 rounded-lg bg-brand text-white text-xs font-black uppercase tracking-wide">Ver parceiros</button>
                        </div>
                    ) : (
                        myRequests.map(lead => {
                            const partner = partners.find(p => p.id === lead.partner_id);
                            const offer = offers.find(o => o.id === lead.offer_id);
                            const st = DRIVER_LEAD_STATUS[lead.status] || DRIVER_LEAD_STATUS.novo;
                            return (
                                <Card key={lead.id} className="p-4 space-y-3">
                                    <div className="flex items-start gap-3">
                                        {partner ? <PartnerLogo partner={partner} size="sm" /> : (
                                            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0"><Handshake className="w-5 h-5 text-slate-400" /></div>
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <p className="font-bold text-base-text dark:text-white leading-tight">{offer?.title || 'Benefício'}</p>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{partner?.name || 'Parceiro'}</p>
                                        </div>
                                        <span className={`text-[10px] font-black uppercase tracking-wide px-2 py-1 rounded-full shrink-0 ${STATUS_TONES[st.tone]}`}>{st.label}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                        <Clock className="w-3.5 h-3.5 shrink-0" />
                                        <span>Pedido em {new Date(lead.created_at).toLocaleDateString('pt-BR')}. {st.hint}</span>
                                    </div>
                                    {partner && (
                                        <div className="flex gap-2">
                                            <Button variant="ghost" onClick={() => openPartner(partner)} className="flex-1 !py-2 text-xs">Ver parceiro</Button>
                                            {partner.whatsapp_phone && lead.status !== 'descartado' && (
                                                <Button onClick={() => handleTalkToPartner(partner)} className="flex-1 !py-2 text-xs">
                                                    <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </Card>
                            );
                        })
                    )}
                </div>
            )}

            {view === 'DETAIL' && selectedPartner && (
                <div className="space-y-6">
                    <Card className="!p-0 overflow-hidden">
                        <div className={`relative h-32 sm:h-44 bg-gradient-to-br ${getGradient(selectedPartner.category)}`}>
                            {selectedPartner.cover_image_url && (
                                <img src={selectedPartner.cover_image_url} alt="" className="absolute inset-0 w-full h-full object-cover" />
                            )}
                            {selectedPartner.is_featured && (
                                <span className="absolute top-3 right-3 text-[9px] font-bold uppercase tracking-wide bg-amber-100 text-amber-700 px-2 py-1 rounded-full inline-flex items-center gap-1">
                                    <Star className="w-3 h-3 fill-current" /> Destaque
                                </span>
                            )}
                        </div>
                        <div className="px-5 pb-5">
                            <div className="relative -mt-8 mb-3 inline-block rounded-xl ring-4 ring-white dark:ring-slate-900 bg-white dark:bg-slate-900">
                                <PartnerLogo partner={selectedPartner} size="lg" />
                            </div>
                            <h2 className="text-xl font-bold text-base-text dark:text-white leading-tight">{selectedPartner.name}</h2>
                            <span className="text-xs text-slate-400 uppercase font-bold tracking-wide">{selectedPartner.category}</span>
                            <div className="h-3" />

                            {selectedPartner.description && (
                                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4">{selectedPartner.description}</p>
                            )}

                            <div className="flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400 mb-4">
                                <span className="flex items-center gap-1">
                                    <MapPin className="w-3.5 h-3.5" />
                                    {selectedPartner.city || selectedPartner.state
                                        ? [selectedPartner.city, selectedPartner.state].filter(Boolean).join(' - ')
                                        : 'Atende todo o Brasil'}
                                </span>
                                {selectedPartner.website_url && (
                                    <a href={selectedPartner.website_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-brand hover:underline">
                                        <Globe className="w-3.5 h-3.5" /> Site do parceiro
                                    </a>
                                )}
                            </div>

                            {selectedPartner.whatsapp_phone && (
                                <Button fullWidth variant="ghost" onClick={() => handleTalkToPartner(selectedPartner)} className="!py-2.5 border border-slate-200 dark:border-slate-700">
                                    <MessageCircle className="w-4 h-4 mr-2 text-green-600" />
                                    Falar com o Parceiro
                                </Button>
                            )}
                        </div>
                    </Card>

                    <div>
                        <h3 className="text-lg font-bold text-base-text dark:text-white mb-3">Benefícios</h3>
                        {getPartnerOffers(selectedPartner.id).length === 0 ? (
                            <div className="text-center py-8 bg-slate-50 dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                                <p className="text-slate-500 text-sm">Nenhum benefício ativo no momento.</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {getPartnerOffers(selectedPartner.id).map(offer => {
                                    const alreadySent = hasLeadForOffer(offer.id);
                                    return (
                                        <Card key={offer.id} className="p-4 space-y-3">
                                            <div>
                                                <h4 className="font-bold text-base-text dark:text-white">{offer.title}</h4>
                                                {offer.description && (
                                                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{offer.description}</p>
                                                )}
                                                {offer.rules && (
                                                    <p className="text-xs text-slate-400 mt-2 whitespace-pre-wrap">{offer.rules}</p>
                                                )}
                                                {offer.valid_until && (
                                                    <p className="text-xs text-slate-400 mt-1">
                                                        Válido até {new Date(offer.valid_until + 'T00:00:00').toLocaleDateString('pt-BR')}
                                                    </p>
                                                )}
                                            </div>
                                            <Button
                                                fullWidth
                                                variant={alreadySent ? 'success' : 'primary'}
                                                disabled={alreadySent || sendingOfferId === offer.id}
                                                onClick={() => openPhoneRequest(selectedPartner, offer)}
                                                className="!py-2.5"
                                            >
                                                {sendingOfferId === offer.id ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : alreadySent ? (
                                                    <><CheckCircle className="w-4 h-4 mr-2" /> Pedido enviado</>
                                                ) : (
                                                    'Quero esse Benefício'
                                                )}
                                            </Button>
                                        </Card>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {phoneRequest && (
                <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onClick={() => setPhoneRequest(null)}>
                    <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-2xl p-5 space-y-4 shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center shrink-0">
                                <MessageCircle className="w-5 h-5 text-green-600" />
                            </div>
                            <div>
                                <h3 className="font-bold text-base-text dark:text-white">Qual é o seu WhatsApp?</h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400">Para a equipe Control Frete te chamar com o benefício.</p>
                            </div>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 rounded-xl p-3">
                            <span className="font-bold text-slate-700 dark:text-slate-200">{phoneRequest.offer.title}</span>
                            <span> • {phoneRequest.partner.name}</span>
                        </div>
                        <input
                            type="tel"
                            inputMode="tel"
                            autoFocus
                            value={phoneInput}
                            onChange={e => { setPhoneInput(e.target.value); setPhoneError(false); }}
                            onKeyDown={e => { if (e.key === 'Enter') handleConfirmPhone(); }}
                            placeholder="(11) 99999-8888"
                            className={`w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 rounded-xl border outline-none focus:border-brand dark:text-white text-base ${phoneError ? 'border-red-400' : 'border-slate-200 dark:border-slate-700'}`}
                        />
                        {phoneError && (
                            <p className="text-xs text-red-500 -mt-2">Digite o WhatsApp com DDD. Ex: (11) 99999-8888</p>
                        )}
                        <div className="flex gap-2">
                            <Button variant="ghost" onClick={() => setPhoneRequest(null)} className="flex-1 !py-2.5">Cancelar</Button>
                            <Button onClick={handleConfirmPhone} className="flex-1 !py-2.5">Enviar</Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
