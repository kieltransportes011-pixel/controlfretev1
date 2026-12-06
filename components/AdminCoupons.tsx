import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Loader2, Plus, Ticket, Users, TrendingUp, X } from 'lucide-react';
import { supabase } from '../supabase';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmContext';
import {
    ProCoupon, couponLink, couponShareText, couponStatus, defaultCouponExpiry,
    endOfDayBrasilia, formatDateBR, isValidCouponCode, normalizeCouponCode,
} from '../utils/proCoupons';

interface Redemption {
    user_id: string;
    name: string | null;
    email: string | null;
    redeemed_at: string;
    premium_until: string;
    paid_after: boolean;
}

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
    ativo: { label: 'Ativo', cls: 'bg-green-500/10 text-green-400 border-green-500/20' },
    esgotado: { label: 'Esgotado', cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
    vencido: { label: 'Vencido', cls: 'bg-slate-500/10 text-slate-400 border-slate-500/20' },
    desativado: { label: 'Desativado', cls: 'bg-slate-500/10 text-slate-400 border-slate-500/20' },
};

const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
};

export const AdminCoupons: React.FC = () => {
    const { success: toastSuccess, error: toastError } = useToast();
    const confirm = useConfirm();
    const [coupons, setCoupons] = useState<ProCoupon[]>([]);
    const [loading, setLoading] = useState(true);
    const [creating, setCreating] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ code: '', note: '', maxUses: '100', expires: defaultCouponExpiry() });
    const [openId, setOpenId] = useState<string | null>(null);
    const [redemptions, setRedemptions] = useState<Redemption[]>([]);
    const [loadingRed, setLoadingRed] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        const { data, error } = await supabase.rpc('admin_list_pro_coupons');
        if (error) toastError('Não foi possível carregar os cupons.');
        setCoupons((data as ProCoupon[]) || []);
        setLoading(false);
    }, [toastError]);

    useEffect(() => { load(); }, [load]);

    const openRedemptions = async (id: string) => {
        if (openId === id) { setOpenId(null); return; }
        setOpenId(id);
        setLoadingRed(true);
        const { data, error } = await supabase.rpc('admin_list_pro_coupon_redemptions', { p_coupon_id: id });
        if (error) toastError('Não foi possível carregar quem usou.');
        setRedemptions((data as Redemption[]) || []);
        setLoadingRed(false);
    };

    const handleCreate = async () => {
        const code = normalizeCouponCode(form.code);
        const maxUses = parseInt(form.maxUses, 10);
        if (!isValidCouponCode(code)) { toastError('O código deve ter de 3 a 30 letras ou números, sem espaço.'); return; }
        if (!Number.isFinite(maxUses) || maxUses < 1) { toastError('Informe quantas pessoas podem usar.'); return; }
        if (!form.expires) { toastError('Escolha até quando o cupom vale.'); return; }
        setSaving(true);
        const { error } = await supabase.rpc('admin_create_pro_coupon', {
            p_code: code, p_note: form.note, p_max_uses: maxUses, p_expires_at: endOfDayBrasilia(form.expires),
        });
        setSaving(false);
        if (error) { toastError(error.message || 'Não foi possível criar o cupom.'); return; }
        toastSuccess(`Cupom ${code} criado.`);
        setCreating(false);
        setForm({ code: '', note: '', maxUses: '100', expires: defaultCouponExpiry() });
        load();
    };

    const toggleActive = async (c: ProCoupon) => {
        if (c.active) {
            const ok = await confirm({
                title: `Desativar o cupom ${c.code}?`,
                message: 'Ninguém mais consegue usar. Quem já usou continua com o PRO até o fim dos dias.',
                confirmLabel: 'Desativar',
                danger: true,
            });
            if (!ok) return;
        }
        const { error } = await supabase.rpc('admin_set_pro_coupon_active', { p_id: c.id, p_active: !c.active });
        if (error) { toastError('Não foi possível alterar o cupom.'); return; }
        toastSuccess(c.active ? 'Cupom desativado.' : 'Cupom reativado.');
        load();
    };

    const activeCount = coupons.filter(c => couponStatus(c) === 'ativo').length;
    const totalUses = coupons.reduce((s, c) => s + c.uses_count, 0);
    const totalPaid = coupons.reduce((s, c) => s + Number(c.paid_after || 0), 0);
    const paidPct = totalUses > 0 ? Math.round((totalPaid / totalUses) * 100) : 0;

    return (
        <div className="space-y-4 animate-in slide-in-from-bottom-5 duration-300" data-testid="admin-cupons">
            <div className="grid grid-cols-3 gap-3 md:gap-4">
                <Stat label="Cupons ativos" value={activeCount} icon={Ticket} />
                <Stat label="Pessoas que usaram" value={totalUses} icon={Users} />
                <Stat label="Viraram PRO pago" value={`${totalPaid}${totalUses ? ` (${paidPct}%)` : ''}`} icon={TrendingUp} />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12283F] p-4 border border-white/10 rounded-md">
                <div>
                    <h2 className="text-sm font-bold uppercase tracking-widest text-white">Cupons de PRO</h2>
                    <p className="text-[11px] text-slate-400 mt-1">Cada cupom dá 30 dias de PRO. Cada pessoa usa só um cupom, e quem já é PRO não usa.</p>
                </div>
                <button onClick={() => setCreating(true)} className="self-start sm:self-auto flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2 rounded-md" data-testid="criar-cupom">
                    <Plus className="w-4 h-4" /> Criar cupom
                </button>
            </div>

            <div className="border border-white/10 rounded-md overflow-hidden bg-[#12283F] divide-y divide-white/5">
                {loading && <div className="py-12 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-500" /></div>}
                {!loading && coupons.length === 0 && (
                    <div className="px-6 py-14 text-center text-slate-500 text-xs">Nenhum cupom ainda. Toque em "Criar cupom" para fazer o primeiro.</div>
                )}
                {!loading && coupons.map(c => {
                    const st = STATUS_STYLE[couponStatus(c)];
                    const pct = Math.min(100, Math.round((c.uses_count / c.max_uses) * 100));
                    return (
                        <div key={c.id} data-testid={`cupom-${c.code}`}>
                            <div className="px-4 md:px-6 py-4 grid grid-cols-2 md:grid-cols-[1.1fr_1.6fr_1fr_0.9fr_0.8fr_auto] gap-x-4 gap-y-2 items-center">
                                <div className="font-mono font-bold text-white tracking-wider">{c.code}</div>
                                <div className="text-xs text-slate-300 truncate md:order-none order-3 col-span-2 md:col-span-1">{c.note || <span className="text-slate-600">sem anotação</span>}</div>
                                <div className="text-xs text-slate-300">
                                    {c.uses_count} de {c.max_uses}
                                    <div className="h-1.5 bg-white/10 rounded-full mt-1 w-28"><div className={`h-1.5 rounded-full ${pct >= 100 ? 'bg-amber-400' : 'bg-blue-400'}`} style={{ width: `${pct}%` }} /></div>
                                </div>
                                <div className="text-xs text-slate-300">até {formatDateBR(c.expires_at)}</div>
                                <div><span className={`text-[10px] font-bold px-2 py-0.5 border uppercase rounded-sm ${st.cls}`}>{st.label}</span></div>
                                <div className="flex flex-wrap gap-2 col-span-2 md:col-span-1 justify-start md:justify-end">
                                    <button onClick={async () => (await copyText(couponShareText(c.code, c.days))) ? toastSuccess('Mensagem copiada. É só colar no grupo.') : toastError('Não deu para copiar.')} className="flex items-center gap-1 text-[10px] uppercase font-bold border border-white/10 text-slate-300 hover:text-white px-2.5 py-1.5 rounded-md">
                                        <Copy className="w-3 h-3" /> Copiar convite
                                    </button>
                                    <button onClick={() => openRedemptions(c.id)} className="text-[10px] uppercase font-bold border border-white/10 text-blue-300 hover:text-white px-2.5 py-1.5 rounded-md">
                                        {openId === c.id ? 'Fechar' : 'Quem usou'}
                                    </button>
                                    <button onClick={() => toggleActive(c)} className={`text-[10px] uppercase font-bold border px-2.5 py-1.5 rounded-md ${c.active ? 'border-red-500/30 text-red-400 hover:bg-red-500/10' : 'border-green-500/30 text-green-400 hover:bg-green-500/10'}`}>
                                        {c.active ? 'Desativar' : 'Reativar'}
                                    </button>
                                </div>
                            </div>
                            {openId === c.id && (
                                <div className="bg-[#0A1929] px-4 md:px-6 py-3 border-t border-white/5">
                                    <div className="text-[10px] text-slate-500 mb-2 break-all">Link: <span className="font-mono text-blue-300">{couponLink(c.code)}</span></div>
                                    {loadingRed ? <Loader2 className="w-4 h-4 animate-spin text-slate-500" /> : redemptions.length === 0 ? (
                                        <div className="text-xs text-slate-500 py-2">Ninguém usou ainda.</div>
                                    ) : (
                                        <div className="divide-y divide-white/5">
                                            {redemptions.map(r => (
                                                <div key={r.user_id} className="py-2 flex items-center justify-between gap-3 text-xs">
                                                    <div className="min-w-0">
                                                        <div className="text-white font-bold truncate">{r.name || 'Sem nome'}</div>
                                                        <div className="text-[10px] text-slate-500 truncate">{r.email}</div>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <div className="text-[10px] text-slate-400">usou em {formatDateBR(r.redeemed_at)} · PRO até {formatDateBR(r.premium_until)}</div>
                                                        {r.paid_after && <span className="text-[9px] font-bold px-1.5 py-0.5 border uppercase rounded-sm bg-green-500/10 text-green-400 border-green-500/20">Pagou o PRO</span>}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {creating && (
                <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4" onClick={() => !saving && setCreating(false)}>
                    <div className="w-full max-w-md bg-[#12283F] border border-white/10 rounded-lg p-5 space-y-3" onClick={e => e.stopPropagation()} data-testid="form-cupom">
                        <div className="flex justify-between items-start">
                            <div>
                                <h3 className="text-white font-bold">Criar cupom</h3>
                                <p className="text-[11px] text-slate-400">Quem usar ganha 30 dias de PRO.</p>
                            </div>
                            <button onClick={() => setCreating(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
                        </div>
                        <Field label="Código (o que o pessoal digita)">
                            <input value={form.code} onChange={e => setForm({ ...form, code: normalizeCouponCode(e.target.value) })} maxLength={30} placeholder="FRETESP30" className="w-full bg-[#0A1929] border border-white/15 rounded-md px-3 py-2 text-white font-mono tracking-wider uppercase" />
                        </Field>
                        <Field label="Grupo ou anotação (só você vê)">
                            <input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} maxLength={120} placeholder="Grupo Fretes SP (WhatsApp)" className="w-full bg-[#0A1929] border border-white/15 rounded-md px-3 py-2 text-white" />
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Quantas pessoas podem usar">
                                <input type="number" min={1} value={form.maxUses} onChange={e => setForm({ ...form, maxUses: e.target.value })} className="w-full bg-[#0A1929] border border-white/15 rounded-md px-3 py-2 text-white" />
                            </Field>
                            <Field label="Vale até">
                                <input type="date" value={form.expires} min={new Date().toISOString().slice(0, 10)} onChange={e => setForm({ ...form, expires: e.target.value })} className="w-full bg-[#0A1929] border border-white/15 rounded-md px-3 py-2 text-white [color-scheme:dark]" />
                            </Field>
                        </div>
                        <div className="flex gap-2 pt-2">
                            <button onClick={() => setCreating(false)} disabled={saving} className="flex-1 py-2 rounded-md border border-white/10 text-slate-300 text-xs font-bold">Cancelar</button>
                            <button onClick={handleCreate} disabled={saving} className="flex-[2] py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2" data-testid="salvar-cupom">
                                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Criar cupom
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <label className="block">
        <span className="block text-[11px] font-bold text-slate-400 mb-1">{label}</span>
        {children}
    </label>
);

const Stat = ({ label, value, icon: Icon }: { label: string; value: string | number; icon: any }) => (
    <div className="bg-[#12283F] border border-white/10 p-3 md:p-5 rounded-md">
        <div className="flex justify-between items-start mb-2">
            <span className="text-[9px] md:text-[10px] text-slate-400 font-bold uppercase tracking-widest">{label}</span>
            <Icon className="w-4 h-4 text-blue-400 opacity-60 shrink-0" />
        </div>
        <div className="text-lg md:text-2xl font-mono font-bold text-white">{value}</div>
    </div>
);

export default AdminCoupons;
