import React, { useMemo, useState } from 'react';
import { MaintenanceLog, Vehicle, MaintenanceCategory, VehicleMaintenancePlan, AccountPayable, ExpenseSource } from '../types';
import { Card } from './Card';
import { Button } from './Button';
import { formatCurrency, formatDate } from '../utils';
import { Wrench, Plus, X, Calendar, Hash, Tag, ChevronDown, Filter, Trash2, AlertCircle, Truck, Loader2, Briefcase, Wallet } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { getVehiclesNeedingAttention } from '../utils/vehicleAlerts';
import { billBadge, billOfLog, MaintenancePayment } from '../utils/maintenanceBill';

interface MaintenanceProps {
    logs: MaintenanceLog[];
    vehicles: Vehicle[];
    plans: VehicleMaintenancePlan[];
    bills: AccountPayable[];
    onAddLog: (log: Omit<MaintenanceLog, 'id' | 'user_id' | 'created_at'>, payment: MaintenancePayment) => Promise<void>;
    onDeleteLog: (id: string) => Promise<void>;
    onBack: () => void;
}

export const CATEGORY_LABELS: Record<MaintenanceCategory, string> = {
    OIL: 'Troca de Óleo',
    TIRES: 'Pneus',
    BRAKES: 'Freios',
    ENGINE: 'Motor',
    REVISION: 'Revisão Geral',
    OTHER: 'Outros'
};

export const CATEGORY_COLORS: Record<MaintenanceCategory, string> = {
    OIL: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    TIRES: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    BRAKES: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    ENGINE: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    REVISION: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    OTHER: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400'
};

const PAY_MODES: Array<{ id: MaintenancePayment['mode']; label: string }> = [
    { id: 'PAID', label: 'Já paguei' },
    { id: 'LATER', label: 'Pagar depois' },
    { id: 'NONE', label: 'Não lançar' },
];

const PAY_SOURCES: Array<{ id: ExpenseSource; label: string; icon: typeof Briefcase }> = [
    { id: 'COMPANY', label: 'Empresa', icon: Briefcase },
    { id: 'DRIVER', label: 'Motorista', icon: Truck },
    { id: 'RESERVE', label: 'Reserva', icon: Wallet },
];

export const MaintenanceLogs: React.FC<MaintenanceProps> = ({ logs, vehicles, plans, bills, onAddLog, onDeleteLog, onBack }) => {
    const { error: toastError } = useToast();
    const confirmDialog = useConfirm();
    const [showForm, setShowForm] = useState(false);
    const [filterVehicle, setFilterVehicle] = useState('ALL');
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Form State
    const [vehicleId, setVehicleId] = useState(vehicles[0]?.id || '');
    const [date, setDate] = useState(new Date().toISOString().substring(0, 10));
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState<MaintenanceCategory>('OIL');
    const [km, setKm] = useState('');
    const [nextKm, setNextKm] = useState('');
    const [nextDate, setNextDate] = useState('');
    const [cost, setCost] = useState('');
    const [payMode, setPayMode] = useState<MaintenancePayment['mode']>('PAID');
    const [paySource, setPaySource] = useState<ExpenseSource>('COMPANY');
    const [payDue, setPayDue] = useState('');

    const filteredLogs = logs.filter(l => filterVehicle === 'ALL' || l.vehicle_id === filterVehicle);
    const attention = useMemo(() => getVehiclesNeedingAttention(vehicles, plans), [vehicles, plans]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!vehicleId || !description || !cost) {
            toastError('Preencha os campos obrigatórios (Veículo, Descrição, Valor)');
            return;
        }
        if (payMode === 'LATER' && !payDue) {
            toastError('Escolha o dia do vencimento');
            return;
        }
        if (isSubmitting) return;

        setIsSubmitting(true);
        try {
            await onAddLog({
                vehicle_id: vehicleId,
                date,
                description,
                category,
                km_at_service: km ? parseFloat(km) : undefined,
                next_revision_km: nextKm ? parseFloat(nextKm) : undefined,
                next_revision_date: nextDate || undefined,
                cost: parseFloat(cost)
            }, payMode === 'PAID' ? { mode: 'PAID', source: paySource } : payMode === 'LATER' ? { mode: 'LATER', dueDate: payDue } : { mode: 'NONE' });
            setShowForm(false);
            setDescription('');
            setCost('');
            setKm('');
            setNextKm('');
            setNextDate('');
            setPayMode('PAID');
            setPaySource('COMPANY');
            setPayDue('');
        } catch (error) {
            console.error(error);
            toastError('Erro ao salvar manutenção');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="pb-24 space-y-6 animate-fadeIn">
            <header className="flex justify-between items-center pb-1">
                <div className="flex items-center gap-3">
                    <button onClick={onBack} className="p-2 -ml-2 text-slate-400 hover:text-brand transition-colors">
                        <X className="w-6 h-6" />
                    </button>
                    <div>
                        <h1 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Manutenção</h1>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Controle de Serviços</p>
                    </div>
                </div>
                <button
                    onClick={() => setShowForm(true)}
                    className="bg-orange-500 text-white p-2.5 rounded-xl shadow-lg shadow-orange-500/20 hover:scale-105 transition-transform"
                >
                    <Plus className="w-5 h-5" />
                </button>
            </header>

            {attention.length > 0 && (
                <Card className="bg-orange-50 dark:bg-orange-900/10 border-orange-100 dark:border-orange-900/30 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400">
                        <AlertCircle className="w-4 h-4" />
                        <span className="text-[10px] font-black uppercase tracking-widest">Alertas de Revisão</span>
                    </div>
                    <ul className="space-y-1">
                        {attention.map(a => (
                            <li key={a.vehicle.id} className="text-xs text-orange-700 dark:text-orange-300 font-bold">
                                {a.vehicle.model} ({a.vehicle.plate}) —{' '}
                                {a.reason !== 'DATE' && `revisão aos ${a.dueKm?.toLocaleString()} KM`}
                                {a.reason === 'BOTH' && ' ou '}
                                {a.reason !== 'KM' && a.dueDate && `revisão em ${formatDate(a.dueDate)}`}
                            </li>
                        ))}
                    </ul>
                </Card>
            )}

            {/* Stats Quick View */}
            <div className="grid grid-cols-2 gap-3">
                <Card className="bg-orange-50 dark:bg-orange-900/10 border-orange-100 dark:border-orange-900/30 p-4">
                    <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400 mb-1">
                        <Wrench className="w-3 h-3" />
                        <span className="text-[10px] font-black uppercase tracking-widest">Total Gasto</span>
                    </div>
                    <p className="text-lg font-black text-slate-800 dark:text-white">
                        {formatCurrency(logs.reduce((acc, l) => acc + l.cost, 0))}
                    </p>
                </Card>
                <Card className="bg-blue-50 dark:bg-blue-900/10 border-blue-100 dark:border-blue-900/30 p-4">
                    <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 mb-1">
                        <AlertCircle className="w-3 h-3" />
                        <span className="text-[10px] font-black uppercase tracking-widest">Serviços</span>
                    </div>
                    <p className="text-lg font-black text-slate-800 dark:text-white">{logs.length}</p>
                </Card>
            </div>

            {/* Filter */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide">
                <button
                    onClick={() => setFilterVehicle('ALL')}
                    className={`whitespace-nowrap px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${filterVehicle === 'ALL' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-100 dark:border-slate-700'}`}
                >
                    Todos
                </button>
                {vehicles.map(v => (
                    <button
                        key={v.id}
                        onClick={() => setFilterVehicle(v.id)}
                        className={`whitespace-nowrap px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${filterVehicle === v.id ? 'bg-orange-500 text-white border-orange-500' : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-100 dark:border-slate-700'}`}
                    >
                        {v.plate}
                    </button>
                ))}
            </div>

            {/* Log List */}
            <div className="space-y-3">
                {filteredLogs.map((log) => {
                    const v = vehicles.find(veh => veh.id === log.vehicle_id);
                    const bill = billOfLog(log.id, bills);
                    return (
                        <Card key={log.id} className="p-4 group relative overflow-hidden">
                            <div className="flex justify-between items-start mb-2">
                                <div className="flex items-center gap-2">
                                    <span className={`text-[8px] font-black px-2 py-0.5 rounded-full uppercase tracking-tighter ${CATEGORY_COLORS[log.category]}`}>
                                        {CATEGORY_LABELS[log.category]}
                                    </span>
                                    <span className="text-[10px] font-bold text-slate-400">{formatDate(log.date)}</span>
                                </div>
                                <div className="font-black text-slate-800 dark:text-white text-sm">
                                    {formatCurrency(log.cost)}
                                </div>
                            </div>

                            <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-2 leading-tight">
                                {log.description}
                            </h3>

                            <div className="flex items-center gap-4">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                                    <Truck className="w-3.5 h-3.5" />
                                    {v ? `${v.model} (${v.plate})` : 'Veículo não encontrado'}
                                </div>
                                {log.km_at_service && (
                                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                                        <Hash className="w-3.5 h-3.5" />
                                        {log.km_at_service.toLocaleString()} KM
                                    </div>
                                )}
                            </div>

                            {bill && (
                                <span data-testid="manutencao-conta" className={`inline-block mt-3 text-[10px] font-black px-2.5 py-1 rounded-full ${bill.status === 'pago' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'}`}>
                                    {billBadge(bill)}
                                </span>
                            )}

                            {(log.next_revision_km || log.next_revision_date) && (
                                <div className="mt-3 pt-3 border-t border-slate-50 dark:border-slate-800 flex items-center gap-3">
                                    <div className="text-[9px] font-black text-orange-500 uppercase tracking-widest flex items-center gap-1">
                                        <AlertCircle className="w-3 h-3" /> Próxima Revisão:
                                    </div>
                                    {log.next_revision_km && (
                                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase">{log.next_revision_km.toLocaleString()} KM</span>
                                    )}
                                    {log.next_revision_date && (
                                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase">{formatDate(log.next_revision_date)}</span>
                                    )}
                                </div>
                            )}

                            <button
                                onClick={async () => { if (await confirmDialog({ message: 'Excluir manutenção? Se ela foi lançada no Contas, a conta também será excluída.', danger: true })) onDeleteLog(log.id); }}
                                className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-2 text-slate-300 hover:text-accent-error transition-all"
                            >
                                <Trash2 className="w-4 h-4" />
                            </button>
                        </Card>
                    );
                })}

                {filteredLogs.length === 0 && (
                    <div className="text-center py-20 opacity-30">
                        <Wrench className="w-16 h-16 mx-auto mb-4 text-slate-300" />
                        <h3 className="text-sm font-black uppercase tracking-widest">Nenhuma manutenção registrada</h3>
                        <p className="text-xs mt-1">Clique no botão + para registrar um serviço</p>
                    </div>
                )}
            </div>

            {showForm && (
                <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
                    <Card className="w-full sm:max-w-xl space-y-4 animate-slideUp sm:rounded-3xl rounded-t-3xl rounded-b-none h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center sticky top-0 bg-white dark:bg-slate-800 py-2 z-10">
                            <h2 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">Registrar Manutenção</h2>
                            <button onClick={() => setShowForm(false)} className="text-slate-400 p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors">
                                <X className="w-6 h-6" />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-5 pb-6">
                            <div className="space-y-1">
                                <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">Veículo *</label>
                                <select
                                    value={vehicleId}
                                    onChange={(e) => setVehicleId(e.target.value)}
                                    className="w-full p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl outline-none focus:border-orange-500 font-bold"
                                >
                                    <option value="">Selecione um caminhão</option>
                                    {vehicles.map(v => (
                                        <option key={v.id} value={v.id}>{v.model} - {v.plate}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">Data *</label>
                                    <input
                                        type="date"
                                        value={date}
                                        onChange={(e) => setDate(e.target.value)}
                                        className="w-full p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl outline-none focus:border-orange-500 font-bold"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">Categoria *</label>
                                    <select
                                        value={category}
                                        onChange={(e) => setCategory(e.target.value as any)}
                                        className="w-full p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl outline-none focus:border-orange-500 font-bold"
                                    >
                                        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                                            <option key={key} value={key}>{label}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="space-y-1">
                                <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">Descrição do Serviço *</label>
                                <textarea
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="Ex: Troca de óleo do motor e filtros (15W40)"
                                    rows={2}
                                    className="w-full p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl outline-none focus:border-orange-500 font-bold resize-none"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">Valor do Serviço (R$) *</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={cost}
                                        onChange={(e) => setCost(e.target.value)}
                                        placeholder="0,00"
                                        className="w-full p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl outline-none focus:border-orange-500 font-bold"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-slate-400 uppercase ml-1">KM do Momento</label>
                                    <input
                                        type="number"
                                        value={km}
                                        onChange={(e) => setKm(e.target.value)}
                                        placeholder="0"
                                        className="w-full p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl outline-none focus:border-orange-500 font-bold"
                                    />
                                </div>
                            </div>

                            <div data-testid="manutencao-pagamento" className="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-700 space-y-3">
                                <h3 className="text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest flex items-center gap-2">
                                    <Wallet className="w-4 h-4" /> Lançar no Contas
                                </h3>
                                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl">
                                    {PAY_MODES.map(m => (
                                        <button key={m.id} type="button" aria-pressed={payMode === m.id} onClick={() => setPayMode(m.id)}
                                            className={`py-2.5 text-xs font-extrabold rounded-lg transition-all ${payMode === m.id ? 'bg-white dark:bg-slate-600 shadow text-slate-800 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                                            {m.label}
                                        </button>
                                    ))}
                                </div>
                                {payMode === 'PAID' && (
                                    <div className="space-y-1.5">
                                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 ml-1">Saiu de onde?</p>
                                        <div className="grid grid-cols-3 gap-2">
                                            {PAY_SOURCES.map(s => (
                                                <button key={s.id} type="button" aria-pressed={paySource === s.id} onClick={() => setPaySource(s.id)}
                                                    className={`flex flex-col items-center gap-1 py-3 rounded-xl border-2 text-xs font-extrabold transition-all ${paySource === s.id ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-900/20 dark:text-orange-300' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                                                    <s.icon className="w-4 h-4" /> {s.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                {payMode === 'LATER' && (
                                    <div className="space-y-1.5">
                                        <label htmlFor="manut-venc" className="text-[11px] font-bold text-slate-500 dark:text-slate-400 ml-1">Vence quando?</label>
                                        <input id="manut-venc" type="date" value={payDue} onChange={(e) => setPayDue(e.target.value)}
                                            className="w-full p-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-orange-500 font-bold" />
                                    </div>
                                )}
                                {payMode === 'NONE' && (
                                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 ml-1">Fica só no registro da manutenção. Use se você já lançou essa saída.</p>
                                )}
                            </div>

                            <div className="bg-orange-50 dark:bg-orange-900/10 p-4 rounded-2xl border border-orange-100 dark:border-orange-900/30 space-y-4">
                                <h3 className="text-[10px] font-black text-orange-600 dark:text-orange-400 uppercase tracking-widest flex items-center gap-2">
                                    <AlertCircle className="w-4 h-4" /> Alerta de Próxima Revisão
                                </h3>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Próxima Revisão (KM)</label>
                                        <input
                                            type="number"
                                            value={nextKm}
                                            onChange={(e) => setNextKm(e.target.value)}
                                            placeholder="Ex: 120.000"
                                            className="w-full p-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-orange-500 font-bold"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Próxima Revisão (Data)</label>
                                        <input
                                            type="date"
                                            value={nextDate}
                                            onChange={(e) => setNextDate(e.target.value)}
                                            className="w-full p-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-orange-500 font-bold"
                                        />
                                    </div>
                                </div>
                            </div>

                            <Button fullWidth type="submit" className="h-14 bg-orange-500 hover:bg-orange-600 shadow-orange-500/20" disabled={isSubmitting}>
                                {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'SALVAR REGISTRO'}
                            </Button>
                        </form>
                    </Card>
                </div>
            )}
        </div>
    );
};
