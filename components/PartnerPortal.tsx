import React, { useEffect, useMemo, useState } from 'react';
import {
    BarChart3, CheckCircle, Clock, Handshake, Home, Loader2, LogOut, MessageCircle, Search, Sparkles, Tag, Users, X, XCircle
} from 'lucide-react';
import { supabase } from '../supabase';
import { Partner, PartnerLead, PartnerOffer, User } from '../types';
import { formatWhatsapp, isOfferExpired, normalizeWhatsapp, partnersV2Enabled } from '../utils/partners';
import { brandLogo } from '../utils/christmasLogo';

// Portal do Parceiro (/parceiro): o parceiro entra e vê só os pedidos da empresa dele.
// Admin entra em qualquer parceiro (escolhe no topo) para testar e acompanhar.

type Tab = 'inicio' | 'pedidos' | 'conferir' | 'ofertas';
type Filter = 'todos' | 'novo' | 'contatado' | 'convertido' | 'descartado';

const STATUS: Record<string, { label: string; tone: string }> = {
    novo: { label: 'Novo', tone: 'bg-amber-100 text-amber-700' },
    contatado: { label: 'Em conversa', tone: 'bg-blue-100 text-blue-700' },
    convertido: { label: 'Virou cliente', tone: 'bg-green-100 text-green-700' },
    descartado: { label: 'Não fechou', tone: 'bg-slate-100 text-slate-500' },
};

const monthStart = (offset = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + offset, 1).toISOString(); };
const whenLabel = (iso: string) => {
    const d = new Date(iso); const today = new Date();
    const y = new Date(); y.setDate(today.getDate() - 1);
    const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === today.toDateString()) return `Hoje, ${hm}`;
    if (d.toDateString() === y.toDateString()) return `Ontem, ${hm}`;
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};
const field = 'mt-1 w-full px-4 py-3 rounded-xl border border-slate-200 outline-none focus:border-brand text-base text-slate-800';

// ---------- Entrar / criar senha ----------
const PortalLogin: React.FC = () => {
    const [mode, setMode] = useState<'entrar' | 'criar'>('entrar');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setMsg(null);
        if (!email.includes('@') || password.length < 6) { setMsg({ ok: false, text: 'Digite o e-mail e uma senha com pelo menos 6 caracteres.' }); return; }
        setBusy(true);
        if (mode === 'entrar') {
            const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
            if (error) setMsg({ ok: false, text: 'E-mail ou senha incorretos.' });
        } else {
            const { data, error } = await supabase.auth.signUp({
                email: email.trim().toLowerCase(), password,
                options: { emailRedirectTo: `${window.location.origin}/parceiro`, data: { name: name.trim() || 'Parceiro' } },
            });
            if (error) setMsg({ ok: false, text: 'Não foi possível criar o acesso. Confira o e-mail ou tente entrar.' });
            else if (!data.session) setMsg({ ok: true, text: 'Enviamos um link para o seu e-mail. Confirme e depois entre aqui.' });
        }
        setBusy(false);
    };

    return (
        <div className="min-h-screen bg-[#0B1F33] text-white px-6 pt-10 pb-10">
            <div className="max-w-md mx-auto">
                <a href="/" className="flex items-center gap-2"><img src={brandLogo('/logo-symbol.png')} className="h-8" alt="" /><span className="font-black">Control Frete</span></a>
                <div className="mt-10 flex items-center gap-2 text-pink-300 text-[11px] font-black uppercase tracking-widest"><Handshake className="w-4 h-4" />Portal do Parceiro</div>
                <h1 className="text-3xl font-black mt-2 leading-tight">Seus clientes do Control Frete em um só lugar.</h1>
                <form onSubmit={submit} className="bg-white rounded-2xl p-5 mt-8 space-y-3 text-slate-800" data-testid="portal-login">
                    {mode === 'criar' && (
                        <label className="block text-xs font-bold text-slate-600">Seu nome<input className={field} value={name} onChange={e => setName(e.target.value)} maxLength={120} /></label>
                    )}
                    <label className="block text-xs font-bold text-slate-600">E-mail<input type="email" className={field} value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
                    <label className="block text-xs font-bold text-slate-600">Senha<input type="password" className={field} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} /></label>
                    {msg && <p className={`text-sm rounded-xl p-3 ${msg.ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>{msg.text}</p>}
                    <button disabled={busy} className="w-full py-3.5 rounded-xl bg-brand text-white font-black uppercase text-sm flex justify-center disabled:opacity-60">
                        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : mode === 'entrar' ? 'Entrar' : 'Criar minha senha'}
                    </button>
                    <button type="button" onClick={() => { setMode(mode === 'entrar' ? 'criar' : 'entrar'); setMsg(null); }} className="w-full text-xs font-bold text-brand">
                        {mode === 'entrar' ? 'Primeiro acesso? Criar minha senha' : 'Já tenho senha. Entrar'}
                    </button>
                    <p className="text-[11px] text-center text-slate-400">Use o e-mail que você passou para a equipe Control Frete.</p>
                </form>
            </div>
        </div>
    );
};

const Notice: React.FC<{ title: string; text: string }> = ({ title, text }) => (
    <div className="min-h-screen bg-[#0B1F33] text-white px-6 pt-10">
        <div className="max-w-md mx-auto">
            <div className="flex items-center gap-2"><img src={brandLogo('/logo-symbol.png')} className="h-8" alt="" /><span className="font-black">Portal do Parceiro</span></div>
            <div className="bg-white rounded-2xl p-6 mt-10 text-slate-800 text-center">
                <Handshake className="w-10 h-10 text-pink-500 mx-auto" />
                <p className="font-black text-lg mt-3">{title}</p>
                <p className="text-sm text-slate-500 mt-2">{text}</p>
                <button onClick={async () => { await supabase.auth.signOut(); window.location.href = '/parceiro'; }} className="mt-5 text-xs font-black uppercase text-brand">Sair</button>
            </div>
        </div>
    </div>
);

// ---------- Portal ----------
export const PartnerPortal: React.FC<{ user: User | null }> = ({ user }) => {
    const isAdmin = user?.role === 'admin';
    const [partnerIds, setPartnerIds] = useState<string[] | null>(null);
    const [partners, setPartners] = useState<Partner[]>([]);
    const [partnerId, setPartnerId] = useState<string>(() => new URLSearchParams(window.location.search).get('p') || '');
    const [leads, setLeads] = useState<PartnerLead[]>([]);
    const [offers, setOffers] = useState<PartnerOffer[]>([]);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<Tab>('inicio');
    const [filter, setFilter] = useState<Filter>('todos');
    const [openLead, setOpenLead] = useState<PartnerLead | null>(null);
    const [saving, setSaving] = useState(false);
    const [code, setCode] = useState('');
    const [check, setCheck] = useState<{ valid: boolean; display_name?: string } | null>(null);
    const [registered, setRegistered] = useState(false);
    const [checking, setChecking] = useState(false);

    // Quais parceiros este login pode ver.
    useEffect(() => {
        if (!user) return;
        (async () => {
            if (isAdmin) {
                const { data } = await supabase.from('partners').select('*').order('name');
                const list = (data || []) as Partner[];
                setPartners(list);
                setPartnerIds(list.map(p => p.id));
                setPartnerId(prev => prev || list[0]?.id || '');
                return;
            }
            if (!partnersV2Enabled(user.role)) { setPartnerIds([]); return; }
            const { data } = await supabase.rpc('claim_partner_access');
            const ids = ((data || []) as any[]).map(r => (typeof r === 'string' ? r : r.claim_partner_access));
            setPartnerIds(ids);
            if (ids.length) {
                const { data: ps } = await supabase.from('partners').select('*').in('id', ids);
                setPartners((ps || []) as Partner[]);
                setPartnerId(prev => (prev && ids.includes(prev) ? prev : ids[0]));
            }
        })();
    }, [user?.id]);

    const loadPartnerData = async (id: string) => {
        setLoading(true);
        const [l, o] = await Promise.all([
            supabase.from('partner_leads').select('*').eq('partner_id', id).order('created_at', { ascending: false }).limit(500),
            supabase.from('partner_offers').select('*').eq('partner_id', id).order('created_at', { ascending: false }),
        ]);
        setLeads((l.data || []) as PartnerLead[]);
        setOffers((o.data || []) as PartnerOffer[]);
        setLoading(false);
    };
    useEffect(() => { if (partnerId) loadPartnerData(partnerId); }, [partnerId]);

    const partner = partners.find(p => p.id === partnerId);
    const offerTitle = (id?: string) => offers.find(o => o.id === id)?.title || 'Benefício';

    const stats = useMemo(() => {
        const cur = leads.filter(l => l.created_at >= monthStart(0));
        const prev = leads.filter(l => l.created_at >= monthStart(-1) && l.created_at < monthStart(0));
        const won = (arr: PartnerLead[]) => arr.filter(l => l.status === 'convertido').length;
        return {
            month: cur.length, won: won(cur), conv: cur.length ? Math.round((won(cur) / cur.length) * 100) : 0,
            open: leads.filter(l => l.status === 'novo').length, prev: prev.length, prevWon: won(prev),
        };
    }, [leads]);

    if (!user) return <PortalLogin />;
    if (partnerIds === null) return <div className="min-h-screen bg-[#0B1F33] flex items-center justify-center"><Loader2 className="w-8 h-8 text-white animate-spin" /></div>;
    if (!isAdmin && !partnersV2Enabled(user.role)) return <Notice title="Portal em breve" text="O Portal do Parceiro ainda está sendo preparado. Avisaremos pelo WhatsApp quando liberar." />;
    if (!partnerIds.length) return <Notice title="Acesso ainda não liberado" text={`Não encontramos um convite para ${user.email}. Fale com a equipe Control Frete para liberar o seu acesso.`} />;

    const setStatus = async (lead: PartnerLead, status: string) => {
        setSaving(true);
        const { error } = await supabase.rpc('partner_set_lead_status', { p_lead_id: lead.id, p_status: status });
        setSaving(false);
        if (error) { alert('Não foi possível salvar. Tente de novo.'); return; }
        setLeads(ls => ls.map(l => (l.id === lead.id ? { ...l, status: status as PartnerLead['status'] } : l)));
        setOpenLead(null);
    };

    const callDriver = (lead: PartnerLead) => {
        if (!lead.user_phone) return;
        const first = (lead.user_name || '').split(' ')[0];
        const msg = `Olá${first ? ', ' + first : ''}! Aqui é da ${partner?.name || 'parceira do Control Frete'}. Vi que você pediu o benefício "${offerTitle(lead.offer_id)}" pelo Control Frete. Como posso ajudar?`;
        window.open(`https://wa.me/${normalizeWhatsapp(lead.user_phone)}?text=${encodeURIComponent(msg)}`, '_blank');
        if (lead.status === 'novo') setStatus(lead, 'contatado');
    };

    const formatCode = (raw: string) => { const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^CF/, '').slice(0, 5); return c ? `CF-${c}` : ''; };
    const doCheck = async () => {
        setChecking(true); setRegistered(false); setCheck(null);
        const { data } = await supabase.rpc('check_partner_code', { p_code: code });
        setCheck({ valid: !!data?.valid, display_name: data?.display_name });
        setChecking(false);
    };
    const doRegister = async () => {
        setChecking(true);
        const { data, error } = await supabase.rpc('partner_register_code', { p_partner_id: partnerId, p_code: code });
        setChecking(false);
        if (error || !data?.ok) { alert('Não foi possível registrar. Tente de novo.'); return; }
        setRegistered(true);
        loadPartnerData(partnerId);
    };

    const LeadRow: React.FC<{ l: PartnerLead }> = ({ l }) => {
        const st = STATUS[l.status] || STATUS.novo;
        return (
            <button onClick={() => setOpenLead(l)} className="w-full text-left bg-white rounded-2xl p-4 border border-slate-100 shadow-sm">
                <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center font-black text-slate-500 shrink-0">{(l.user_name || '?')[0].toUpperCase()}</div>
                    <div className="flex-1 min-w-0">
                        <p className="font-black text-slate-800 truncate">{l.user_name || 'Motorista'} <span className="font-mono text-xs text-slate-400">{l.user_partner_code}</span></p>
                        <p className="text-xs text-slate-500 truncate">{offerTitle(l.offer_id)}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1"><Clock className="w-3 h-3" />{whenLabel(l.created_at)}</p>
                    </div>
                    <span className={`text-[10px] font-black uppercase px-2 py-1 rounded-full shrink-0 ${st.tone}`}>{st.label}</span>
                </div>
                {l.status === 'novo' && l.user_phone && (
                    <span onClick={e => { e.stopPropagation(); callDriver(l); }} className="mt-3 w-full py-2.5 rounded-xl bg-green-600 text-white text-xs font-black uppercase tracking-wide flex items-center justify-center gap-2">
                        <MessageCircle className="w-4 h-4" />Chamar {formatWhatsapp(l.user_phone)}
                    </span>
                )}
            </button>
        );
    };

    const filtered = filter === 'todos' ? leads : leads.filter(l => l.status === filter);
    const counts = (s: string) => leads.filter(l => l.status === s).length;
    const monthName = new Date().toLocaleDateString('pt-BR', { month: 'long' });
    const prevMonthName = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });

    return (
        <div className="min-h-screen bg-[#F5F7FA] pb-24" data-testid="portal">
            <header className="bg-[#0B1F33] text-white px-5 pt-5 pb-7">
                <div className="max-w-2xl mx-auto">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2"><img src={brandLogo('/logo-symbol.png')} className="h-7" alt="" /><span className="font-black text-sm">Portal do Parceiro</span></div>
                        <button onClick={async () => { await supabase.auth.signOut(); window.location.href = '/parceiro'; }} aria-label="Sair"><LogOut className="w-5 h-5 opacity-70" /></button>
                    </div>
                    {isAdmin && partners.length > 1 && (
                        <div className="mt-4 flex items-center gap-2 text-[11px] bg-white/10 rounded-lg px-3 py-2">
                            <span className="font-black uppercase tracking-wide text-amber-300 shrink-0">Admin: ver como</span>
                            <select value={partnerId} onChange={e => setPartnerId(e.target.value)} className="flex-1 bg-transparent font-bold outline-none [&>option]:text-slate-800">
                                {partners.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                        </div>
                    )}
                    <div className="flex items-center gap-3 mt-5">
                        {partner?.logo_url
                            ? <img src={partner.logo_url} alt="" className="w-12 h-12 rounded-xl object-cover bg-white" />
                            : <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center"><Tag className="w-6 h-6" /></div>}
                        <div><p className="font-black text-lg leading-tight">{partner?.name}</p><p className="text-xs text-slate-300">{partner?.category}</p></div>
                    </div>
                </div>
            </header>

            <main className="px-4 -mt-3 space-y-4 max-w-2xl mx-auto">
                {loading ? <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 text-brand animate-spin" /></div> : (<>
                    {tab === 'inicio' && (<>
                        <div className="grid grid-cols-3 gap-3">
                            {[[`Pedidos em ${monthName}`, stats.month, 'text-slate-800'], ['Viraram cliente', stats.won, 'text-green-600'], ['Conversão', `${stats.conv}%`, 'text-brand']].map(([t, v, c]) => (
                                <div key={t as string} className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-sm"><p className="text-[10px] font-black uppercase tracking-wide text-slate-400 leading-tight first-letter:uppercase">{t}</p><p className={`text-3xl font-black mt-1 ${c}`}>{v}</p></div>
                            ))}
                        </div>
                        <div className="flex items-center justify-between pt-1">
                            <h3 className="text-xs font-black uppercase tracking-widest text-slate-700">Novos pedidos ({stats.open})</h3>
                            <button onClick={() => { setTab('pedidos'); setFilter('todos'); }} className="text-xs font-black text-brand">Ver todos</button>
                        </div>
                        {stats.open === 0
                            ? <p className="text-sm text-slate-500 bg-white rounded-2xl p-5 text-center border border-slate-100">Nenhum pedido novo agora. Quando um motorista pedir o seu benefício, ele aparece aqui.</p>
                            : leads.filter(l => l.status === 'novo').slice(0, 5).map(l => <LeadRow key={l.id} l={l} />)}
                        <div className="bg-white rounded-2xl p-4 border border-slate-100 flex items-center gap-3">
                            <BarChart3 className="w-8 h-8 text-brand shrink-0" />
                            <p className="text-xs text-slate-600">Em {prevMonthName} foram <b>{stats.prev} {stats.prev === 1 ? 'pedido' : 'pedidos'}</b> e <b>{stats.prevWon} {stats.prevWon === 1 ? 'cliente' : 'clientes'}</b>.</p>
                        </div>
                    </>)}

                    {tab === 'pedidos' && (<>
                        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                            {([['todos', `Todos (${leads.length})`], ['novo', `Novos (${counts('novo')})`], ['contatado', `Em conversa (${counts('contatado')})`], ['convertido', `Clientes (${counts('convertido')})`], ['descartado', `Não fechou (${counts('descartado')})`]] as [Filter, string][]).map(([k, t]) => (
                                <button key={k} onClick={() => setFilter(k)} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold ${filter === k ? 'bg-brand text-white' : 'bg-white text-slate-500 border border-slate-200'}`}>{t}</button>
                            ))}
                        </div>
                        {filtered.length === 0
                            ? <p className="text-sm text-slate-500 bg-white rounded-2xl p-5 text-center border border-slate-100">Nenhum pedido aqui.</p>
                            : filtered.map(l => <LeadRow key={l.id} l={l} />)}
                    </>)}

                    {tab === 'conferir' && (<>
                        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm space-y-3">
                            <p className="text-xs font-bold text-slate-600">Código que o motorista mostrou</p>
                            <input value={code} onChange={e => { setCode(formatCode(e.target.value)); setCheck(null); setRegistered(false); }} placeholder="CF-XXXXX" autoCapitalize="characters"
                                className="w-full px-4 py-4 rounded-xl border border-slate-200 outline-none focus:border-brand text-2xl font-mono font-black tracking-[0.2em] text-center text-slate-800" />
                            <button onClick={doCheck} disabled={!/^CF-[A-Z0-9]{5}$/.test(code) || checking} className="w-full py-3.5 rounded-xl bg-brand text-white font-black uppercase text-sm flex justify-center gap-2 disabled:opacity-50">
                                {checking ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Search className="w-4 h-4" />Conferir</>}
                            </button>
                        </div>
                        {check?.valid && (
                            <div className="bg-green-50 border border-green-200 rounded-2xl p-5 text-center">
                                <CheckCircle className="w-10 h-10 text-green-600 mx-auto" />
                                <p className="font-black text-green-800 mt-2">Código válido{check.display_name ? `: ${check.display_name}` : ''}</p>
                                {registered
                                    ? <p className="text-sm font-bold text-green-700 mt-2">Registrado! Já entrou nos seus resultados.</p>
                                    : <>
                                        <p className="text-xs text-green-700 mt-1">Fechou o serviço? Registre e ele entra nos seus resultados.</p>
                                        <button onClick={doRegister} disabled={checking} className="mt-3 w-full py-3 rounded-xl bg-green-600 text-white text-xs font-black uppercase disabled:opacity-60">Registrar: virou cliente</button>
                                    </>}
                            </div>
                        )}
                        {check && !check.valid && (
                            <div className="bg-red-50 border border-red-200 rounded-2xl p-5 text-center"><XCircle className="w-10 h-10 text-red-500 mx-auto" /><p className="font-black text-red-700 mt-2">Código não encontrado</p><p className="text-xs text-red-600 mt-1">Peça para o motorista mostrar o código de novo no app.</p></div>
                        )}
                    </>)}

                    {tab === 'ofertas' && (<>
                        {offers.length === 0 && <p className="text-sm text-slate-500 bg-white rounded-2xl p-5 text-center border border-slate-100">Nenhum benefício cadastrado ainda.</p>}
                        {offers.map(o => {
                            const live = o.is_active && !isOfferExpired(o.valid_until);
                            return (
                                <div key={o.id} className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm">
                                    <div className="flex items-start justify-between gap-3">
                                        <p className="font-black text-slate-800">{o.title}</p>
                                        <span className={`text-[10px] font-black uppercase px-2 py-1 rounded-full shrink-0 ${live ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>{live ? 'No ar' : 'Fora do ar'}</span>
                                    </div>
                                    {o.description && <p className="text-sm text-slate-600 mt-1">{o.description}</p>}
                                    {o.valid_until && <p className="text-xs text-slate-400 mt-1">Válido até {new Date(o.valid_until + 'T00:00:00').toLocaleDateString('pt-BR')}</p>}
                                    <p className="text-xs text-slate-400 mt-2">{leads.filter(l => l.offer_id === o.id).length} pedidos · {leads.filter(l => l.offer_id === o.id && l.status === 'convertido').length} clientes</p>
                                </div>
                            );
                        })}
                        <p className="text-xs text-slate-500 text-center">Quer mudar um benefício? Fale com a equipe Control Frete pelo WhatsApp.</p>
                    </>)}
                </>)}
            </main>

            {openLead && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={() => setOpenLead(null)}>
                    <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4" onClick={e => e.stopPropagation()} data-testid="pedido-aberto">
                        <div className="flex justify-between items-start">
                            <div><p className="text-xl font-black text-slate-800">{openLead.user_name || 'Motorista'}</p><p className="text-xs text-slate-500">Pediu {whenLabel(openLead.created_at).toLowerCase()}</p></div>
                            <button onClick={() => setOpenLead(null)} aria-label="Fechar"><X className="w-5 h-5 text-slate-400" /></button>
                        </div>
                        <div className="bg-slate-50 rounded-xl p-3 text-sm space-y-1.5 text-slate-700">
                            <p><span className="text-slate-500">Benefício:</span> <b>{offerTitle(openLead.offer_id)}</b></p>
                            <p><span className="text-slate-500">WhatsApp:</span> <b>{openLead.user_phone ? formatWhatsapp(openLead.user_phone) : 'não informado'}</b></p>
                            <p><span className="text-slate-500">Código:</span> <b className="font-mono">{openLead.user_partner_code || '—'}</b></p>
                        </div>
                        {openLead.user_phone && (
                            <button onClick={() => callDriver(openLead)} className="w-full py-3 rounded-xl bg-green-600 text-white text-xs font-black uppercase flex items-center justify-center gap-2"><MessageCircle className="w-4 h-4" />Chamar no WhatsApp</button>
                        )}
                        <p className="text-xs font-black uppercase tracking-wide text-slate-500">Como foi?</p>
                        <div className="grid grid-cols-3 gap-2 text-[11px] font-black uppercase">
                            {([['contatado', 'Em conversa', 'border-blue-200 text-blue-700 bg-blue-50', MessageCircle], ['convertido', 'Virou cliente', 'border-green-200 text-green-700 bg-green-50', CheckCircle], ['descartado', 'Não fechou', 'border-slate-200 text-slate-500', XCircle]] as const).map(([s, t, c, I]) => (
                                <button key={s} disabled={saving} onClick={() => setStatus(openLead, s)} className={`py-3 rounded-xl border flex flex-col items-center gap-1 disabled:opacity-50 ${c} ${openLead.status === s ? 'ring-2 ring-offset-1 ring-current' : ''}`}>
                                    <I className="w-4 h-4" />{t}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200">
                <div className="max-w-2xl mx-auto grid grid-cols-4 text-[10px] font-black uppercase tracking-wide">
                    {([['inicio', 'Início', Home], ['pedidos', 'Pedidos', Users], ['conferir', 'Conferir', Search], ['ofertas', 'Ofertas', Sparkles]] as const).map(([k, l, I]) => (
                        <button key={k} onClick={() => setTab(k)} className={`flex flex-col items-center gap-1 py-3 ${tab === k ? 'text-brand' : 'text-slate-400'}`}>
                            <I className="w-5 h-5" />{l}
                            {k === 'pedidos' && stats.open > 0 && <span className="sr-only">{stats.open} novos</span>}
                        </button>
                    ))}
                </div>
            </nav>
        </div>
    );
};
