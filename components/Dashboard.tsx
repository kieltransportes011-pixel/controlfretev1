import React, { useMemo, useState } from 'react';
import { Freight, Expense, DashboardStats, User, AccountPayable, ExtraIncome, AppSettings, Vehicle, MaintenanceLog, VehicleMaintenancePlan } from '../types';
import { getVehiclesNeedingAttention } from '../utils/vehicleAlerts';
import { formatCurrency, formatDate, getWeekNumber } from '../utils';
import { Card } from './Card';
import { Button } from './Button';
import {
  Zap,
  Calendar,
  TrendingUp,
  Target,
  Plus,
  ArrowRight,
  TrendingDown,
  Calculator,
  Minus,
  Sparkles,
  AlertTriangle,
  X,
  Shield,
  Truck,
  Wrench,
  FileStack,
  ShieldCheck,
  ArrowUpRight,
  Loader2,
  Clock,
  Briefcase,
  Landmark,
  Handshake
} from 'lucide-react';
import { CardSkeleton } from './Skeleton';
import { useSubscription } from '../hooks/useSubscription';
import { getPlanPrices } from '../utils/blackFriday';
import { FREE_MONTHLY_FREIGHTS, countFreightsThisMonth } from '../utils/freePlan';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, LineChart, Line
} from 'recharts';
import { motion, AnimatePresence } from 'framer-motion';
import { StatsGrid } from './Dashboard/StatsGrid';
import { FirstStepsCard } from './FirstStepsCard';
import { TrialEndedModal } from './TrialEndedModal';
import { FloatingActions } from './Dashboard/FloatingActions';
import { ProRenewalCard } from './ProRenewalCard';
import { getRenewalState } from '../utils/proRenewal';
import { PushOptInCard } from './PushOptInCard';
import { CheckoutRecoveryCard } from './CheckoutRecoveryCard';
import type { PushPermission } from '../hooks/usePushNotifications';

interface DashboardProps {
  user: User;
  freights: Freight[];
  expenses: Expense[];
  accountsPayable: AccountPayable[];
  extraIncomes: ExtraIncome[];
  settings: AppSettings;
  vehicles: Vehicle[];
  maintenanceLogs: MaintenanceLog[];
  maintenancePlans: VehicleMaintenancePlan[];
  onAddFreight: () => void;
  onAddExpense: () => void;
  onAddFuel?: () => void;
  pushPermission?: PushPermission;
  onActivatePush?: () => Promise<PushPermission>;
  onViewSchedule: () => void;
  onOpenCalculator: () => void;
  onViewGoals: () => void;
  onUpgrade: () => void;
  onViewAgenda: () => void;
  onRequestUpgrade?: () => void;
  onViewClients: () => void;
  onViewFleet: () => void;
  onViewMaintenance: () => void;
  onViewFinancial: () => void;
  onViewPartners: () => void;
  onOpenAdmin: () => void;
  onAddExtraIncome: (ei: Omit<ExtraIncome, 'id' | 'user_id' | 'created_at'>) => Promise<void>;
  onDeleteExtraIncome: (id: string) => Promise<void>;
  loading?: boolean;
}

export const Dashboard: React.FC<DashboardProps> = ({ user, freights, expenses, accountsPayable, extraIncomes, settings, vehicles, maintenanceLogs, maintenancePlans, onAddFreight, onAddExpense, onAddFuel, pushPermission = 'unsupported', onActivatePush, onViewSchedule, onOpenCalculator, onViewGoals, onUpgrade, onViewAgenda, onRequestUpgrade, onViewClients, onViewFleet, onViewMaintenance, onViewFinancial, onViewPartners, onOpenAdmin, onAddExtraIncome, onDeleteExtraIncome, loading }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showBillAlert, setShowBillAlert] = useState(true);
  const [showUsageBanner, setShowUsageBanner] = useState(false);
  const [showExtraIncomeModal, setShowExtraIncomeModal] = useState(false);
  const [eiDesc, setEiDesc] = useState('');
  const [eiValue, setEiValue] = useState('');
  const [eiSource, setEiSource] = useState<'COMPANY' | 'DRIVER' | 'RESERVE'>('COMPANY');
  const [showBalanceModal, setShowBalanceModal] = useState(false);

  React.useEffect(() => {
    if (user.isPremium) return;

    // Check usage limits locally for prompt
    const freightCount = freights.length;
    const daysSinceSignup = Math.floor((new Date().getTime() - new Date(user.createdAt).getTime()) / (1000 * 3600 * 24));

    if (freightCount >= 5 || daysSinceSignup >= 15) {
      const lastPrompt = localStorage.getItem('control_frete_upgrade_prompt');
      if (!lastPrompt || (new Date().getTime() - new Date(lastPrompt).getTime()) > (7 * 24 * 60 * 60 * 1000)) {
        setShowUsageBanner(true);
      }
    }
  }, [user, freights]);

  const vehiclesNeedingAttention = useMemo(
    () => getVehiclesNeedingAttention(vehicles ?? [], maintenancePlans ?? []),
    [vehicles, maintenancePlans]
  );

  const upcomingBills = useMemo(() => {
    if (!accountsPayable) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in3Days = new Date(today);
    in3Days.setDate(today.getDate() + 3);

    return accountsPayable.filter(bill => {
      if (bill.status !== 'aberto') return false;
      const [y, m, d] = bill.due_date.split('-').map(Number);
      const dueDate = new Date(y, m - 1, d);
      dueDate.setHours(0, 0, 0, 0); // normalize
      return dueDate <= in3Days;
    });
  }, [accountsPayable]);

  const stats: DashboardStats = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const currentWeek = getWeekNumber(now);

    let prevMonth = currentMonth - 1;
    let prevYear = currentYear;
    if (prevMonth < 0) {
      prevMonth = 11;
      prevYear = currentYear - 1;
    }

    const incomeStats = freights.reduce((acc, curr) => {
      // Normalizing date to midday (12:00:00) to avoid timezone shifts affecting month/week calculation
      const date = new Date(curr.date + 'T12:00:00');
      const isThisMonth = date.getMonth() === currentMonth && date.getFullYear() === currentYear;
      const isPrevMonth = date.getMonth() === prevMonth && date.getFullYear() === prevYear;
      const isThisWeek = getWeekNumber(date) === currentWeek && date.getFullYear() === currentYear;

      if (isThisMonth) acc.monthTotal += curr.totalValue;
      if (isPrevMonth) acc.previousMonthTotal += curr.totalValue;
      if (isThisWeek) acc.weekTotal += curr.totalValue;

      const received = curr.receivedValue ?? (curr.status === 'PAID' ? curr.totalValue : 0);

      if (isThisMonth) {
        // Handle legacy fields for backward compatibility
        acc.companyMonth += curr.companyValue || 0;
        acc.driverMonth += curr.driverValue || 0;
        acc.reserveMonth += curr.reserveValue || 0;

        // Handle dynamic distribution
        if (curr.distribution && Array.isArray(curr.distribution)) {
          curr.distribution.forEach(dist => {
            acc.distributionMonth[dist.id] = (acc.distributionMonth[dist.id] || 0) + dist.value;
          });
        } else {
          // Fallback for legacy freights without distribution array
          acc.distributionMonth['company'] = (acc.distributionMonth['company'] || 0) + (curr.companyValue || 0);
          acc.distributionMonth['driver'] = (acc.distributionMonth['driver'] || 0) + (curr.driverValue || 0);
          acc.distributionMonth['reserve'] = (acc.distributionMonth['reserve'] || 0) + (curr.reserveValue || 0);
        }

        acc.receivedMonth += received;
      }

      // -- ALL TIME CALCULATIONS --
      acc.allTimeTotal += curr.totalValue;

      if (curr.distribution && Array.isArray(curr.distribution)) {
        curr.distribution.forEach(dist => {
          acc.allTimeDistribution[dist.id] = (acc.allTimeDistribution[dist.id] || 0) + dist.value;
        });
      } else {
        acc.allTimeDistribution['company'] = (acc.allTimeDistribution['company'] || 0) + (curr.companyValue || 0);
        acc.allTimeDistribution['driver'] = (acc.allTimeDistribution['driver'] || 0) + (curr.driverValue || 0);
        acc.allTimeDistribution['reserve'] = (acc.allTimeDistribution['reserve'] || 0) + (curr.reserveValue || 0);
      }

      return acc;
    }, {
      monthTotal: 0,
      weekTotal: 0,
      previousMonthTotal: 0,
      companyMonth: 0,
      driverMonth: 0,
      reserveMonth: 0,
      receivedMonth: 0,
      distributionMonth: {} as Record<string, number>,
      allTimeTotal: 0,
      allTimeDistribution: {} as Record<string, number>
    });

    const expenseStats = expenses.reduce((acc, curr) => {
      const date = new Date(curr.date + 'T12:00:00');
      
      acc.allTimeTotal += curr.value;
      const sourceId = curr.source.toLowerCase();
      acc.allTimeByCategory[sourceId] = (acc.allTimeByCategory[sourceId] || 0) + curr.value;

      if (date.getMonth() === currentMonth && date.getFullYear() === currentYear) {
        acc.total += curr.value;
        if (curr.source === 'COMPANY') acc.company += curr.value;
        if (curr.source === 'DRIVER') acc.driver += curr.value;
        if (curr.source === 'RESERVE') acc.reserve += curr.value;

        // Map legacy sources to IDs used in distribution
        acc.byCategory[sourceId] = (acc.byCategory[sourceId] || 0) + curr.value;
      }
      return acc;
    }, { total: 0, company: 0, driver: 0, reserve: 0, byCategory: {} as Record<string, number>, allTimeTotal: 0, allTimeByCategory: {} as Record<string, number> });

    const extraStats = extraIncomes.reduce((acc, curr) => {
      const date = new Date(curr.date + 'T12:00:00');

      acc.allTimeTotal += curr.value;
      const sourceId = curr.source.toLowerCase();
      acc.allTimeByCategory[sourceId] = (acc.allTimeByCategory[sourceId] || 0) + curr.value;

      if (date.getMonth() === currentMonth && date.getFullYear() === currentYear) {
        acc.total += curr.value;
        if (curr.source === 'COMPANY') acc.company += curr.value;
        if (curr.source === 'DRIVER') acc.driver += curr.value;
        if (curr.source === 'RESERVE') acc.reserve += curr.value;

        // Map legacy sources to IDs used in distribution
        acc.byCategory[sourceId] = (acc.byCategory[sourceId] || 0) + curr.value;
      }
      return acc;
    }, { total: 0, company: 0, driver: 0, reserve: 0, byCategory: {} as Record<string, number>, allTimeTotal: 0, allTimeByCategory: {} as Record<string, number> });

    const netProfit = incomeStats.allTimeTotal - expenseStats.allTimeTotal + extraStats.allTimeTotal;
    const netCompany = incomeStats.companyMonth - expenseStats.company + extraStats.company;
    const netDriver = incomeStats.driverMonth - expenseStats.driver + extraStats.driver;
    const netReserve = incomeStats.reserveMonth - expenseStats.reserve + extraStats.reserve;

    // Calculate dynamic net values
    const netDistribution: Record<string, number> = {};

    // Start with all categories from income
    Object.keys(incomeStats.allTimeDistribution).forEach(id => {
      netDistribution[id] = incomeStats.allTimeDistribution[id] - (expenseStats.allTimeByCategory[id] || 0) + (extraStats.allTimeByCategory[id] || 0);
    });

    return {
      monthTotal: incomeStats.monthTotal,
      weekTotal: incomeStats.weekTotal,
      companyMonth: incomeStats.companyMonth,
      driverMonth: incomeStats.driverMonth,
      reserveMonth: incomeStats.reserveMonth,
      receivedMonth: incomeStats.receivedMonth,
      distributionMonth: incomeStats.distributionMonth,
      expenseMonth: expenseStats.total,
      extraMonth: extraStats.total,
      netProfit,
      netCompany,
      netDriver,
      netReserve,
      netDistribution,
      previousMonthTotal: incomeStats.previousMonthTotal
    };
  }, [freights, expenses, extraIncomes]);

  const chartData = useMemo(() => {
    const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const now = new Date();
    const weekData = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now);
      d.setDate(now.getDate() - (6 - i));
      return {
        name: days[d.getDay()],
        total: freights
          .filter(f => new Date(f.date).toDateString() === d.toDateString())
          .reduce((sum, f) => sum + f.totalValue, 0)
      };
    });
    return weekData;
  }, [freights]);

  const { isActive, isTrial, daysRemaining, trialEndDate } = useSubscription(user);
  // Dias que faltam do teste grátis (mesma conta do resto do app: 7 dias ou a data salva no perfil).
  const trialDaysRemaining = isTrial ? daysRemaining : 0;
  const freightTotal = useMemo(() => freights.reduce((sum, f) => sum + (f.totalValue || 0), 0), [freights]);
  // Aviso de renovação: PRO perto de vencer, ou vencido há pouco (e sem teste grátis rodando).
  const renewalState = useMemo(() => {
    const s = getRenewalState(user.premiumUntil);
    if (s.kind === 'expired' && isActive) return { kind: 'none' } as const;
    return s;
  }, [user.premiumUntil, isActive]);

  return (
    <div className="pb-24 space-y-6 animate-fadeIn">
      {/* Fim do teste PRO (aparece uma vez) */}
      {!loading && !isActive && (
        <TrialEndedModal
          trialEndDate={trialEndDate}
          freightCount={freights.length}
          freightTotal={freightTotal}
          onUpgrade={onUpgrade}
          onAddFreight={onAddFreight}
        />
      )}
      {/* Header */}
      <header className="flex justify-between items-center pb-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-brand rounded-full flex items-center justify-center text-white shadow-lg shadow-brand/20">
            <Zap className="w-6 h-6 fill-current" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Painel Principal</h1>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest flex items-center gap-1">
              {user.isPremium ? <><Shield className="w-3 h-3 text-brand" /> Plano Pro Ativo</> : 'Acesso Limitado'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onOpenCalculator} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-brand hover:text-white transition-all">
            <Calculator className="w-5 h-5" />
          </button>
          {!user.isPremium && (
            <button onClick={onUpgrade} className="hidden md:flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-amber-400 to-orange-500 text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-lg shadow-orange-500/20 hover:scale-105 transition-all">
              <Sparkles className="w-4 h-4" /> {getPlanPrices().blackFriday ? `Black Friday: PRO ${getPlanPrices().annual}` : `Virar PRO (${getPlanPrices().annual})`}
            </button>
          )}
          {user.role === 'admin' && (
            <button
              onClick={onOpenAdmin}
              className="px-4 py-2 bg-slate-800 text-white rounded-xl text-xs font-black uppercase tracking-widest border border-slate-700 hover:border-red-500 hover:text-red-500 transition-all shadow-lg"
            >
              ADMIN PANEL
            </button>
          )}
        </div>
      </header>

      {/* Bill Alerts */}
      {upcomingBills.length > 0 && showBillAlert && (
        <div className="bg-red-500 text-white p-4 rounded-2xl flex items-center justify-between shadow-lg shadow-red-500/20 animate-bounce-subtle">
          <div className="flex items-center gap-3">
            <div className="bg-white/20 p-2 rounded-xl">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-tight">Contas Próximas do Vencimento</p>
              <p className="text-[10px] opacity-90 font-bold">{upcomingBills.length} pendência(s) para os próximos 3 dias.</p>
            </div>
          </div>
          <button onClick={() => setShowBillAlert(false)} className="bg-white/10 p-1.5 rounded-lg hover:bg-white/20">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Começou a pagar e não terminou */}
      {!loading && <CheckoutRecoveryCard userId={user.id} isPro={!!user.isPremium} onFinish={onUpgrade} />}

      {/* Renovação do PRO */}
      {!loading && <ProRenewalCard state={renewalState} onRenew={onUpgrade} />}

      {/* Trial Banner: nos 3 últimos dias fica laranja e mostra o que muda depois */}
      {isTrial && trialDaysRemaining > 0 && (() => {
        const ending = trialDaysRemaining <= 3;
        const title = trialDaysRemaining === 1
          ? 'Último dia do seu teste PRO'
          : ending
            ? `Seu teste PRO acaba em ${trialDaysRemaining} dias`
            : 'Período de Teste Grátis';
        const detail = ending
          ? (freights.length > 0
            ? `Você já controlou ${freights.length} ${freights.length === 1 ? 'frete' : 'fretes'} (${formatCurrency(freightTotal)}). Depois do teste: só ${FREE_MONTHLY_FREIGHTS} fretes por mês e histórico de 30 dias.`
            : `Depois do teste: só ${FREE_MONTHLY_FREIGHTS} fretes por mês e histórico de 30 dias.`)
          : `Você tem ${trialDaysRemaining} dias de acesso PRO liberado.`;
        return (
          <div className={`text-white p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg ${ending ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-orange-500/20' : 'bg-gradient-to-r from-brand to-blue-600 shadow-brand/20'}`}>
            <div className="flex items-center gap-3">
              <div className="bg-white/20 p-2 rounded-xl shrink-0">
                {ending ? <Clock className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
              </div>
              <div>
                <p className="text-xs font-black uppercase tracking-tight">{title}</p>
                <p className="text-[10px] opacity-90 font-bold">{detail}</p>
              </div>
            </div>
            <button onClick={onUpgrade} className={`bg-white px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-slate-50 transition-colors shrink-0 ${ending ? 'text-orange-600' : 'text-brand'}`}>
              {getPlanPrices().blackFriday ? `Black Friday: ${getPlanPrices().annual}` : `Assinar com Desconto (${getPlanPrices().annual})`}
            </button>
          </div>
        );
      })()}

      {/* Primeiros passos: para quem ainda não lançou frete ou gasto */}
      {!loading && (
        <FirstStepsCard
          hasFreight={freights.length > 0}
          hasExpense={expenses.length > 0}
          trialDaysRemaining={trialDaysRemaining}
          onAddFreight={onAddFreight}
          onAddExpense={onAddExpense}
        />
      )}

      {/* Ativar avisos no celular (depois do primeiro frete) */}
      {!loading && onActivatePush && (
        <PushOptInCard permission={pushPermission} freightCount={freights.length} onActivate={onActivatePush} />
      )}

      {/* Plano gratuito: contador de fretes do mês */}
      {!isActive && (() => {
        const used = Math.min(countFreightsThisMonth(freights), FREE_MONTHLY_FREIGHTS);
        const full = used >= FREE_MONTHLY_FREIGHTS;
        return (
          <div className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${full ? 'bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-800' : 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800'}`}>
            <div className="flex-1">
              <p className="text-xs font-black uppercase tracking-tight text-slate-700 dark:text-slate-200">
                Plano gratuito: {used} de {FREE_MONTHLY_FREIGHTS} fretes este mês
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className={`h-full rounded-full ${full ? 'bg-amber-500' : 'bg-brand'}`} style={{ width: `${(used / FREE_MONTHLY_FREIGHTS) * 100}%` }} />
              </div>
              {full && <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300 mt-1.5">Limite do mês atingido. Vire PRO para lançar fretes ilimitados.</p>}
            </div>
            <button onClick={onUpgrade} className="bg-brand text-white px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest shrink-0">
              Virar PRO
            </button>
          </div>
        );
      })()}

      {/* Usage Banner */}
      {showUsageBanner && (
        <Card className="bg-slate-900 border-none p-6 text-white overflow-hidden relative group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-brand/20 rounded-full -mr-16 -mt-16 blur-3xl group-hover:bg-brand/40 transition-all"></div>
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <h2 className="text-2xl font-black leading-tight uppercase tracking-tight">Evolua seu negócio <br /><span className="text-brand">Vire um profissional PRO</span></h2>
              <p className="text-slate-400 text-sm font-bold flex items-center gap-2">
                <Truck className="w-4 h-4" /> Gestão Completa • Sem Limites • Relatórios PDF
              </p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowUsageBanner(false)} className="px-6 py-3 border border-slate-700 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-slate-800 transition-colors">
                Depois
              </button>
              <button
                onClick={onUpgrade}
                className="px-8 py-3 bg-brand text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-xl shadow-brand/20 hover:scale-105 transition-all flex items-center gap-2"
              >
                Aproveitar Oferta <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </Card>
      )}

      {/* Stats Overview */}
      <StatsGrid
        stats={stats}
        settings={settings}
        loading={loading}
        onViewSchedule={onViewSchedule}
        onViewGoals={onViewGoals}
        onOpenBalance={() => setShowBalanceModal(true)}
      />

      {/* Quick Actions */}
      <div className="space-y-3">
        <h2 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-[0.2em] px-1 flex items-center gap-2">
          <Zap className="w-3 h-3" /> Ações Rápidas
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <Card onClick={onOpenCalculator} className="p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all group border-b-2 border-transparent hover:border-brand bg-gradient-to-br from-white to-slate-50 dark:from-slate-900 dark:to-slate-800">
            <div className="flex items-center gap-3">
              <img src="/assets/dashboard-icons/icon-lucro.webp" alt="" className="w-10 h-10 rounded-lg group-hover:scale-110 transition-transform" />
              <div>
                <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase">Simular Lucro</h3>
                <p className="text-[9px] text-slate-400 font-bold uppercase">Calculadora Avançada</p>
              </div>
            </div>
          </Card>
          <Card onClick={onViewFinancial} className="p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all group border-b-2 border-transparent hover:border-emerald-500 bg-gradient-to-br from-white to-slate-50 dark:from-slate-900 dark:to-slate-800">
            <div className="flex items-center gap-3">
              <img src="/assets/dashboard-icons/icon-contas.webp" alt="" className="w-10 h-10 rounded-lg group-hover:scale-110 transition-transform" />
              <div>
                <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase">Contas Bancárias</h3>
                <p className="text-[9px] text-slate-400 font-bold uppercase">Saldos e Contas</p>
              </div>
            </div>
          </Card>
          <Card onClick={onViewPartners} className="p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all group border-b-2 border-transparent hover:border-pink-500 bg-gradient-to-br from-white to-slate-50 dark:from-slate-900 dark:to-slate-800">
            <div className="flex items-center gap-3">
              <img src="/assets/dashboard-icons/icon-parceiros.webp" alt="" className="w-10 h-10 rounded-lg group-hover:scale-110 transition-transform" />
              <div>
                <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase">Parceiros</h3>
                <p className="text-[9px] text-slate-400 font-bold uppercase">Benefícios e Descontos</p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Pro Features Shortcuts */}
      {isActive && (
        <div className="space-y-3">
          <h2 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-[0.2em] px-1 flex items-center gap-2">
            <ShieldCheck className="w-3 h-3" /> Gestão de Ativos (Frota)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Card onClick={onViewFleet} className="p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all group border-b-2 border-transparent hover:border-brand">
              <div className="flex items-center gap-3">
                <img src="/assets/dashboard-icons/icon-caminhoes.webp" alt="" className="w-10 h-10 rounded-lg group-hover:scale-110 transition-transform" />
                <div>
                  <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase">Caminhões</h3>
                  <p className="text-[9px] text-slate-400 font-bold uppercase">Frota Ativa</p>
                </div>
              </div>
            </Card>
            <Card onClick={onViewMaintenance} className="p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all group border-b-2 border-transparent hover:border-orange-500">
              <div className="flex items-center gap-3">
                <img src="/assets/dashboard-icons/icon-manutencao.webp" alt="" className="w-10 h-10 rounded-lg group-hover:scale-110 transition-transform" />
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase">Manutenção</h3>
                    {vehiclesNeedingAttention.length > 0 && (
                      <span className="bg-red-500/20 text-red-500 dark:text-red-400 text-[9px] font-black px-1.5 py-0.5 rounded-full border border-red-500/30">
                        {vehiclesNeedingAttention.length}
                      </span>
                    )}
                  </div>
                  <p className="text-[9px] text-slate-400 font-bold uppercase">Alertas de Revisão</p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Main Charts & Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card className="h-80 relative overflow-hidden">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-tight">Evolução do Faturamento</h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase">Últimos 7 dias</p>
              </div>
              <TrendingUp className="w-5 h-5 text-emerald-500" />
            </div>
            {loading ? (
              <div className="w-full h-full pb-10 flex items-center justify-center">
                <Loader2 className="w-8 h-8 text-slate-200 animate-spin" />
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.1} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8' }}
                    dy={10}
                  />
                  <YAxis hide />
                  <Tooltip
                    contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', fontWeight: 'bold' }}
                  />
                  <Area type="monotone" dataKey="total" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorTotal)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="bg-gradient-to-br from-slate-800 to-slate-900 border-none p-6 text-white overflow-hidden relative group">
              <div className="absolute -bottom-4 -right-4 bg-white/5 w-24 h-24 rounded-full blur-2xl group-hover:scale-150 transition-transform duration-700"></div>
              <Clock className="w-8 h-8 text-brand/50 mb-4" />
              <h3 className="text-lg font-black uppercase tracking-tight mb-1">Agenda de Recebíveis</h3>
              <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mb-6 leading-relaxed">Controle o fluxo de caixa futuro e não perca nenhum vencimento.</p>
              <button
                onClick={onViewSchedule}
                className="w-full py-3 bg-white/10 hover:bg-white/20 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
              >
                Gerenciar Agenda <ArrowRight className="w-4 h-4" />
              </button>
            </Card>

            <Card className="bg-gradient-to-br from-indigo-900 to-blue-900 border-none p-6 text-white overflow-hidden relative group">
              <div className="absolute -top-4 -left-4 bg-white/5 w-24 h-24 rounded-full blur-2xl group-hover:scale-150 transition-transform duration-700"></div>
              <Briefcase className="w-8 h-8 text-blue-400/50 mb-4" />
              <h3 className="text-lg font-black uppercase tracking-tight mb-1">Base de Clientes</h3>
              <p className="text-blue-200/50 text-[10px] font-bold uppercase tracking-widest mb-6 leading-relaxed">Mantenha os contatos e dados de faturamento sempre à mão.</p>
              <button
                onClick={onViewClients}
                className="w-full py-3 bg-white/10 hover:bg-white/20 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
              >
                Ver Clientes <ArrowRight className="w-4 h-4" />
              </button>
            </Card>
          </div>
        </div>

        <div className="space-y-6">
          <Card className="p-6 bg-slate-50 dark:bg-slate-900/50 border-dashed">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-tight">Entradas Extras</h3>
              <Plus
                className="w-4 h-4 text-slate-400 cursor-pointer hover:text-brand"
                onClick={() => setShowExtraIncomeModal(true)}
              />
            </div>
            <div className="space-y-3">
              {extraIncomes.slice(0, 3).map(ei => (
                <div key={ei.id} className="flex justify-between items-center group">
                  <div>
                    <p className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">{ei.description}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">{formatDate(ei.date)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="text-[10px] font-black text-emerald-500">+{formatCurrency(ei.value)}</p>
                    <button
                      onClick={() => onDeleteExtraIncome(ei.id)}
                      className="opacity-0 group-hover:opacity-100 transition-opacity p-1 text-slate-300 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
              {extraIncomes.length === 0 && (
                <p className="text-[10px] text-slate-400 font-bold uppercase text-center py-4">Nenhuma entrada extra</p>
              )}
            </div>
          </Card>
        </div>
      </div>

      {showExtraIncomeModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <Card className="w-full max-w-sm space-y-4 animate-slideUp">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">Nova Entrada Extra</h2>
              <button onClick={() => setShowExtraIncomeModal(false)} className="text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Descrição</label>
                <input
                  type="text" value={eiDesc} onChange={e => setEiDesc(e.target.value)}
                  placeholder="Ex: Reembolso de Pedágio"
                  className="w-full p-3 bg-slate-50 dark:bg-slate-900 rounded-xl outline-none focus:ring-2 ring-brand/20 font-bold text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Valor (R$)</label>
                <input
                  type="number" value={eiValue} onChange={e => setEiValue(e.target.value)}
                  placeholder="0,00"
                  className="w-full p-3 bg-slate-50 dark:bg-slate-900 rounded-xl outline-none focus:ring-2 ring-brand/20 font-bold text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Destino do Saldo</label>
                <select
                  value={eiSource} onChange={e => setEiSource(e.target.value as any)}
                  className="w-full p-3 bg-slate-50 dark:bg-slate-900 rounded-xl outline-none focus:ring-2 ring-brand/20 font-bold text-sm"
                >
                  <option value="COMPANY">Saldo Empresa</option>
                  <option value="DRIVER">Saldo Motorista</option>
                  <option value="RESERVE">Saldo Reserva</option>
                </select>
              </div>
              <Button fullWidth onClick={async () => {
                if (!eiDesc || !eiValue) return;
                await onAddExtraIncome({
                  description: eiDesc,
                  value: parseFloat(eiValue),
                  source: eiSource,
                  date: new Date().toISOString().split('T')[0]
                });
                setShowExtraIncomeModal(false);
                setEiDesc('');
                setEiValue('');
              }}>
                Confirmar Entrada
              </Button>
            </div>
          </Card>
        </div>
      )}

      {showBalanceModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-sm"
          >
            <Card className="space-y-6 p-6">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-lg font-black text-slate-800 dark:text-white uppercase tracking-tight">Composição do Saldo</h2>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Mês Atual ({new Date().toLocaleDateString('pt-BR', { month: 'long' })})</p>
                </div>
                <button onClick={() => setShowBalanceModal(false)} className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-400 hover:text-slate-600 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                {Object.entries(stats.netDistribution).map(([id, value], idx) => {
                  const category = (settings.customPercentages || []).find(cp => cp.id === id) ||
                    (id === 'company' ? { label: 'Empresa' } :
                      id === 'driver' ? { label: 'Motorista' } :
                        id === 'reserve' ? { label: 'Reserva' } : { label: id });

                  const colors = ['bg-brand', 'bg-emerald-500', 'bg-amber-500', 'bg-blue-500', 'bg-purple-500', 'bg-pink-500'];
                  const colorClass = colors[idx % colors.length];

                  return (
                    <div key={id} className="p-4 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <div className="flex justify-between items-center mb-1">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{category.label}</span>
                        <span className={`text-sm font-black ${value >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                          {formatCurrency(value)}
                        </span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                        <div className={`${colorClass} h-full`} style={{ width: `${Math.max(0, Math.min(100, (value / (Math.abs(stats.netProfit) || 1)) * 100))}%` }}></div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-xs font-black text-slate-800 dark:text-white uppercase">Total Líquido</span>
                <span className={`text-lg font-black ${stats.netProfit >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                  {formatCurrency(stats.netProfit)}
                </span>
              </div>

              <Button fullWidth onClick={() => setShowBalanceModal(false)}>
                Fechar Detalhes
              </Button>
            </Card>
          </motion.div>
        </div>
      )}

      {/* Floating Action Button (FAB) and Backdrop */}
      <FloatingActions
        isMenuOpen={isMenuOpen}
        setIsMenuOpen={setIsMenuOpen}
        onAddFreight={onAddFreight}
        onAddExpense={onAddExpense}
        onAddExtraIncome={() => setShowExtraIncomeModal(true)}
        onAddFuel={onAddFuel}
      />
    </div>
  );
};