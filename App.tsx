import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Browser } from '@capacitor/browser';
import { ViewState, Freight, Expense, AppSettings, User, Booking, AccountPayable, OFretejaFreight, ExtraIncome, Client, Vehicle, MaintenanceLog, VehicleInspection, Driver, OdometerReading, VehicleMaintenancePlan, InspectionIssue, VehicleDocument } from './types';
import { Layout } from './components/Layout';
import { Dashboard } from './components/Dashboard';
import { AddFreight } from './components/AddFreight';
import { AddExpense } from './components/AddExpense';
import { Auth } from './components/Auth';
import { Button } from './components/Button';
import { Paywall } from './components/Paywall';
import { PaymentSuccessModal } from './components/PaymentSuccessModal';
import { supabase } from './supabase';
import { Loader2, ShieldAlert, Cloud, DollarSign } from 'lucide-react';
import { useSubscription } from './hooks/useSubscription';
import { usePushNotifications } from './hooks/usePushNotifications';
import { useOfflineQueue } from './hooks/useOfflineQueue';
import { newId } from './utils/offlineQueue';
import { billForMaintenance, billOfLog, paidMaintenanceExpenses, tagMaintenanceBills } from './utils/maintenanceBill';
import { formatCurrency } from './utils';
import { OfflineQueueBanner } from './components/OfflineQueueBanner';
import { PrivacyModal } from './components/PrivacyModal';
import { partnersV2Enabled } from './utils/partners';
import { MandatoryNoticeModal } from './components/MandatoryNoticeModal';
import { NoticesCenter } from './components/NoticesCenter';

import { UpgradeModal } from './components/UpgradeModal';
import { FREE_MONTHLY_FREIGHTS, countFreightsThisMonth } from './utils/freePlan';
import { FreightNoticeModal } from './components/FreightNoticeModal';
import { Skeleton, CardSkeleton, ListSkeleton } from './components/Skeleton';
import { useToast } from './contexts/ToastContext';
import { useConfirm } from './contexts/ConfirmContext';
import { UpdateModal } from './components/UpdateModal';
import { WhatsNewModal, WHATS_NEW_VERSION } from './components/WhatsNewModal';
import { AppTour, shouldAutoOpenTour } from './components/AppTour';
import type { CloseDayFreight } from './components/DeliveryRoute';
import { hasRoutesPlan as userHasRoutesPlan, routesFeatureEnabled } from './utils/routesPlan';
import { scannerFeatureEnabled } from './utils/docScan';
import { redeemProCoupon } from './components/CouponRedeem';
import { PENDING_COUPON_KEY, couponErrorMessage, formatDateBR, isValidCouponCode, normalizeCouponCode } from './utils/proCoupons';

// Telas carregadas só quando abertas (deixa a abertura do site mais leve).
const History = lazy(() => import('./components/History').then(m => ({ default: m.History })));
const Schedule = lazy(() => import('./components/Schedule').then(m => ({ default: m.Schedule })));
const Settings = lazy(() => import('./components/Settings').then(m => ({ default: m.Settings })));
const FreightCalculator = lazy(() => import('./components/FreightCalculator').then(m => ({ default: m.FreightCalculator })));
const MonthlyGoal = lazy(() => import('./components/MonthlyGoal').then(m => ({ default: m.MonthlyGoal })));
const WorkCalendar = lazy(() => import('./components/WorkCalendar').then(m => ({ default: m.WorkCalendar })));
const LandingPage = lazy(() => import('./components/LandingPage').then(m => ({ default: m.LandingPage })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const Support = lazy(() => import('./components/Support').then(m => ({ default: m.Support })));
const Partners = lazy(() => import('./components/Partners').then(m => ({ default: m.Partners })));
const PartnerSignup = lazy(() => import('./components/PartnerSignup').then(m => ({ default: m.PartnerSignup })));
const CheckPartnerCode = lazy(() => import('./components/CheckPartnerCode').then(m => ({ default: m.CheckPartnerCode })));
const PartnerPortal = lazy(() => import('./components/PartnerPortal').then(m => ({ default: m.PartnerPortal })));
const PartnersClassic = lazy(() => import('./components/PartnersClassic').then(m => ({ default: m.PartnersClassic })));
const FreightIntegration = lazy(() => import('./components/FreightIntegration').then(m => ({ default: m.FreightIntegration })));
const Clients = lazy(() => import('./components/Clients').then(m => ({ default: m.Clients })));
const Drivers = lazy(() => import('./components/Drivers').then(m => ({ default: m.Drivers })));
const Fleet = lazy(() => import('./components/Fleet').then(m => ({ default: m.Fleet })));
const MaintenanceLogs = lazy(() => import('./components/MaintenanceLogs').then(m => ({ default: m.MaintenanceLogs })));
const VehicleDetails = lazy(() => import('./components/VehicleDetails').then(m => ({ default: m.VehicleDetails })));
const BankAccounts = lazy(() => import('./components/Financial/BankAccounts').then(m => ({ default: m.BankAccounts })));
const DocumentScanner = lazy(() => import('./components/DocumentScanner').then(m => ({ default: m.DocumentScanner })));
const DeliveryRoute = lazy(() => import('./components/DeliveryRoute').then(m => ({ default: m.DeliveryRoute })));

// Depois que o Início abriu, baixa em segundo plano as telas mais usadas,
// para elas abrirem na hora quando a pessoa tocar.
const prefetchCommonScreens = () => {
  import('./components/History');
  import('./components/Schedule');
  import('./components/Settings');
  import('./components/FreightCalculator');
  import('./components/Clients');
  import('./components/Financial/BankAccounts');
};

// Aparece por um instante enquanto uma tela é baixada pela primeira vez.
export const ScreenLoading: React.FC = () => (
  <div className="flex items-center justify-center py-24">
    <Loader2 className="w-8 h-8 text-brand animate-spin" />
  </div>
);


const SAFE_DEFAULT_SETTINGS: AppSettings = {
  defaultCompanyPercent: 40,
  defaultDriverPercent: 40,
  defaultReservePercent: 20,
  theme: 'light'
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { success: toastSuccess, error: toastError } = useToast();
  const confirmDialog = useConfirm();

  // Hardware/gesture back button (Android). Without this, Capacitor's
  // WebView has no built-in back behavior — the first back press would just
  // exit the app from anywhere, including deep inside a screen. This mirrors
  // Android's own guidance: go back through history, and only exit once
  // there's nothing left to go back to.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) {
        window.history.back();
      } else {
        CapacitorApp.exitApp();
      }
    });

    return () => {
      listenerPromise.then(listener => listener.remove());
    };
  }, []);

  // Captura o retorno do login do Google, aberto numa aba in-app e
  // redirecionado de volta via com.controlfrete.app://login-callback
  // (disparado em Auth.tsx/handleGoogleLogin). Suporta tanto o fluxo PKCE
  // (?code=) quanto o implícito (#access_token=), conforme o que o Supabase
  // client devolver.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener('appUrlOpen', async ({ url }) => {
      if (!url.includes('login-callback')) return;

      try {
        const urlObj = new URL(url);
        const code = urlObj.searchParams.get('code');

        if (code) {
          await supabase.auth.exchangeCodeForSession(code);
        } else {
          const hashParams = new URLSearchParams(url.split('#')[1] || '');
          const access_token = hashParams.get('access_token');
          const refresh_token = hashParams.get('refresh_token');
          if (access_token && refresh_token) {
            await supabase.auth.setSession({ access_token, refresh_token });
          }
        }
      } catch (err) {
        console.error('Erro ao concluir login com Google:', err);
      } finally {
        await Browser.close().catch(() => {});
      }
    });

    return () => {
      listenerPromise.then(listener => listener.remove());
    };
  }, []);

  const getPathFromView = (v: ViewState) => {
    const map: Record<ViewState, string> = {
      DASHBOARD: '/',
      RECEIVABLES: '/receivables',
      HISTORY: '/history',
      SETTINGS: '/settings',
      ADD_FREIGHT: '/add-freight',
      ADD_EXPENSE: '/add-expense',
      GOALS: '/goals',
      PAYMENT: '/payment',
      CALCULATOR: '/calculator',
      AGENDA: '/agenda',
      SUPPORT: '/support',
      FREIGHT_INTEGRATION: '/freight-integration',
      CLIENTS: '/clients',
      FLEET: '/fleet',
      VEHICLE_DETAILS: '/fleet/vehicle',
      DRIVERS: '/fleet/drivers',
      MAINTENANCE: '/maintenance',
      FINANCIAL: '/financial',
      NOTICES: '/notices',
      ADMIN: '/admin',
      PARTNERS: '/partners',
      DELIVERY_ROUTE: '/rota',
      SCANNER: '/digitalizar'
    };
    return map[v] || '/';
  };

  const getViewFromPath = (path: string): ViewState => {
    const map: Record<string, ViewState> = {
      '/': 'DASHBOARD',
      '/receivables': 'RECEIVABLES',
      '/history': 'HISTORY',
      '/settings': 'SETTINGS',
      '/add-freight': 'ADD_FREIGHT',
      '/add-expense': 'ADD_EXPENSE',
      '/goals': 'GOALS',
      '/payment': 'PAYMENT',
      '/calculator': 'CALCULATOR',
      '/agenda': 'AGENDA',
      '/support': 'SUPPORT',
      '/freight-integration': 'FREIGHT_INTEGRATION',
      '/clients': 'CLIENTS',
      '/fleet': 'FLEET',
      '/fleet/vehicle': 'VEHICLE_DETAILS',
      '/fleet/drivers': 'DRIVERS',
      '/maintenance': 'MAINTENANCE',
      '/financial': 'FINANCIAL',
      '/notices': 'NOTICES',
      '/admin': 'ADMIN',
      '/partners': 'PARTNERS',
      '/rota': 'DELIVERY_ROUTE',
      '/digitalizar': 'SCANNER'
    };
    return map[path] || 'DASHBOARD';
  };

  const view = getViewFromPath(location.pathname);
  const setView = (v: ViewState) => {
    if (v === 'FREIGHT_INTEGRATION') {
      setShowFreightNotice(true);
      return;
    }
    const proFeatures: ViewState[] = ['AGENDA', 'GOALS', 'SUPPORT'];
    if (proFeatures.includes(v) && !isActive) {
      handleOpenUpgrade('FEATURE');
      return;
    }
    if (v !== 'ADD_FREIGHT') setFormData(undefined);
    navigate(getPathFromView(v));
  };

  // Sem isso, trocar de tela mantém a rolagem onde estava — numa SPA, isso
  // pode deixar o cabeçalho da tela nova escondido atrás da barra fixa do
  // topo quando se navega de uma tela longa (rolada) para uma bem mais curta.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const [freights, setFreights] = useState<Freight[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [accountsPayable, setAccountsPayable] = useState<AccountPayable[]>([]);
  const [ofretejaFreights, setOfretejaFreights] = useState<OFretejaFreight[]>([]);
  const [extraIncomes, setExtraIncomes] = useState<ExtraIncome[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState<MaintenanceLog[]>([]);
  const homeExpenses = useMemo(() => [...expenses, ...paidMaintenanceExpenses(accountsPayable, maintenanceLogs)], [expenses, accountsPayable, maintenanceLogs]);
  const historyBills = useMemo(() => tagMaintenanceBills(accountsPayable, maintenanceLogs), [accountsPayable, maintenanceLogs]);
  // Excluiu a manutenção: a conta que nasceu dela sai junto.
  const deleteMaintenanceBill = async (logId: string) => {
    if (!billOfLog(logId, accountsPayable)) return;
    const { error } = await supabase.from('contas_a_pagar').delete().eq('id', logId);
    if (error) toastError('A manutenção foi excluída, mas a conta continua no Contas. Apague por lá.');
  };
  const [vehicleInspections, setVehicleInspections] = useState<VehicleInspection[]>([]);
  const [odometerReadings, setOdometerReadings] = useState<OdometerReading[]>([]);
  const [maintenancePlans, setMaintenancePlans] = useState<VehicleMaintenancePlan[]>([]);
  const [inspectionIssues, setInspectionIssues] = useState<InspectionIssue[]>([]);
  const [vehicleDocuments, setVehicleDocuments] = useState<VehicleDocument[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [settings, setSettings] = useState<AppSettings>(SAFE_DEFAULT_SETTINGS);
  const [formData, setFormData] = useState<Partial<Freight> | undefined>(undefined);
  const [permissionError, setPermissionError] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  // No app nativo o usuário já decidiu instalar — pular a landing page
  // comercial e ir direto pro login, igual todo app faz.
  const [showLanding, setShowLanding] = useState(!Capacitor.isNativePlatform());
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [upgradeModal, setUpgradeModal] = useState({
    open: false,
    title: '',
    description: ''
  });
  const [showFreightNotice, setShowFreightNotice] = useState(false);
  // Atalho "Abasteci": abre a tela de despesa já em Combustível.
  const [expenseMode, setExpenseMode] = useState<'default' | 'fuel'>('default');
  // Tour do app: abre sozinho no primeiro acesso de contas novas.
  const [showTour, setShowTour] = useState(false);
  const tourCheckedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!currentUser || tourCheckedFor.current === currentUser.id) return;
    tourCheckedFor.current = currentUser.id;
    if (shouldAutoOpenTour(currentUser.createdAt)) setShowTour(true);
  }, [currentUser]);
  const [initialAuthView, setInitialAuthView] = useState<'LOGIN' | 'UPDATE_PASSWORD' | 'REGISTER'>('LOGIN');
  const [isEmailConfirmed, setIsEmailConfirmed] = useState(true);

  // Cupom de 30 dias PRO vindo do link do grupo (?cupom=CODIGO): guarda o código
  // e abre direto o cadastro. O cupom é usado assim que a pessoa entra na conta.
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('cupom');
    if (!code) return;
    if (isValidCouponCode(code)) {
      try { localStorage.setItem(PENDING_COUPON_KEY, normalizeCouponCode(code)); } catch { /* sem localStorage */ }
      setShowLanding(false);
      setInitialAuthView('REGISTER');
    }
    url.searchParams.delete('cupom');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, []);

  const couponTriedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!currentUser || currentUser.id === 'dev-mode-user' || couponTriedFor.current === currentUser.id) return;
    let code: string | null = null;
    try { code = localStorage.getItem(PENDING_COUPON_KEY); } catch { /* sem localStorage */ }
    if (!code) return;
    couponTriedFor.current = currentUser.id;
    const uid = currentUser.id;
    redeemProCoupon(code).then(res => {
      // Sem internet: deixa guardado para tentar de novo na próxima vez.
      if (res.error === 'network') { couponTriedFor.current = null; return; }
      try { localStorage.removeItem(PENDING_COUPON_KEY); } catch { /* sem localStorage */ }
      if (res.ok && res.premium_until) {
        toastSuccess(`Cupom ${code} ativado! Você tem o PRO até ${formatDateBR(res.premium_until)}.`);
        fetchUserProfile(uid);
      } else {
        toastError(`Cupom ${code}: ${couponErrorMessage(res.error || '', res.expires_at)}`);
      }
    });
  }, [currentUser]);

  // Mandatory confirmation only for users registered AFTER Jan 16, 2026
  const CUTOFF_DATE = new Date('2026-01-17T00:00:00Z').getTime();
  const userCreatedAt = currentUser ? new Date(currentUser.createdAt).getTime() : 0;
  const isNewUser = currentUser && userCreatedAt > CUTOFF_DATE;


  const handleOpenUpgrade = (reason: 'LIMIT' | 'FEATURE' | 'GENERAL' = 'GENERAL') => {
    let title = 'Desbloqueie o Pro';
    let description = 'Faça o upgrade para remover todas as restrições.';

    if (reason === 'LIMIT') {
      title = 'Limite Atingido';
      description = `Você já cadastrou os ${FREE_MONTHLY_FREIGHTS} fretes do mês do plano gratuito. Vire PRO para lançar fretes ilimitados.`;
    } else if (reason === 'FEATURE') {
      title = 'Recurso Exclusivo';
      description = 'Esta funcionalidade está disponível apenas para assinantes PRO.';
    }

    setUpgradeModal({
      open: true,
      title,
      description
    });
  };

  // Subscription Hook
  const { isActive, isExpired, daysRemaining, isTrial } = useSubscription(currentUser);
  const push = usePushNotifications(currentUser?.id);
  // Lançamentos feitos sem internet: ficam no celular e são enviados quando o sinal volta.
  const offlineQueue = useOfflineQueue(currentUser?.id, ({ sent, rejected }) => {
    if (sent) { toastSuccess(sent === 1 ? 'O lançamento feito sem internet foi enviado.' : `${sent} lançamentos feitos sem internet foram enviados.`); fetchData(); }
    rejected.forEach(r => toastError(`Não foi possível enviar: ${r}`));
  });

  // Guard for direct URL access to Pro features
  useEffect(() => {
    const proFeatures: ViewState[] = ['AGENDA', 'GOALS', 'SUPPORT'];
    if (proFeatures.includes(view) && !isActive && !initializing) {
      handleOpenUpgrade('FEATURE');
      navigate('/');
    }
  }, [view, isActive, initializing, navigate]);

  // Initial Auth Check
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        fetchUserProfile(session.user.id);
      } else {
        setInitializing(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // Handle standard password recovery link
      if (event === 'PASSWORD_RECOVERY') {
        setInitialAuthView('UPDATE_PASSWORD');
        setShowLanding(false);
        // Change URL to /reset-password for a cleaner UX
        window.history.replaceState(null, '', '/reset-password');
      }

      if (session?.user) {
        fetchUserProfile(session.user.id);
      } else {
        setCurrentUser(null);
        setInitializing(false);
      }
    });

    // Check if we are on /reset-password manually (on refresh)
    if (window.location.pathname === '/reset-password') {
      setInitialAuthView('UPDATE_PASSWORD');
      setShowLanding(false);
    }

    return () => subscription.unsubscribe();
  }, []);

  const fetchUserProfile = async (uid: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .single();

    if (data) {
      setCurrentUser({
        ...data,
        email: data.email || '',
        createdAt: data.created_at || new Date().toISOString(),
        // PRO vale até premium_until (sem data = não vence)
        isPremium: (data.is_premium || data.plano === 'pro') && (!data.premium_until || new Date() <= new Date(data.premium_until)),
        plano: data.plano || 'free',
        status_assinatura: data.status_assinatura || 'ativa',
        premiumUntil: data.premium_until,
        rotasUntil: data.rotas_until ?? null,
        lastPaymentId: data.last_payment_id,
        trialStart: data.trial_start,
        trialEnd: data.trial_end,

        profile_photo_url: data.profile_photo_url,
        profile_photo_changes_used: data.profile_photo_changes_used || 0,
        role: data.role || 'user',
        referral_code: data.referral_code,

        account_status: data.account_status || 'active',
        privacy_policy_accepted_at: data.privacy_policy_accepted_at
      });

      // Show Privacy Modal if not accepted yet
      if (!data.privacy_accepted) {
        setShowPrivacyModal(true);
      }

    } else if (error) {
      console.error("Error fetching profile", error);
    }
    setInitializing(false);
  };

  // Check email confirmation status for new users
  useEffect(() => {
    if (currentUser && isNewUser) {
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (user && !user.email_confirmed_at) {
          setIsEmailConfirmed(false);
        } else {
          setIsEmailConfirmed(true);
        }
      });
    } else {
      setIsEmailConfirmed(true);
    }
  }, [currentUser, isNewUser]);

  // Handle successful payment redirection
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') === 'success') {
      window.history.replaceState(null, '', window.location.pathname);
      setShowSuccessModal(true);
      if (currentUser) fetchUserProfile(currentUser.id);
    }
  }, [currentUser?.id]);

  // Security Check: Ban Enforcement
  useEffect(() => {
    if (currentUser && (currentUser as any).account_status === 'banned') {
      toastError("Sua conta foi suspensa. Entre em contato com o suporte.");
      supabase.auth.signOut();
      setCurrentUser(null);
      setShowLanding(true);
    }
  }, [currentUser]);

  // Admin Route Check
  useEffect(() => {
    if (!initializing && currentUser) {
      if (window.location.pathname === '/admin') {
        if (currentUser.role === 'admin') {
          setView('ADMIN');
          setShowLanding(false);
        } else {
          // Redirect unauthorized access to admin
          window.history.replaceState(null, '', '/');
          setView('DASHBOARD');
        }
      }
    }
  }, [initializing, currentUser]);

  const fetchData = async () => {
    if (!currentUser) return;
    setLoadingData(true);
    setSyncing(true);

    // Busca tudo ao mesmo tempo (antes era um por um, e cada busca esperava a anterior).
    const [
      { data: settingsData },
      { data: freightsData },
      { data: expensesData },
      { data: bookingsData },
      { data: payablesData },
      { data: ofretejaData },
      { data: extraIncomesData },
      { data: clientsData },
      { data: driversData },
      { data: vehiclesData },
      { data: maintenanceData },
      { data: inspectionsData },
      { data: odometerData },
      { data: plansData },
      { data: issuesData },
      { data: documentsData },
    ] = await Promise.all([
      supabase
        .from('settings')
        .select('*')
        .eq('user_id', currentUser.id)
        .single(),
      supabase
        .from('freights')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('date', { ascending: false }),
      supabase
        .from('expenses')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('date', { ascending: false }),
      supabase
        .from('bookings')
        .select('*')
        .eq('user_id', currentUser.id),
      supabase
        .from('contas_a_pagar')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('due_date', { ascending: true }),
      supabase
        .from('fretes_ofreteja')
        .select('*, empresas_ofreteja(*), categorias_veiculos(*)')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('entradas_extras')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('date', { ascending: false }),
      supabase
        .from('clients')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('name', { ascending: true }),
      supabase
        .from('drivers')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('name', { ascending: true }),
      supabase
        .from('vehicles')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('maintenance_logs')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('date', { ascending: false }),
      supabase
        .from('vehicle_inspections')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('date', { ascending: false }),
      supabase
        .from('vehicle_odometer_readings')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('reading_date', { ascending: true }),
      supabase
        .from('vehicle_maintenance_plans')
        .select('*')
        .eq('user_id', currentUser.id),
      supabase
        .from('vehicle_inspection_issues')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('vehicle_documents')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('expiry_date', { ascending: true }),
    ]);

    // Settings
    if (settingsData) {
      setSettings({
        defaultCompanyPercent: settingsData.default_company_percent,
        defaultDriverPercent: settingsData.default_driver_percent,
        defaultReservePercent: settingsData.default_reserve_percent,
        theme: settingsData.theme as 'light' | 'dark',
        monthlyGoal: settingsData.monthly_goal,
        issuerName: settingsData.issuer_name,
        issuerDoc: settingsData.issuer_doc,
        issuerPhone: settingsData.issuer_phone,
        issuerAddressStreet: settingsData.issuer_address_street,
        issuerAddressNumber: settingsData.issuer_address_number,
        issuerAddressNeighborhood: settingsData.issuer_address_neighborhood,
        issuerAddressCity: settingsData.issuer_address_city,
        issuerAddressState: settingsData.issuer_address_state,
        issuerAddressZip: settingsData.issuer_address_zip,
        issuerLogoUrl: settingsData.issuer_logo_url,
        customPercentages: settingsData.custom_percentages
      });
    }

    // Freights
    if (freightsData) {
      setFreights(freightsData.map(f => ({
        ...f,
        companyPercent: f.company_percent,
        driverPercent: f.driver_percent,
        reservePercent: f.reserve_percent,
        distribution: f.distribution,
        companyValue: f.company_value,
        driverValue: f.driver_value,
        reserveValue: f.reserve_value,
        totalValue: f.total_value,
        receivedValue: f.received_value,
        pendingValue: f.pending_value,
        dueDate: f.due_date,
        origin: f.origin,
        destination: f.destination,
        description: f.description,
        paymentMethod: f.payment_method,
        clientDoc: f.client_doc
      } as Freight)));
    }

    // Expenses
    if (expensesData) {
      setExpenses(expensesData as Expense[]);
    }

    // Bookings
    if (bookingsData) {
      const mappedBookings = bookingsData.map(b => ({
        ...b,
        estimatedValue: b.estimated_value
      }));
      setBookings(mappedBookings as Booking[]);
    }

    // Accounts Payable
    if (payablesData) {
      setAccountsPayable(payablesData.map(p => ({
        ...p,
        payment_source: p.payment_source
      })) as AccountPayable[]);
    }

    // O FreteJá Freights (with joins)
    if (ofretejaData) {
      setOfretejaFreights(ofretejaData as OFretejaFreight[]);
    }

    // Extra Incomes
    if (extraIncomesData) {
      setExtraIncomes(extraIncomesData as ExtraIncome[]);
    }

    // Clients
    if (clientsData) {
      setClients(clientsData as Client[]);
    }

    // Drivers
    if (driversData) {
      setDrivers(driversData as Driver[]);
    }

    // Vehicles
    if (vehiclesData) setVehicles(vehiclesData as Vehicle[]);

    // Maintenance Logs
    if (maintenanceData) setMaintenanceLogs(maintenanceData as MaintenanceLog[]);

    // Vehicle Inspections
    if (inspectionsData) setVehicleInspections(inspectionsData as VehicleInspection[]);

    // Odometer Readings
    if (odometerData) setOdometerReadings(odometerData as OdometerReading[]);

    // Maintenance Plans (1 por veiculo: proximo vencimento de revisao)
    if (plansData) setMaintenancePlans(plansData as VehicleMaintenancePlan[]);

    // Inspection Issues (pendencias geradas por item reprovado)
    if (issuesData) setInspectionIssues(issuesData as InspectionIssue[]);

    // Vehicle Documents (seguro/licenciamento/IPVA)
    if (documentsData) setVehicleDocuments(documentsData as VehicleDocument[]);

    setSyncing(false);
    setLoadingData(false);
  };

  const viewVariants = {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
    exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
  };

  // Fetch data when user changes
  useEffect(() => {
    if (currentUser) {
      fetchData();
    }
  }, [currentUser?.id]);

  // Telas mais usadas: baixa em segundo plano uns segundos depois de entrar.
  useEffect(() => {
    if (!currentUser) return;
    const t = window.setTimeout(prefetchCommonScreens, 3000);
    return () => window.clearTimeout(t);
  }, [currentUser?.id]);

  // Dark Mode
  useEffect(() => {
    const isDark = settings.theme === 'dark';
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    // Keep the native status bar in sync with the app's own theme instead of
    // leaving it on whatever default color/style Android picked — otherwise
    // it clashes with the app's header no matter which theme is active.
    if (Capacitor.isNativePlatform()) {
      // Style.Dark = dark icons (for light backgrounds), Style.Light = light
      // icons (for dark backgrounds) — named after the icon color, not the
      // background, which is easy to flip by mistake.
      StatusBar.setStyle({ style: isDark ? Style.Light : Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: isDark ? '#0f172a' : '#ffffff' }).catch(() => {});
    }
  }, [settings.theme]);

  // "Minha rota de hoje": o fechamento do dia vira um frete comum.
  const routesEnabled = routesFeatureEnabled(currentUser?.role);
  const hasRoutes = userHasRoutesPlan(currentUser);

  // Digitalizador de notas: recurso PRO. Enquanto está em teste, só o administrador vê.
  const scannerEnabled = scannerFeatureEnabled(currentUser?.role);
  const canScan = scannerEnabled && (isActive || currentUser?.role === 'admin');
  const [scanClient, setScanClient] = useState<string | undefined>();
  const openScanner = (client?: string) => {
    if (!canScan) return handleOpenUpgrade('FEATURE');
    setScanClient(client);
    setView('SCANNER');
  };
  const handleCloseRouteDay = async (f: CloseDayFreight): Promise<boolean> => {
    if (!currentUser) return false;
    if (!isActive && countFreightsThisMonth(freights) >= FREE_MONTHLY_FREIGHTS) {
      handleOpenUpgrade('LIMIT');
      return false;
    }
    const total = Math.round(f.totalValue * 100) / 100;
    const base = settings.customPercentages || [
      { id: 'company', label: 'Empresa', percent: settings.defaultCompanyPercent },
      { id: 'driver', label: 'Motorista', percent: settings.defaultDriverPercent },
      { id: 'reserve', label: 'Reserva', percent: settings.defaultReservePercent },
    ];
    const distribution = base.map(p => ({ ...p, value: Math.round(total * (Number(p.percent) || 0)) / 100 }));
    const part = (id: string) => distribution.find(d => d.id === id);
    try {
      const result = await offlineQueue.insertOrQueue('freights', {
        id: newId(),
        user_id: currentUser.id,
        date: f.date,
        client: f.client,
        total_value: total,
        company_value: part('company')?.value || 0,
        driver_value: part('driver')?.value || 0,
        reserve_value: part('reserve')?.value || 0,
        status: f.received ? 'PAID' : 'PENDING',
        received_value: f.received ? total : 0,
        pending_value: f.received ? 0 : total,
        due_date: f.received ? null : f.dueDate,
        origin: null,
        destination: null,
        distance_km: f.distance_km ?? null,
        description: f.description,
        payment_method: null,
        client_doc: null,
        bank_account_id: null,
        vehicle_id: null,
        distribution,
      }, `Rota ${f.client} ${formatCurrency(total)}`);
      if (result === 'queued') toastSuccess('Sem internet: o dia ficou salvo no celular e será enviado quando o sinal voltar.');
      else toastSuccess('Dia fechado e salvo como frete.');
      fetchData();
      return true;
    } catch (err: any) {
      toastError('Erro ao salvar: ' + (err?.message || 'tente novamente'));
      return false;
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setCurrentUser(null);
    setShowLanding(true);
  };

  const handleApproveOFreteja = async (of: OFretejaFreight) => {
    if (!currentUser) return;

    try {
      setSyncing(true);

      // 1. Prepare values
      const defaultVal = of.estimated_value ? of.estimated_value.toString() : "0";
      const valueStr = prompt("Informe o valor final para aprovação e importação:", defaultVal);
      const total = parseFloat(valueStr || defaultVal);

      // Create detailed description
      const stopsText = of.stops && of.stops.length > 0
        ? of.stops.map((s: any, i: number) => `Parada ${i + 1}: ${s.address}, ${s.number}${s.complement ? ` (${s.complement})` : ''}`).join('\n')
        : 'Sem paradas intermediárias';

      const detailedDesc = `[Veículo: ${of.categorias_veiculos?.name || 'Não informado'}]
Origem: ${of.origin_address}, ${of.origin_number}
${stopsText}
Destino: ${of.delivery_address}, ${of.delivery_number}
Peso: ${of.weight || '--'}kg
Contato: ${of.contact_phone || 'Não informado'}
Obs: ${of.description || 'Sem observações'}`;

      const distribution = (settings.customPercentages || [
        { id: 'company', label: 'Empresa', percent: settings.defaultCompanyPercent },
        { id: 'driver', label: 'Motorista', percent: settings.defaultDriverPercent },
        { id: 'reserve', label: 'Reserva', percent: settings.defaultReservePercent },
      ]).map(p => ({
        ...p,
        value: Number((total * (p.percent / 100)).toFixed(2))
      }));

      // 2. Insert into main freights table
      const { error: insertError } = await supabase.from('freights').insert([{
        user_id: currentUser.id,
        date: of.date,
        client: of.empresas_ofreteja?.name || 'Cliente O FreteJá',
        total_value: total,
        company_value: distribution.find(d => d.id === 'company')?.value || 0,
        driver_value: distribution.find(d => d.id === 'driver')?.value || 0,
        reserve_value: distribution.find(d => d.id === 'reserve')?.value || 0,
        company_percent: distribution.find(d => d.id === 'company')?.percent || 0,
        driver_percent: distribution.find(d => d.id === 'driver')?.percent || 0,
        reserve_percent: distribution.find(d => d.id === 'reserve')?.percent || 0,
        distribution, // Dynamic field
        status: 'PENDING',
        received_value: 0,
        pending_value: total,
        description: detailedDesc,
        origin: `${of.origin_address}, ${of.origin_number}`,
        destination: `${of.delivery_address}, ${of.delivery_number}`,
        distance_km: of.distance_km ?? null,
        payment_method: 'OUTRO'
      }]);

      if (insertError) throw insertError;

      // 3. Mark as APROVADO and also IMPORTED (internal flag) in ofreteja table
      const { error: updateError } = await supabase
        .from('fretes_ofreteja')
        .update({ status: 'APROVADO' })
        .eq('id', of.id);

      if (updateError) throw updateError;

      await fetchData();
      toastSuccess("Frete aprovado e importado para o ControlFrete.");
    } catch (error: any) {
      console.error("Erro na aprovação:", error);
      toastError("Erro ao aprovar: " + error.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleRejectOFreteja = async (of: OFretejaFreight) => {
    if (!currentUser) return;
    const reason = prompt("Informe o motivo da reprovação (opcional):", "");
    if (reason === null) return; // Cancelled prompt

    try {
      setSyncing(true);
      const { error } = await supabase
        .from('fretes_ofreteja')
        .update({
          status: 'REPROVADO',
          rejection_reason: reason
        })
        .eq('id', of.id);

      if (error) throw error;
      await fetchData();
      toastSuccess("Solicitação reprovada.");
    } catch (error: any) {
      console.error("Erro ao reprovar:", error);
      toastError("Erro ao reprovar: " + error.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleCancelOFreteja = async (of: OFretejaFreight) => {
    if (!currentUser) return;
    if (!(await confirmDialog({ message: "Deseja realmente cancelar esta solicitação?", danger: true }))) return;

    try {
      setSyncing(true);
      const { error } = await supabase
        .from('fretes_ofreteja')
        .update({ status: 'CANCELLED' })
        .eq('id', of.id);

      if (error) throw error;
      await fetchData();
    } catch (error: any) {
      console.error("Erro ao cancelar:", error);
      toastError("Erro ao cancelar: " + error.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateUser = async (updatedUser: User) => {
    if (!currentUser) return;
    setCurrentUser(updatedUser);
    await supabase
      .from('profiles')
      .update({ is_premium: updatedUser.isPremium }) // Update other fields if needed
      .eq('id', currentUser.id);
  };

  const handleSaveClient = async (client: Partial<Client>) => {
    if (!currentUser) return;
    try {
      if (client.id) {
        // Update
        const { error } = await supabase
          .from('clients')
          .update({
            name: client.name,
            doc: client.doc,
            phone: client.phone,
            email: client.email,
            street: client.street,
            number: client.number,
            neighborhood: client.neighborhood,
            city: client.city,
            state: client.state,
            zip: client.zip
          })
          .eq('id', client.id);
        if (error) throw error;
      } else {
        // Insert
        const { error } = await supabase
          .from('clients')
          .insert([{
            user_id: currentUser.id,
            name: client.name,
            doc: client.doc,
            phone: client.phone,
            email: client.email,
            street: client.street,
            number: client.number,
            neighborhood: client.neighborhood,
            city: client.city,
            state: client.state,
            zip: client.zip
          }]);
        if (error) throw error;
      }
      fetchData();
    } catch (error: any) {
      console.error("Erro ao salvar cliente:", error);
      toastError("Erro ao salvar cliente: " + (error.message || "Tente novamente."));
    }
  };

  const handleDeleteClient = async (id: string) => {
    if (!currentUser) return;
    try {
      const { error } = await supabase
        .from('clients')
        .delete()
        .eq('id', id);
      if (error) throw error;
      fetchData();
    } catch (error: any) {
      console.error("Erro ao excluir cliente:", error);
      toastError("Erro ao excluir cliente: " + (error.message || "Tente novamente."));
    }
  };

  const handleSaveDriver = async (driver: Partial<Driver>) => {
    if (!currentUser) return;
    try {
      if (driver.id) {
        const { error } = await supabase
          .from('drivers')
          .update({
            name: driver.name,
            phone: driver.phone,
            cnh: driver.cnh,
            cnh_expiry_date: driver.cnh_expiry_date || null,
            cnh_alert_days_before: driver.cnh_alert_days_before ?? 30,
          })
          .eq('id', driver.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('drivers')
          .insert([{
            user_id: currentUser.id,
            name: driver.name,
            phone: driver.phone,
            cnh: driver.cnh,
            cnh_expiry_date: driver.cnh_expiry_date || null,
            cnh_alert_days_before: driver.cnh_alert_days_before ?? 30,
          }]);
        if (error) throw error;
      }
      fetchData();
    } catch (error: any) {
      console.error("Erro ao salvar motorista:", error);
      toastError("Erro ao salvar motorista: " + (error.message || "Tente novamente."));
    }
  };

  const handleDeleteDriver = async (id: string) => {
    if (!currentUser) return;
    try {
      const { error } = await supabase
        .from('drivers')
        .delete()
        .eq('id', id);
      if (error) throw error;
      fetchData();
    } catch (error: any) {
      console.error("Erro ao excluir motorista:", error);
      toastError("Erro ao excluir motorista: " + (error.message || "Tente novamente."));
    }
  };


  if (initializing) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center space-y-4">
        <Loader2 className="w-10 h-10 text-brand animate-spin" />
        <p className="text-slate-400 font-medium animate-pulse">Carregando...</p>
      </div>
    );
  }

  // Página "Seja um parceiro": por enquanto só abre para admin (ou com VITE_PARCEIROS_V2=on).
  if (location.pathname === '/seja-parceiro' && partnersV2Enabled(currentUser?.role)) {
    return <PartnerSignup onBack={() => { window.location.href = '/'; }} />;
  }
  // Página "Conferir código" do parceiro: pública, abre para qualquer pessoa.
  // Portal do Parceiro: tem o próprio login. Por enquanto só admin usa (ver PartnerPortal).
  if (location.pathname === '/parceiro') {
    return <PartnerPortal user={currentUser} />;
  }
  if (location.pathname === '/conferir-codigo') {
    return <CheckPartnerCode onBack={() => { window.location.href = '/'; }} />;
  }

  if (!currentUser) {
    if (showLanding) {
      return <LandingPage onLogin={() => setShowLanding(false)} />;
    }
    return (
      <Auth
        onLogin={setCurrentUser}
        onBack={() => {
          setShowLanding(true);
          setInitialAuthView('LOGIN');
          window.history.replaceState(null, '', '/');
        }}
        initialView={initialAuthView}
      />
    );
  }

  // --- Visual Barrier for Unconfirmed New Users ---
  if (!isEmailConfirmed && isNewUser && view !== 'PAYMENT') {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6 text-center z-[9999]">
        <div className="max-w-md bg-white rounded-3xl p-10 shadow-2xl animate-scaleUp">
          <div className="bg-amber-100 text-amber-600 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
            <ShieldAlert size={40} />
          </div>
          <h2 className="text-2xl font-black text-slate-900 mb-4 uppercase tracking-tight">Confirme seu E-mail</h2>
          <p className="text-slate-600 mb-8 leading-relaxed">
            Para garantir a segurança da sua conta, você precisa confirmar seu endereço de e-mail antes de acessar o sistema.
          </p>
          <div className="space-y-4">
            <Button fullWidth onClick={() => window.location.reload()}>
              JÁ CONFIRMEI, ATUALIZAR
            </Button>
            <button
              onClick={handleLogout}
              className="text-slate-400 hover:text-red-500 text-xs font-bold uppercase tracking-widest transition-colors"
            >
              Sair da conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Blocking Paywall removed to comply with "No forced redirect" rule.

  if (view === 'PAYMENT') {
    return <Paywall
      user={currentUser}
      onPaymentSuccess={() => {
        handleUpdateUser({ ...currentUser, isPremium: true });
        setView('DASHBOARD');
      }}
      onCancel={() => setView('DASHBOARD')}
      onCouponRedeemed={() => fetchUserProfile(currentUser.id)}
    />;
  }

  if (view === 'ADMIN' && currentUser?.role === 'admin') {
    return <AdminDashboard
      currentUser={currentUser}
      onBack={() => {
        window.history.replaceState(null, '', '/');
        setView('DASHBOARD');
      }}
    />;
  }

  return (
    <>
      <Layout>
        <OfflineQueueBanner items={offlineQueue.items} syncing={offlineQueue.syncing} onRetry={offlineQueue.flush} />
        {/* Fora da animação de troca de tela: dentro dela o aviso ficava preso na tela. */}
        {syncing && (
          <div className="fixed top-2 right-2 z-50 bg-brand/10 backdrop-blur-sm p-1.5 rounded-full flex items-center gap-1.5 border border-brand/20">
            <Cloud className="w-3 h-3 text-brand animate-pulse" />
            <span className="text-[8px] font-bold text-brand uppercase tracking-tighter">Sincronizando...</span>
          </div>
        )}
        <Suspense fallback={<ScreenLoading />}>
        <AnimatePresence mode="wait">
          {view === 'DASHBOARD' && (
            <motion.div key="dashboard" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <Dashboard
                user={currentUser}
                freights={freights}
                expenses={homeExpenses}
                accountsPayable={accountsPayable}
                extraIncomes={extraIncomes}
                settings={settings}
                vehicles={vehicles}
                maintenanceLogs={maintenanceLogs}
                maintenancePlans={maintenancePlans}
                loading={loadingData}
                onAddFreight={() => {
                  if (!isActive && countFreightsThisMonth(freights) >= FREE_MONTHLY_FREIGHTS) return handleOpenUpgrade('LIMIT');
                  setFormData(undefined); setView('ADD_FREIGHT');
                }}
                onAddExpense={() => { setExpenseMode('default'); setView('ADD_EXPENSE'); }}
                onAddFuel={() => { setExpenseMode('fuel'); setView('ADD_EXPENSE'); }}
                onScanDocument={scannerEnabled ? () => openScanner() : undefined}
                pushPermission={push.permission}
                onActivatePush={push.requestPermission}
                onViewSchedule={() => setView('RECEIVABLES')}
                onOpenCalculator={() => setView('CALCULATOR')}
                onViewGoals={() => setView('GOALS')}
                onUpgrade={() => setView('PAYMENT')}
                onViewAgenda={() => setView('AGENDA')}
                onRequestUpgrade={() => handleOpenUpgrade('GENERAL')}

                onViewClients={() => setView('CLIENTS')}
                onViewFleet={() => {
                  if (!isActive) return handleOpenUpgrade('FEATURE');
                  setView('FLEET');
                }}
                onViewMaintenance={() => {
                  if (!isActive) return handleOpenUpgrade('FEATURE');
                  setView('MAINTENANCE');
                }}
                onViewFinancial={() => setView('FINANCIAL')}
                onViewPartners={() => setView('PARTNERS')}
                onViewHistory={() => setView('HISTORY')}
                onOpenAdmin={() => setView('ADMIN')}
                onOpenRoute={routesEnabled ? () => setView('DELIVERY_ROUTE') : undefined}
                onAddExtraIncome={async (ei) => {
                  if (!currentUser) return;
                  const { error } = await supabase.from('entradas_extras').insert([{
                    user_id: currentUser.id,
                    description: ei.description,
                    value: ei.value,
                    source: ei.source,
                    date: ei.date
                  }]);
                  if (!error) fetchData();
                }}
                onDeleteExtraIncome={async (id) => {
                  const { error } = await supabase.from('entradas_extras').delete().eq('id', id);
                  if (!error) fetchData();
                }}
              />
            </motion.div>
          )}

          {view === 'AGENDA' && (
            <motion.div key="agenda" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <WorkCalendar
                bookings={bookings}
                onAddBooking={async (b) => {
                  const { data, error } = await supabase.from('bookings').insert([{
                    user_id: currentUser.id,
                    date: b.date,
                    client: b.client,
                    time: b.time,
                    estimated_value: b.estimatedValue,
                    status: b.status
                  }]).select();
                  if (data) fetchData();
                }}
                onDeleteBooking={async (id) => {
                  await supabase.from('bookings').delete().eq('id', id);
                  fetchData();
                }}
                onConvertBooking={(booking) => {
                  setFormData({
                    client: booking.client,
                    totalValue: booking.estimatedValue || 0,
                    date: booking.date
                  });
                  setView('ADD_FREIGHT');
                }}
              />
            </motion.div>
          )}

          {view === 'ADD_FREIGHT' && (
            <motion.div key="add-freight" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <AddFreight
                user={currentUser}
                settings={settings}
                clients={clients}
                vehicles={vehicles}
                onSave={async (f) => {
                  if (!currentUser) return;
                  try {
                    // Strict separation: Check if ID exists and is valid (not empty)
                    if (f.id && f.id.length > 10) {
                      // Update existing freight
                      const { error } = await supabase.from('freights').update({
                        date: f.date,
                        client: f.client,
                        total_value: f.totalValue,
                        company_value: f.companyValue,
                        driver_value: f.driverValue,
                        reserve_value: f.reserveValue,
                        status: f.status,
                        received_value: f.receivedValue,
                        pending_value: f.pendingValue,
                        due_date: f.dueDate,
                        origin: f.origin,
                        destination: f.destination,
                        distance_km: f.distance_km ?? null,
                        description: f.description,
                        payment_method: f.paymentMethod,
                        client_doc: f.clientDoc,
                        bank_account_id: f.bank_account_id || null,
                        vehicle_id: f.vehicle_id || null,
                        distribution: f.distribution // New dynamic field
                      }).eq('id', f.id);
                      if (error) throw error;
                    } else {
                      // Plano gratuito: limite de fretes por mês
                      if (!isActive && countFreightsThisMonth(freights) >= FREE_MONTHLY_FREIGHTS) {
                        handleOpenUpgrade('LIMIT');
                        return;
                      }
                      // Insert new freight (sem internet, fica na fila do celular)
                      const freightResult = await offlineQueue.insertOrQueue('freights', {
                        id: newId(),
                        user_id: currentUser.id,
                        date: f.date,
                        client: f.client,
                        total_value: f.totalValue,
                        company_value: f.companyValue,
                        driver_value: f.driverValue,
                        reserve_value: f.reserveValue,
                        status: f.status,
                        received_value: f.receivedValue,
                        pending_value: f.pendingValue,
                        due_date: f.dueDate,
                        origin: f.origin,
                        destination: f.destination,
                        distance_km: f.distance_km ?? null,
                        description: f.description,
                        payment_method: f.paymentMethod,
                        client_doc: f.clientDoc,
                        bank_account_id: f.bank_account_id || null,
                        vehicle_id: f.vehicle_id || null,
                        distribution: f.distribution // New dynamic field
                      }, `Frete ${f.client || ''} ${formatCurrency(f.totalValue)}`.replace(/\s+/g, ' '));

                      if (freightResult === 'queued') {
                        toastSuccess('Sem internet: o frete ficou salvo no celular e será enviado quando o sinal voltar.');
                      } else if (f.vehicle_id && f.distance_km) {
                        const vehicle = vehicles.find(v => v.id === f.vehicle_id);
                        if (vehicle) {
                          const { error: kmError } = await supabase.from('vehicles').update({
                            plate: vehicle.plate,
                            brand: vehicle.brand,
                            model: vehicle.model,
                            year: vehicle.year,
                            status: vehicle.status,
                            driver_name: vehicle.driver_name,
                            driver_id: vehicle.driver_id,
                            current_km: vehicle.current_km + f.distance_km
                          }).eq('id', vehicle.id);
                          if (kmError) console.error('Failed to sync vehicle km:', kmError);
                          else await supabase.from('vehicle_odometer_readings').insert([{
                            user_id: currentUser.id,
                            vehicle_id: vehicle.id,
                            km: vehicle.current_km + f.distance_km,
                            reading_date: f.date,
                            source: 'freight',
                          }]);
                        }
                      }
                    }

                    fetchData();
                    setView('DASHBOARD');
                  } catch (error: any) {
                    console.error("Erro ao salvar:", error);
                    if (error.message && error.message.includes('Limite do Plano Gratuito')) {
                      handleOpenUpgrade('LIMIT');
                    } else {
                      toastError("Erro ao salvar: " + (error.message || "Tente novamente."));
                    }
                  }
                }}
                onCancel={() => setView('DASHBOARD')}
                initialData={formData}
              />
            </motion.div>
          )}

          {view === 'ADD_EXPENSE' && (
            <motion.div key="add-expense" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <AddExpense
                user={currentUser}
                vehicles={vehicles}
                mode={expenseMode}
                expenses={expenses}
                onSave={async (e) => {
                  if (!currentUser) return;
                  const expenseResult = await offlineQueue.insertOrQueue('expenses', {
                    id: newId(),
                    user_id: currentUser.id,
                    date: e.date,
                    description: e.description,
                    value: e.value,
                    source: e.source,
                    category: e.category,
                    bank_account_id: e.bank_account_id || null,
                    vehicle_id: e.vehicle_id || null,
                    liters: e.liters || null,
                    odometer_km: e.odometer_km || null
                  }, `${e.description} ${formatCurrency(e.value)}`).catch((err) => { toastError('Erro ao salvar: ' + (err?.message || 'tente novamente')); return 'error' as const; });
                  if (expenseResult === 'error') return;
                  if (expenseResult === 'queued') {
                    toastSuccess('Sem internet: a despesa ficou salva no celular e será enviada quando o sinal voltar.');
                    setView('DASHBOARD');
                    return;
                  }

                  // Abastecimento com KM informado tambem conta como uma
                  // leitura de odometro (Fase 2) - mesma logica de
                  // sincronismo usada em manutencao/frete (so avanca, nunca
                  // reduz current_km sem ser uma correcao explicita).
                  if (e.category === 'FUEL' && e.vehicle_id && e.odometer_km) {
                    const vehicle = vehicles.find(v => v.id === e.vehicle_id);
                    if (vehicle) {
                      if (e.odometer_km > vehicle.current_km) {
                        await supabase.from('vehicles').update({
                          plate: vehicle.plate,
                          brand: vehicle.brand,
                          model: vehicle.model,
                          year: vehicle.year,
                          status: vehicle.status,
                          driver_name: vehicle.driver_name,
                          driver_id: vehicle.driver_id,
                          current_km: e.odometer_km
                        }).eq('id', vehicle.id);
                      }
                      await supabase.from('vehicle_odometer_readings').insert([{
                        user_id: currentUser.id,
                        vehicle_id: e.vehicle_id,
                        km: e.odometer_km,
                        reading_date: e.date,
                        source: 'fuel',
                      }]);
                    }
                  }

                  fetchData();
                  setView('DASHBOARD');
                }}
                onCancel={() => setView('DASHBOARD')}
              />
            </motion.div>
          )}

          {view === 'HISTORY' && (
            <motion.div key="history" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <History
                freights={freights}
                expenses={expenses}
                extraIncomes={extraIncomes}
                accountsPayable={historyBills}
                onDeleteExtraIncome={async (id) => {
                  if (!currentUser) return;
                  await supabase.from('entradas_extras').delete().eq('id', id);
                  fetchData();
                }}
                onDeleteFreight={async (id) => {
                  if (!currentUser) return;
                  await supabase.from('freights').delete().eq('id', id);
                  fetchData();
                }}
                onDeleteExpense={async (id) => {
                  if (!currentUser) return;
                  await supabase.from('expenses').delete().eq('id', id);
                  fetchData();
                }}
                onEditFreight={(f) => { setFormData(f); setView('ADD_FREIGHT'); }}
                onScanFreight={scannerEnabled ? (f) => openScanner(f.client) : undefined}
                settings={settings}
                isPremium={isActive}
                onRequestUpgrade={() => handleOpenUpgrade('FEATURE')}
              />
            </motion.div>
          )}

          {view === 'RECEIVABLES' && (
            <motion.div key="receivables" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <Schedule
                freights={freights}
                clients={clients}
                issuerName={settings.issuerName}
                onReceivePayment={async (freightId) => {
                  try {
                    const f = freights.find(item => item.id === freightId);
                    if (f && currentUser) {
                      await supabase.from('freights').update({
                        status: 'PAID',
                        received_value: f.totalValue,
                        pending_value: 0,
                        due_date: null
                      }).eq('id', freightId);
                      fetchData();
                    }
                  } catch (error) {
                    console.error("Erro ao salvar recebimento:", error);
                    toastError("Erro ao salvar no banco de dados.");
                  }
                }}
                accountsPayable={accountsPayable}
                onAddAccountPayable={async (acc) => {
                  if (!currentUser) return;
                  const { data, error } = await supabase.from('contas_a_pagar').insert([{
                    ...acc,
                    user_id: currentUser.id
                  }]).select();
                  if (data) fetchData();
                }}
                onDeleteAccountPayable={async (id) => {
                  if (!currentUser) return;
                  await supabase.from('contas_a_pagar').delete().eq('id', id);
                  fetchData();
                }}
                onUpdateAccountPayable={async (acc) => {
                  if (!currentUser) return;
                  const { error } = await supabase.from('contas_a_pagar').update({
                    description: acc.description,
                    value: acc.value,
                    due_date: acc.due_date,
                    recurrence: acc.recurrence,
                    status: acc.status
                  }).eq('id', acc.id);
                  if (error) {
                    console.error("Error updating account payable:", error);
                    throw error;
                  }
                  fetchData();
                }}
                onToggleAccountPayableStatus={async (acc, source) => {
                  if (!currentUser) return;
                  const newStatus = acc.status === 'aberto' ? 'pago' : 'aberto';
                  await supabase.from('contas_a_pagar').update({
                    status: newStatus,
                    payment_source: newStatus === 'pago' ? source : null
                  }).eq('id', acc.id);
                  fetchData();
                }}
              />
            </motion.div>
          )}

          {view === 'CALCULATOR' && (
            <motion.div key="calculator" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <FreightCalculator onCancel={() => setView('DASHBOARD')} onRegister={(d) => { setFormData(d); setView('ADD_FREIGHT'); }} />
            </motion.div>
          )}



          {view === 'GOALS' && (
            <motion.div key="goals" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <MonthlyGoal
                freights={freights}
                settings={settings}
                onUpdateSettings={async (s) => {
                  if (!currentUser) return;
                  setSettings(s);
                  await supabase.from('settings').upsert({
                    user_id: currentUser.id,
                    theme: s.theme,
                    default_company_percent: s.defaultCompanyPercent,
                    default_driver_percent: s.defaultDriverPercent,
                    default_reserve_percent: s.defaultReservePercent,
                    monthly_goal: s.monthlyGoal,
                    issuer_name: s.issuerName,
                    issuer_doc: s.issuerDoc,
                    issuer_phone: s.issuerPhone,
                    issuer_address_street: s.issuerAddressStreet,
                    issuer_address_number: s.issuerAddressNumber,
                    issuer_address_neighborhood: s.issuerAddressNeighborhood,
                    issuer_address_city: s.issuerAddressCity,
                    issuer_address_state: s.issuerAddressState,
                    issuer_address_zip: s.issuerAddressZip,
                    issuer_logo_url: s.issuerLogoUrl,
                    custom_percentages: s.customPercentages // New dynamic field
                  }, { onConflict: 'user_id' });
                }}
                onBack={() => setView('DASHBOARD')}
              />
            </motion.div>
          )}

          {view === 'SETTINGS' && (
            <motion.div key="settings" variants={viewVariants} initial="initial" animate="animate" exit="exit" className="space-y-6">
              <Settings
                settings={settings}
                user={currentUser}
                onSave={async (s) => {
                  if (!currentUser) return;
                  setSettings(s);
                  const { error } = await supabase.from('settings').upsert({
                    user_id: currentUser.id,
                    theme: s.theme,
                    default_company_percent: s.defaultCompanyPercent,
                    default_driver_percent: s.defaultDriverPercent,
                    default_reserve_percent: s.defaultReservePercent,
                    monthly_goal: s.monthlyGoal,
                    issuer_name: s.issuerName,
                    issuer_doc: s.issuerDoc,
                    issuer_phone: s.issuerPhone,
                    issuer_address_street: s.issuerAddressStreet,
                    issuer_address_number: s.issuerAddressNumber,
                    issuer_address_neighborhood: s.issuerAddressNeighborhood,
                    issuer_address_city: s.issuerAddressCity,
                    issuer_address_state: s.issuerAddressState,
                    issuer_address_zip: s.issuerAddressZip,
                    issuer_logo_url: s.issuerLogoUrl,
                    custom_percentages: s.customPercentages // New dynamic field
                  }, { onConflict: 'user_id' });

                  if (error) {
                    console.error("Error saving settings to Supabase:", error);
                    throw error;
                  }
                }}
                onNavigate={setView}
                onOpenTour={() => setShowTour(true)}
                onLogout={handleLogout}
                onUpdateUser={async (u) => {
                  // We refresh profile to get latest data from DB (changes_used, url)
                  if (currentUser) fetchUserProfile(currentUser.id);
                }}
              />
            </motion.div>
          )}



          {view === 'SUPPORT' && (
            <motion.div key="support" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <Support user={currentUser!} onBack={() => setView('SETTINGS')} />
            </motion.div>
          )}

          {view === 'PARTNERS' && currentUser && (
            <motion.div key="partners" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              {partnersV2Enabled(currentUser.role)
                ? <Partners user={currentUser} onBack={() => setView('SETTINGS')} />
                : <PartnersClassic user={currentUser} onBack={() => setView('SETTINGS')} />}
            </motion.div>
          )}

          {showSuccessModal && (
            <PaymentSuccessModal onClose={() => setShowSuccessModal(false)} />
          )}

          {showPrivacyModal && currentUser && (
            <PrivacyModal
              userId={currentUser.id}
              onAccept={() => {
                setShowPrivacyModal(false);
                // Update local user state instantly to prevent flicker
                setCurrentUser(prev => prev ? ({ ...prev, privacy_accepted: true }) : null);
              }}
            />
          )}

          {view === 'FREIGHT_INTEGRATION' && (
            <FreightIntegration
              freights={freights}
              ofretejaFreights={ofretejaFreights}
              onApprove={handleApproveOFreteja}
              onReject={handleRejectOFreteja}
              onCancel={handleCancelOFreteja}
              onBack={() => setView('DASHBOARD')}
            />
          )}

          {view === 'CLIENTS' && (
            <motion.div key="clients" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <Clients
                clients={clients}
                freights={freights}
                issuerName={settings.issuerName}
                onSaveClient={handleSaveClient}
                onDeleteClient={handleDeleteClient}
                onBack={() => setView('DASHBOARD')}
              />
            </motion.div>
          )}

          {view === 'DRIVERS' && (
            <motion.div key="drivers" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <Drivers
                drivers={drivers}
                onSaveDriver={handleSaveDriver}
                onDeleteDriver={handleDeleteDriver}
                onBack={() => setView('FLEET')}
              />
            </motion.div>
          )}

          {view === 'FLEET' && (
            <motion.div key="fleet" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <Fleet
                vehicles={vehicles}
                maintenanceLogs={maintenanceLogs}
                expenses={expenses}
                drivers={drivers}
                onManageDrivers={() => setView('DRIVERS')}
                onAddVehicle={async (v) => {
                  if (!currentUser) return;
                  const { error } = await supabase.from('vehicles').insert([{ ...v, user_id: currentUser.id }]);
                  if (error) throw error;
                  fetchData();
                }}
                onEditVehicle={async (v) => {
                  const { error } = await supabase.from('vehicles').update({
                    plate: v.plate,
                    brand: v.brand,
                    model: v.model,
                    year: v.year,
                    current_km: v.current_km,
                    status: v.status,
                    driver_name: v.driver_name,
                    driver_id: v.driver_id
                  }).eq('id', v.id);
                  if (error) throw error;
                  fetchData();
                }}
                onDeleteVehicle={async (id) => {
                  const { error } = await supabase.from('vehicles').delete().eq('id', id);
                  if (error) throw error;
                  fetchData();
                }}
                onViewDetails={(v) => { setSelectedVehicle(v); setView('VEHICLE_DETAILS'); }}
                onBack={() => setView('DASHBOARD')}
              />
            </motion.div>
          )}

          {view === 'VEHICLE_DETAILS' && selectedVehicle && (
            <motion.div key="vehicle-details" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <VehicleDetails
                vehicle={selectedVehicle}
                maintenanceLogs={maintenanceLogs}
                freights={freights}
                expenses={expenses}
                inspections={vehicleInspections}
                drivers={drivers}
                plans={maintenancePlans}
                odometerReadings={odometerReadings}
                onAddInspection={async (i) => {
                  if (!currentUser) return;
                  const { data, error } = await supabase.from('vehicle_inspections')
                    .insert([{ ...i, user_id: currentUser.id }])
                    .select()
                    .single();
                  if (error) throw error;

                  // Todo item marcado como reprovado gera uma pendencia
                  // aberta vinculada a essa inspecao - o checklist em si nao
                  // muda, a decisao do que fazer com a pendencia (resolver,
                  // vincular a uma manutencao) fica sempre com o usuario.
                  const failedItems = Object.entries(i.items).filter(([, ok]) => !ok).map(([item]) => item);
                  if (failedItems.length > 0 && data) {
                    await supabase.from('vehicle_inspection_issues').insert(
                      failedItems.map(item => ({
                        user_id: currentUser.id,
                        vehicle_id: i.vehicle_id,
                        inspection_id: data.id,
                        item,
                      }))
                    );
                  }

                  fetchData();
                }}
                onUpdateIssue={async (id, patch) => {
                  const updateObj: Record<string, unknown> = { ...patch };
                  if ('status' in patch) {
                    updateObj.resolved_at = patch.status === 'resolvida' ? new Date().toISOString() : null;
                  }
                  const { error } = await supabase.from('vehicle_inspection_issues').update(updateObj).eq('id', id);
                  if (error) throw error;
                  fetchData();
                }}
                issues={inspectionIssues}
                documents={vehicleDocuments}
                onAddDocument={async (d) => {
                  if (!currentUser) return;
                  const { error } = await supabase.from('vehicle_documents').insert([{ ...d, user_id: currentUser.id }]);
                  if (error) throw error;
                  fetchData();
                }}
                onDeleteDocument={async (id) => {
                  const { error } = await supabase.from('vehicle_documents').delete().eq('id', id);
                  if (error) throw error;
                  fetchData();
                }}
                onAddOdometerReading={async (r) => {
                  if (!currentUser) return;
                  const { error } = await supabase.from('vehicle_odometer_readings').insert([{ ...r, user_id: currentUser.id }]);
                  if (error) throw error;

                  const vehicle = vehicles.find(v => v.id === r.vehicle_id);
                  if (vehicle) {
                    const shouldSync = r.source === 'correction' ? r.km !== vehicle.current_km : r.km > vehicle.current_km;
                    if (shouldSync) {
                      const { error: kmError } = await supabase.from('vehicles').update({
                        plate: vehicle.plate,
                        brand: vehicle.brand,
                        model: vehicle.model,
                        year: vehicle.year,
                        status: vehicle.status,
                        driver_name: vehicle.driver_name,
                        driver_id: vehicle.driver_id,
                        current_km: r.km
                      }).eq('id', vehicle.id);
                      if (kmError) console.error('Failed to sync vehicle km:', kmError);
                    }
                  }
                  fetchData();
                }}
                onBack={() => { setSelectedVehicle(null); setView('FLEET'); }}
                onEditVehicle={() => setView('FLEET')}
                onDeleteLog={async (id) => {
                  const deletedLog = maintenanceLogs.find(l => l.id === id);
                  const { error } = await supabase.from('maintenance_logs').delete().eq('id', id);
                  if (error) throw error;
                  await deleteMaintenanceBill(id);

                  if (currentUser && deletedLog && (deletedLog.next_revision_km || deletedLog.next_revision_date)) {
                    const remaining = maintenanceLogs
                      .filter(l => l.vehicle_id === deletedLog.vehicle_id && l.id !== id && (l.next_revision_km || l.next_revision_date))
                      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                    const next = remaining[0];
                    await supabase.from('vehicle_maintenance_plans').upsert({
                      user_id: currentUser.id,
                      vehicle_id: deletedLog.vehicle_id,
                      next_revision_km: next?.next_revision_km ?? null,
                      next_revision_date: next?.next_revision_date ?? null,
                      updated_at: new Date().toISOString(),
                    }, { onConflict: 'vehicle_id' });
                  }

                  fetchData();
                }}
              />
            </motion.div>
          )}

          {view === 'MAINTENANCE' && (
            <motion.div key="maintenance" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <MaintenanceLogs
                logs={maintenanceLogs}
                vehicles={vehicles}
                plans={maintenancePlans}
                bills={accountsPayable}
                onAddLog={async (l, payment) => {
                  if (!currentUser) return;
                  const id = newId();
                  const { error } = await supabase.from('maintenance_logs').insert([{ ...l, id, user_id: currentUser.id }]);
                  if (error) throw error;

                  // Lança no Contas com o mesmo id da manutenção. Se só esta parte
                  // falhar, a manutenção continua salva e o usuário é avisado.
                  const bill = billForMaintenance({ ...l, id }, payment, vehicles.find(v => v.id === l.vehicle_id)?.plate);
                  if (bill) {
                    const { error: billError } = await supabase.from('contas_a_pagar').insert([{ ...bill, user_id: currentUser.id }]);
                    if (billError) {
                      console.error('Failed to create maintenance bill:', billError);
                      toastError('A manutenção foi salva, mas não entrou no Contas. Lance por lá.');
                    } else {
                      toastSuccess(bill.status === 'pago' ? 'Manutenção salva e saída lançada no Contas.' : 'Manutenção salva. A conta está em Contas, na aba A pagar.');
                    }
                  }

                  if (l.km_at_service) {
                    const vehicle = vehicles.find(v => v.id === l.vehicle_id);
                    if (vehicle) {
                      if (l.km_at_service > vehicle.current_km) {
                        const { error: kmError } = await supabase.from('vehicles').update({
                          plate: vehicle.plate,
                          brand: vehicle.brand,
                          model: vehicle.model,
                          year: vehicle.year,
                          status: vehicle.status,
                          driver_name: vehicle.driver_name,
                          driver_id: vehicle.driver_id,
                          current_km: l.km_at_service
                        }).eq('id', vehicle.id);
                        if (kmError) console.error('Failed to sync vehicle km:', kmError);
                      }
                      await supabase.from('vehicle_odometer_readings').insert([{
                        user_id: currentUser.id,
                        vehicle_id: l.vehicle_id,
                        km: l.km_at_service,
                        reading_date: l.date,
                        source: 'maintenance',
                      }]);
                    }
                  }

                  // Atualiza o vencimento de revisao do veiculo (1 por
                  // veiculo) so quando esta manutencao informou um proximo
                  // vencimento - se nao informou, o vencimento anterior
                  // continua valendo.
                  if (l.next_revision_km || l.next_revision_date) {
                    await supabase.from('vehicle_maintenance_plans').upsert({
                      user_id: currentUser.id,
                      vehicle_id: l.vehicle_id,
                      next_revision_km: l.next_revision_km ?? null,
                      next_revision_date: l.next_revision_date ?? null,
                      updated_at: new Date().toISOString(),
                    }, { onConflict: 'vehicle_id' });
                  }

                  fetchData();
                }}
                onDeleteLog={async (id) => {
                  const deletedLog = maintenanceLogs.find(l => l.id === id);
                  const { error } = await supabase.from('maintenance_logs').delete().eq('id', id);
                  if (error) throw error;
                  await deleteMaintenanceBill(id);

                  // Se o log excluido era a fonte do vencimento atual,
                  // recalcula a partir do log restante mais recente que
                  // ainda tenha vencimento informado (mesma regra do
                  // backfill), em vez de deixar o plano desatualizado.
                  if (currentUser && deletedLog && (deletedLog.next_revision_km || deletedLog.next_revision_date)) {
                    const remaining = maintenanceLogs
                      .filter(l => l.vehicle_id === deletedLog.vehicle_id && l.id !== id && (l.next_revision_km || l.next_revision_date))
                      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                    const next = remaining[0];
                    await supabase.from('vehicle_maintenance_plans').upsert({
                      user_id: currentUser.id,
                      vehicle_id: deletedLog.vehicle_id,
                      next_revision_km: next?.next_revision_km ?? null,
                      next_revision_date: next?.next_revision_date ?? null,
                      updated_at: new Date().toISOString(),
                    }, { onConflict: 'vehicle_id' });
                  }

                  fetchData();
                }}
                onBack={() => setView('DASHBOARD')}
              />
            </motion.div>
          )}



          {view === 'DELIVERY_ROUTE' && currentUser && routesEnabled && (
            <motion.div key="delivery-route" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <DeliveryRoute
                user={currentUser}
                hasRoutesPlan={hasRoutes}
                expenses={expenses}
                freights={freights}
                settings={settings}
                onBack={() => setView('DASHBOARD')}
                onUpgrade={() => setView('PAYMENT')}
                onCloseDay={handleCloseRouteDay}
              />
            </motion.div>
          )}

          {view === 'SCANNER' && currentUser && canScan && (
            <motion.div key="scanner" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <DocumentScanner userId={currentUser.id} client={scanClient} onBack={() => setView(scanClient ? 'HISTORY' : 'DASHBOARD')} />
            </motion.div>
          )}

          {view === 'FINANCIAL' && currentUser && (
            <motion.div key="financial" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <BankAccounts user={currentUser} />
            </motion.div>
          )}

          {view === 'NOTICES' && currentUser && (
            <motion.div key="notices" variants={viewVariants} initial="initial" animate="animate" exit="exit">
              <NoticesCenter user={currentUser} onBack={() => setView('DASHBOARD')} />
            </motion.div>
          )}
        </AnimatePresence>
        </Suspense>

        {currentUser && (
          <MandatoryNoticeModal user={currentUser} />
        )}
        {currentUser && (
          <UpdateModal user={currentUser} />
        )}
        {currentUser && !showPrivacyModal && showTour && (
          <AppTour
            hasFreight={freights.length > 0}
            onClose={() => {
              setShowTour(false);
              // Conta nova não precisa da janela de Novidades depois do tour.
              try { localStorage.setItem('control_frete_novidades_vistas', WHATS_NEW_VERSION); } catch { /* sem armazenamento */ }
            }}
            onAddFreight={() => {
              if (!isActive && countFreightsThisMonth(freights) >= FREE_MONTHLY_FREIGHTS) return handleOpenUpgrade('LIMIT');
              setFormData(undefined); setView('ADD_FREIGHT');
            }}
          />
        )}
        {currentUser && !showPrivacyModal && !showTour && (
          <WhatsNewModal isPremium={!!currentUser.isPremium} onUpgrade={() => setView('PAYMENT')} />
        )}
        <UpgradeModal
          isOpen={upgradeModal.open}
          title={upgradeModal.title}
          description={upgradeModal.description}
          onClose={() => setUpgradeModal(prev => ({ ...prev, open: false }))}
          onUpgrade={() => {
            setUpgradeModal(prev => ({ ...prev, open: false }));
            setView('PAYMENT');
          }}
        />
        {showFreightNotice && (
          <FreightNoticeModal onClose={() => setShowFreightNotice(false)} />
        )}
      </Layout>
    </>

  );
};