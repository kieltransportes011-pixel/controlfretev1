import React, { useState, useMemo } from 'react';
import { Client, Freight } from '../types';
import { Button } from './Button';
import { Users, Search, Plus, MapPin, Phone, FileText, Pencil, Trash2, X, ChevronLeft, ChevronRight, Loader2, MessageCircle, AlertCircle, Truck } from 'lucide-react';
import { maskPhone, formatCurrency } from '../utils';
import { maskDoc } from '../utils/settingsView';
import { summarizeClients, filterClients, ClientFilter, ClientSummary } from '../utils/clientsSummary';
import { buildCollectionMessage, buildWhatsAppLink, toWhatsAppNumber } from '../utils/collection';
import { daysUntil, dueLabel, openValue } from '../utils/finance';

interface ClientsProps {
    clients: Client[];
    freights?: Freight[];
    issuerName?: string;
    onSaveClient: (client: Partial<Client>) => Promise<void>;
    onDeleteClient: (id: string) => Promise<void>;
    onBack: () => void;
}

type Summary = ClientSummary<Freight, Client>;

const shortBRL = (v: number) => formatCurrency(v).replace(/,00$/, '');
const ddmm = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const ddmmyy = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '');
const route = (f: Freight) => (f.origin && f.destination ? `${f.origin.split(',')[0]} → ${f.destination.split(',')[0]}` : (f.description || 'Frete'));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const Avatar: React.FC<{ name: string; big?: boolean }> = ({ name, big }) => (
    <div className={`${big ? 'w-14 h-14 text-xl' : 'w-10 h-10 text-base'} shrink-0 bg-brand/10 text-brand dark:bg-brand-500/20 dark:text-brand-200 rounded-full flex items-center justify-center font-bold`}>
        {name.charAt(0).toUpperCase()}
    </div>
);

export const Clients: React.FC<ClientsProps> = ({ clients, freights = [], issuerName, onSaveClient, onDeleteClient, onBack }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [filter, setFilter] = useState<ClientFilter>('all');
    const [selectedKey, setSelectedKey] = useState<string | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingClient, setEditingClient] = useState<Client | null>(null);
    const [isDeleting, setIsDeleting] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    // Pedir o WhatsApp na hora de cobrar (cliente sem telefone)
    const [askPhone, setAskPhone] = useState<{ summary: Summary; freight?: Freight } | null>(null);
    const [phoneInput, setPhoneInput] = useState('');

    const [formData, setFormData] = useState({
        name: '', doc: '', phone: '', email: '',
        street: '', number: '', neighborhood: '', city: '', state: '', zip: ''
    });

    const summaries = useMemo(() => summarizeClients(clients, freights), [clients, freights]);
    const visible = useMemo(() => filterClients(summaries, filter, searchTerm), [summaries, filter, searchTerm]);
    const owingCount = useMemo(() => summaries.filter(s => s.pending > 0).length, [summaries]);
    const totals = useMemo(() => summaries.reduce((t, s) => ({ pending: t.pending + s.pending, overdue: t.overdue + s.overdue }), { pending: 0, overdue: 0 }), [summaries]);
    const selected = selectedKey ? summaries.find(s => s.key === selectedKey) || null : null;

    const handleOpenModal = (client?: Client, presetName?: string) => {
        if (client) {
            setEditingClient(client);
            setFormData({
                name: client.name, doc: client.doc || '', phone: client.phone || '', email: client.email || '',
                street: client.street || '', number: client.number || '', neighborhood: client.neighborhood || '',
                city: client.city || '', state: client.state || '', zip: client.zip || ''
            });
        } else {
            setEditingClient(null);
            setFormData({ name: presetName || '', doc: '', phone: '', email: '', street: '', number: '', neighborhood: '', city: '', state: '', zip: '' });
        }
        setIsModalOpen(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name || isSubmitting) return;
        setIsSubmitting(true);
        try {
            await onSaveClient({ id: editingClient?.id, ...formData });
            setIsModalOpen(false);
        } finally {
            setIsSubmitting(false);
        }
    };

    const openWhatsApp = (phone: string, text: string) => window.open(buildWhatsAppLink(phone, text), '_blank');

    const chargeText = (s: Summary, f?: Freight) => {
        const target = f || s.open[0];
        if (!target) return `Olá, ${s.name}! Tudo bem?`;
        return buildCollectionMessage({ ...target, client: s.name, pendingValue: openValue(target) }, daysUntil(target.dueDate) ?? 999, issuerName);
    };

    const charge = (s: Summary, f?: Freight) => {
        const phone = s.record?.phone || '';
        if (!toWhatsAppNumber(phone)) {
            setPhoneInput('');
            setAskPhone({ summary: s, freight: f });
            return;
        }
        openWhatsApp(phone, chargeText(s, f));
    };

    const savePhoneAndCharge = async () => {
        if (!askPhone || !toWhatsAppNumber(phoneInput) || isSubmitting) return;
        const { summary, freight } = askPhone;
        setIsSubmitting(true);
        try {
            await onSaveClient(summary.record ? { ...summary.record, phone: phoneInput } : { name: summary.name, phone: phoneInput });
            setAskPhone(null);
            openWhatsApp(phoneInput, chargeText(summary, freight));
        } finally {
            setIsSubmitting(false);
        }
    };

    const chip = (key: ClientFilter, label: string) => (
        <button
            key={key}
            onClick={() => setFilter(key)}
            className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${filter === key ? 'bg-brand text-white dark:bg-brand-500' : 'bg-white text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'}`}
        >
            {label}
        </button>
    );

    // ---------------- Ficha do cliente ----------------
    const renderDetail = (s: Summary) => {
        const hasPhone = !!toWhatsAppNumber(s.record?.phone);
        const avg = s.freights.length ? s.total / s.freights.length : 0;
        return (
            <div className="pb-24 space-y-4 animate-fadeIn">
                <header className="flex items-center gap-2">
                    <button onClick={() => setSelectedKey(null)} className="p-2 -ml-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" aria-label="Voltar">
                        <ChevronLeft className="w-6 h-6" />
                    </button>
                    <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">Clientes</span>
                </header>

                <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-4 shadow-sm">
                    <div className="flex items-center gap-3">
                        <Avatar name={s.name} big />
                        <div className="min-w-0 flex-1">
                            <h1 className="text-xl font-bold text-slate-800 dark:text-white truncate">{s.name}</h1>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {[s.record?.doc, s.record?.city && `${s.record.city}${s.record.state ? `, ${s.record.state}` : ''}`, s.record?.phone].filter(Boolean).join(' · ') || 'Sem dados de contato'}
                            </p>
                        </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-4">
                        <button
                            onClick={() => charge(s)}
                            disabled={s.pending <= 0}
                            className="flex flex-col items-center gap-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-40"
                        >
                            <MessageCircle className="w-5 h-5" /> Cobrar
                        </button>
                        <button
                            onClick={() => (hasPhone ? openWhatsApp(s.record!.phone!, `Olá, ${s.name}! Tudo bem?`) : (setPhoneInput(''), setAskPhone({ summary: s })))}
                            className="flex flex-col items-center gap-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                        >
                            <MessageCircle className="w-5 h-5" /> WhatsApp
                        </button>
                        <a
                            href={hasPhone ? `tel:${(s.record?.phone || '').replace(/\D/g, '')}` : undefined}
                            onClick={e => { if (!hasPhone) { e.preventDefault(); setPhoneInput(''); setAskPhone({ summary: s }); } }}
                            className="flex flex-col items-center gap-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                        >
                            <Phone className="w-5 h-5" /> Ligar
                        </a>
                    </div>
                    {!hasPhone && (
                        <button onClick={() => { setPhoneInput(''); setAskPhone({ summary: s }); }} className="mt-3 w-full text-xs font-semibold text-brand-secondary text-center">
                            + Adicionar o WhatsApp deste cliente
                        </button>
                    )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                    {[
                        ['Faturado no total', shortBRL(s.total)],
                        ['Este mês', shortBRL(s.monthTotal)],
                        ['Fretes', String(s.freights.length)],
                        ['Média por frete', shortBRL(avg)],
                    ].map(([label, value]) => (
                        <div key={label} className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-3">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
                            <p className="text-lg font-bold text-slate-800 dark:text-white">{value}</p>
                        </div>
                    ))}
                </div>

                {s.pending > 0 ? (
                    <div className="bg-white dark:bg-slate-800 rounded-2xl border border-red-100 dark:border-red-900/40 overflow-hidden">
                        <div className="px-4 py-3 bg-red-50 dark:bg-red-900/20 flex items-center justify-between">
                            <div>
                                <p className="text-xs font-semibold text-red-700 dark:text-red-300">Falta receber</p>
                                <p className="text-xl font-bold text-red-700 dark:text-red-300">{formatCurrency(s.pending)}</p>
                            </div>
                            {s.overdue > 0 && (
                                <span className="text-[11px] font-semibold text-red-700 bg-white dark:bg-red-950 dark:text-red-300 px-2 py-1 rounded-full">
                                    {shortBRL(s.overdue)} atrasado
                                </span>
                            )}
                        </div>
                        {s.open.map(f => {
                            const late = (daysUntil(f.dueDate) ?? 0) < 0;
                            return (
                                <div key={f.id} className="px-4 py-3 border-t border-slate-100 dark:border-slate-700 flex items-center gap-3">
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">{route(f)}</p>
                                        <p className={`text-xs ${late ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>
                                            Frete de {ddmm(f.date)} · {f.dueDate ? dueLabel(f.dueDate) : 'sem vencimento'}
                                        </p>
                                    </div>
                                    <p className="text-sm font-bold text-slate-800 dark:text-white">{shortBRL(openValue(f))}</p>
                                    <button onClick={() => charge(s, f)} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-3 py-1.5 rounded-lg">
                                        Cobrar
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                ) : s.freights.length > 0 ? (
                    <div className="bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 rounded-2xl px-4 py-3 text-sm font-semibold">
                        Tudo pago. Este cliente não deve nada.
                    </div>
                ) : null}

                <div>
                    <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-2 px-1">Fretes deste cliente</h2>
                    {s.freights.length === 0 ? (
                        <p className="text-sm text-slate-400 px-1">Nenhum frete lançado ainda.</p>
                    ) : (
                        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700">
                            {s.freights.slice(0, 8).map(f => {
                                const open = s.open.includes(f);
                                return (
                                    <div key={f.id} className="px-4 py-3 flex items-center gap-3">
                                        <Truck className="w-4 h-4 text-slate-300 shrink-0" />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm text-slate-800 dark:text-white truncate">{route(f)}</p>
                                            <p className="text-xs text-slate-500 dark:text-slate-400">{ddmmyy(f.date)}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-sm font-semibold text-slate-800 dark:text-white">{shortBRL(f.totalValue)}</p>
                                            <p className={`text-[11px] font-semibold ${open ? (f.status === 'PARTIAL' ? 'text-amber-600' : 'text-red-600 dark:text-red-400') : 'text-emerald-600 dark:text-emerald-400'}`}>
                                                {open ? (f.status === 'PARTIAL' ? 'parcial' : 'a receber') : 'pago'}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                            {s.freights.length > 8 && (
                                <p className="px-4 py-3 text-xs text-slate-500 text-center">e mais {s.freights.length - 8} fretes no Histórico</p>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex gap-3">
                    <Button variant="outline" fullWidth onClick={() => handleOpenModal(s.record, s.name)}>
                        <Pencil className="w-4 h-4" /> {s.record ? 'Editar dados' : 'Completar cadastro'}
                    </Button>
                    {s.record && (
                        <Button variant="danger" onClick={() => setIsDeleting(s.record!.id)} aria-label="Excluir cliente">
                            <Trash2 className="w-4 h-4" />
                        </Button>
                    )}
                </div>
            </div>
        );
    };

    // ---------------- Lista ----------------
    const renderList = () => (
        <div className="pb-24 space-y-4 animate-fadeIn">
            <header className="flex justify-between items-start">
                <div className="flex items-center gap-2">
                    <button onClick={onBack} className="p-2 -ml-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" aria-label="Voltar">
                        <ChevronLeft className="w-6 h-6" />
                    </button>
                    <div>
                        <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Clientes</h1>
                        <p className="text-slate-500 dark:text-slate-400 text-sm">{plural(summaries.length, 'cliente', 'clientes')}</p>
                    </div>
                </div>
                <button
                    onClick={() => handleOpenModal()}
                    className="bg-brand text-white p-3 rounded-full shadow-lg shadow-brand/20 hover:scale-105 transition-transform active:scale-95"
                    aria-label="Novo cliente"
                >
                    <Plus className="w-6 h-6" />
                </button>
            </header>

            {totals.pending > 0 && (
                <button onClick={() => setFilter('owing')} className="w-full text-left bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-4 shadow-sm flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                        <AlertCircle className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                        <p className="text-xs text-slate-500 dark:text-slate-400">Seus clientes te devem</p>
                        <p className="text-xl font-bold text-slate-800 dark:text-white">{formatCurrency(totals.pending)}</p>
                        {totals.overdue > 0 && <p className="text-xs font-semibold text-red-600 dark:text-red-400">{formatCurrency(totals.overdue)} já venceu</p>}
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-300" />
                </button>
            )}

            <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                    type="text"
                    placeholder="Buscar cliente, cidade ou CNPJ"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-12 pr-4 py-3.5 bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand dark:text-white transition-all"
                />
            </div>

            <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-1">
                {chip('all', 'Todos')}
                {chip('owing', owingCount ? `Devendo (${owingCount})` : 'Devendo')}
                {chip('top', 'Mais fretes')}
            </div>

            {visible.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center text-center text-slate-400 px-6">
                    <Users className="w-12 h-12 mb-3 opacity-20" />
                    {summaries.length === 0 ? (
                        <>
                            <p className="font-semibold text-slate-500 dark:text-slate-300">Seus clientes aparecem aqui</p>
                            <p className="text-sm mt-1">Quando você lançar um frete com o nome do cliente, ele entra nesta lista sozinho.</p>
                        </>
                    ) : filter === 'owing' && !searchTerm ? (
                        <p>Nenhum cliente devendo. 👏</p>
                    ) : (
                        <p>Nenhum cliente encontrado.</p>
                    )}
                </div>
            ) : (
                <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700 md:grid md:grid-cols-2 md:divide-y-0 md:gap-px md:bg-slate-100 md:dark:bg-slate-700 overflow-hidden">
                    {visible.map(s => (
                        <button key={s.key} onClick={() => setSelectedKey(s.key)} className="w-full text-left px-4 py-3 flex items-center gap-3 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/50">
                            <Avatar name={s.name} />
                            <div className="min-w-0 flex-1">
                                <p className="font-semibold text-slate-800 dark:text-white truncate">{s.name}</p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                    {s.freights.length ? `${plural(s.freights.length, 'frete', 'fretes')} · último ${ddmm(s.lastDate)}` : 'Nenhum frete ainda'}
                                </p>
                            </div>
                            <div className="text-right shrink-0">
                                <p className="text-sm font-bold text-slate-800 dark:text-white">{shortBRL(s.total)}</p>
                                {s.pending > 0 ? (
                                    <p className={`text-[11px] font-semibold ${s.overdue > 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600'}`}>
                                        {s.overdue > 0 ? `${shortBRL(s.overdue)} atrasado` : `deve ${shortBRL(s.pending)}`}
                                    </p>
                                ) : s.freights.length > 0 ? (
                                    <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">em dia</p>
                                ) : null}
                            </div>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );

    return (
        <>
            {selected ? renderDetail(selected) : renderList()}

            {/* Pedir o WhatsApp do cliente */}
            {askPhone && (
                <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
                    <div className="bg-white dark:bg-slate-800 w-full max-w-sm rounded-3xl p-6 shadow-2xl">
                        <div className="flex justify-between items-start mb-1">
                            <h3 className="text-lg font-bold text-slate-800 dark:text-white">Qual o WhatsApp de {askPhone.summary.name}?</h3>
                            <button onClick={() => setAskPhone(null)} className="text-slate-400 hover:text-slate-600" aria-label="Fechar"><X className="w-5 h-5" /></button>
                        </div>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                            O número fica salvo no cliente. Da próxima vez{askPhone.freight || askPhone.summary.pending > 0 ? ', a cobrança' : ''} já abre direto.
                        </p>
                        <input
                            type="tel"
                            inputMode="numeric"
                            autoFocus
                            value={phoneInput}
                            onChange={(e) => setPhoneInput(maskPhone(e.target.value))}
                            placeholder="(00) 00000-0000"
                            className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-lg mb-4"
                        />
                        <Button fullWidth onClick={savePhoneAndCharge} disabled={!toWhatsAppNumber(phoneInput) || isSubmitting}>
                            {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : (askPhone.freight || askPhone.summary.pending > 0 ? 'Salvar e cobrar' : 'Salvar e abrir WhatsApp')}
                        </Button>
                    </div>
                </div>
            )}

            {/* Form Modal */}
            {isModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
                    <div className="bg-white dark:bg-slate-800 w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="p-6 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center">
                            <h3 className="text-xl font-bold text-slate-800 dark:text-white">
                                {editingClient ? 'Editar Cliente' : 'Novo Cliente'}
                            </h3>
                            <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                                <X className="w-6 h-6" />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
                            <div className="space-y-4">
                                <h4 className="text-xs font-bold text-brand uppercase tracking-widest">Informações Básicas</h4>
                                <div>
                                    <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">Nome Completo / Empresa</label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                        placeholder="Ex: João Silva ou Silva Transportes"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">CPF / CNPJ</label>
                                        <input
                                            type="text"
                                            value={formData.doc}
                                            onChange={(e) => setFormData({ ...formData, doc: maskDoc(e.target.value) })}
                                            className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                            placeholder="000.000.000-00"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">Telefone</label>
                                        <input
                                            type="text"
                                            value={formData.phone}
                                            onChange={(e) => setFormData({ ...formData, phone: maskPhone(e.target.value) })}
                                            className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                            placeholder="(00) 00000-0000"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">E-mail</label>
                                    <input
                                        type="email"
                                        value={formData.email}
                                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                        className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                        placeholder="email@cliente.com"
                                    />
                                </div>
                            </div>

                            <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-700">
                                <h4 className="text-xs font-bold text-brand uppercase tracking-widest">Endereço</h4>
                                <div>
                                    <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">Logradouro</label>
                                    <input
                                        type="text"
                                        value={formData.street}
                                        onChange={(e) => setFormData({ ...formData, street: e.target.value })}
                                        className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                        placeholder="Rua, Avenida, etc."
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">Número</label>
                                        <input
                                            type="text"
                                            value={formData.number}
                                            onChange={(e) => setFormData({ ...formData, number: e.target.value })}
                                            className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                            placeholder="123"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">Bairro</label>
                                        <input
                                            type="text"
                                            value={formData.neighborhood}
                                            onChange={(e) => setFormData({ ...formData, neighborhood: e.target.value })}
                                            className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                            placeholder="Centro"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">Cidade</label>
                                        <input
                                            type="text"
                                            value={formData.city}
                                            onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                                            className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                            placeholder="São Paulo"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-slate-600 dark:text-slate-400 mb-1">Estado</label>
                                        <input
                                            type="text"
                                            value={formData.state}
                                            onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                                            className="w-full p-3 bg-[#F5F7FA] dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand dark:text-white text-sm"
                                            placeholder="SP"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="pt-6">
                                <Button type="submit" fullWidth disabled={isSubmitting}>
                                    {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : (editingClient ? 'Salvar Alterações' : 'Cadastrar Cliente')}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation */}
            {isDeleting && (
                <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
                    <div className="bg-white dark:bg-slate-800 w-full max-w-sm rounded-3xl p-6 shadow-2xl text-center">
                        <div className="bg-red-100 text-red-600 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Trash2 className="w-8 h-8" />
                        </div>
                        <h3 className="text-xl font-bold text-slate-800 dark:text-white mb-2">Excluir Cliente?</h3>
                        <p className="text-slate-600 dark:text-slate-400 text-sm mb-6">
                            Os dados de contato serão apagados. Os fretes deste cliente continuam no Histórico.
                        </p>
                        <div className="flex gap-3">
                            <Button variant="secondary" fullWidth onClick={() => setIsDeleting(null)}>Cancelar</Button>
                            <Button variant="danger" fullWidth onClick={async () => {
                                await onDeleteClient(isDeleting);
                                setIsDeleting(null);
                                setSelectedKey(null);
                            }}>Excluir</Button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};
