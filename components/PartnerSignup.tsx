import React, { useState } from 'react';
import { CheckCircle, Handshake, Loader2, MapPin, MessageCircle, Sparkles, Truck, Users } from 'lucide-react';
import { supabase } from '../supabase';
import { isValidWhatsapp, normalizeWhatsapp, PARTNER_CATEGORIES, UFS } from '../utils/partners';
import { brandLogo } from '../utils/christmasLogo';

// Página pública "Seja um parceiro" (/seja-parceiro): funciona sem login.
// A empresa preenche e o pedido cai no painel admin, aba Parceiros > Pedidos.

const field = 'w-full px-4 py-3 bg-white rounded-xl border border-slate-200 outline-none focus:border-brand text-base text-slate-800';

export const PartnerSignup: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
    const [form, setForm] = useState({ company: '', contact: '', whatsapp: '', category: '', city: '', state: '', offer: '' });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const [failed, setFailed] = useState(false);
    const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        setForm(f => ({ ...f, [k]: e.target.value }));
        setErrors(er => ({ ...er, [k]: '' }));
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const er: Record<string, string> = {};
        if (form.company.trim().length < 2) er.company = 'Digite o nome da empresa.';
        if (form.contact.trim().length < 2) er.contact = 'Digite o seu nome.';
        if (!isValidWhatsapp(form.whatsapp)) er.whatsapp = 'Digite o WhatsApp com DDD. Ex: (11) 99999-8888';
        if (!form.category) er.category = 'Escolha o tipo de empresa.';
        if (!form.state) er.state = 'Escolha o estado.';
        setErrors(er);
        if (Object.keys(er).length) return;
        setSending(true);
        setFailed(false);
        const { error } = await supabase.from('partner_applications').insert([{
            company_name: form.company.trim().slice(0, 120),
            contact_name: form.contact.trim().slice(0, 120),
            whatsapp: normalizeWhatsapp(form.whatsapp),
            category: form.category,
            city: form.city.trim().slice(0, 80) || null,
            state: form.state || null,
            offer_idea: form.offer.trim().slice(0, 500) || null,
        }]);
        setSending(false);
        if (error) { console.error('partner application', error); setFailed(true); return; }
        setSent(true);
        window.scrollTo(0, 0);
    };

    return (
        <div className="min-h-screen bg-[#F5F7FA]">
            <header className="bg-[#0B1F33] text-white">
                <div className="max-w-3xl mx-auto px-5 pt-5 pb-10">
                    <button onClick={onBack} className="flex items-center gap-2">
                        <img src={brandLogo('/logo-symbol.png')} alt="" className="h-8 w-auto object-contain" />
                        <span className="font-black tracking-tight">Control Frete</span>
                    </button>
                    <div className="mt-8 flex items-center gap-2 text-pink-300 text-[11px] font-black uppercase tracking-widest">
                        <Handshake className="w-4 h-4" /> Control Frete Parceiros
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-black leading-tight mt-2">Sua empresa na frente de quem roda o Brasil.</h1>
                    <p className="text-slate-300 mt-3 text-sm sm:text-base">
                        Ofereça um desconto para os caminhoneiros e transportadores que usam o Control Frete e receba clientes pelo WhatsApp.
                    </p>
                </div>
            </header>

            <main className="max-w-3xl mx-auto px-5 -mt-6 pb-16 space-y-5">
                {!sent && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {[
                            { icon: Users, t: 'Clientes que já rodam', d: 'Motoristas que controlam frete, gasto e manutenção no app.' },
                            { icon: MessageCircle, t: 'Contato direto', d: 'O motorista pede o benefício e chega até você pelo WhatsApp.' },
                            { icon: Sparkles, t: 'Sem custo para começar', d: 'Cadastro e vitrine no app sem mensalidade nesta fase.' },
                        ].map(b => (
                            <div key={b.t} className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
                                <b.icon className="w-5 h-5 text-brand" />
                                <p className="font-black text-slate-800 text-sm mt-2">{b.t}</p>
                                <p className="text-xs text-slate-500 mt-1">{b.d}</p>
                            </div>
                        ))}
                    </div>
                )}

                {sent ? (
                    <div className="bg-white rounded-2xl p-8 shadow-sm border border-slate-100 text-center" data-testid="parceiro-enviado">
                        <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                            <CheckCircle className="w-8 h-8 text-green-600" />
                        </div>
                        <h2 className="text-xl font-black text-slate-800 mt-4">Pedido recebido!</h2>
                        <p className="text-sm text-slate-500 mt-2">
                            Obrigado, {form.contact.trim().split(' ')[0]}. A equipe Control Frete vai chamar você no WhatsApp para combinar o benefício e colocar a {form.company.trim()} no app.
                        </p>
                    </div>
                ) : (
                    <form onSubmit={submit} noValidate className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-100 space-y-4" data-testid="form-parceiro">
                        <h2 className="text-lg font-black text-slate-800">Quero ser parceiro</h2>
                        <Field label="Nome da empresa" error={errors.company}>
                            <input className={field} value={form.company} onChange={set('company')} placeholder="Ex: Funilaria São Jorge" maxLength={120} />
                        </Field>
                        <Field label="Seu nome" error={errors.contact}>
                            <input className={field} value={form.contact} onChange={set('contact')} placeholder="Quem vamos procurar" maxLength={120} />
                        </Field>
                        <Field label="WhatsApp da empresa" error={errors.whatsapp}>
                            <input className={field} type="tel" inputMode="tel" value={form.whatsapp} onChange={set('whatsapp')} placeholder="(11) 99999-8888" />
                        </Field>
                        <Field label="Tipo de empresa" error={errors.category}>
                            <select className={field} value={form.category} onChange={set('category')}>
                                <option value="" disabled>Escolha</option>
                                {PARTNER_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </Field>
                        <div className="flex gap-3">
                            <div className="flex-1">
                                <Field label="Cidade">
                                    <input className={field} value={form.city} onChange={set('city')} placeholder="Cidade" maxLength={80} />
                                </Field>
                            </div>
                            <div className="w-28">
                                <Field label="Estado" error={errors.state}>
                                    <select className={field} value={form.state} onChange={set('state')}>
                                        <option value="" disabled>UF</option>
                                        {UFS.map(u => <option key={u} value={u}>{u}</option>)}
                                    </select>
                                </Field>
                            </div>
                        </div>
                        <Field label="Que benefício você pensa em oferecer? (opcional)">
                            <textarea className={`${field} h-24 resize-none`} value={form.offer} onChange={set('offer')} placeholder="Ex: 10% de desconto em pintura para quem mostrar o código Control Frete" maxLength={500} />
                        </Field>
                        {failed && (
                            <p className="text-sm text-red-600 bg-red-50 rounded-xl p-3">Não conseguimos enviar agora. Tente de novo em alguns minutos.</p>
                        )}
                        <button type="submit" disabled={sending} className="w-full py-3.5 rounded-xl bg-brand text-white font-black uppercase tracking-wide text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                            {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Enviar pedido'}
                        </button>
                        <p className="text-[11px] text-slate-400 text-center">Usamos esses dados só para falar com você sobre a parceria.</p>
                    </form>
                )}

                <div className="flex items-center justify-center gap-4 text-xs text-slate-400">
                    <span className="flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> App de gestão de fretes</span>
                    <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> Todo o Brasil</span>
                </div>
            </main>
        </div>
    );
};

const Field: React.FC<{ label: string; error?: string; children: React.ReactNode }> = ({ label, error, children }) => (
    <label className="block">
        <span className="text-xs font-bold text-slate-600">{label}</span>
        <div className="mt-1">{children}</div>
        {error && <span className="block text-xs text-red-500 mt-1">{error}</span>}
    </label>
);
