
export interface PercentageCategory {
  id: string;
  label: string;
  percent: number;
}

export interface Freight {
  id: string;
  date: string; // ISO Date string
  client: string;
  totalValue: number;

  // Distribution values (Calculated based on Total)
  companyValue: number;
  driverValue: number;
  reserveValue: number;

  // Percentages
  companyPercent: number;
  driverPercent: number;
  reservePercent: number;

  // Payment Status
  status: 'PAID' | 'PARTIAL' | 'PENDING';
  receivedValue: number; // Amount actually received (Cash flow)
  pendingValue: number;  // Amount to receive (Receivable)
  dueDate?: string;      // Date to receive the pending amount

  // Advanced Receipt Details
  origin?: string;
  destination?: string;
  distance_km?: number;
  description?: string;
  paymentMethod?: string;
  clientDoc?: string;
  bank_account_id?: string | null;
  vehicle_id?: string | null;
  distribution?: Array<PercentageCategory & { value: number }>;
  created_at?: string;
}

export interface OFretejaFreight {
  id: string;
  empresa_id: string;
  origin_cep: string;
  origin_address: string;
  origin_number: string;
  origin_complement?: string;
  delivery_cep: string;
  delivery_address: string;
  delivery_number: string;
  delivery_complement?: string;
  stops: Array<{ cep: string; address: string; number: string; complement?: string }>;
  vehicle_category_id: string;
  weight: number;
  contact_phone?: string;
  date: string;
  description?: string;
  status: 'AGUARDANDO_ANALISE' | 'AGUARDANDO_APROVACAO' | 'APROVADO' | 'REPROVADO' | 'IMPORTED' | 'CANCELLED';
  created_at: string;
  distance_km?: number;
  estimated_value?: number;
  rejection_reason?: string;
  // Extended info for join
  empresas_ofreteja?: { name: string; email: string; phone?: string };
  categorias_veiculos?: { name: string; capacity: string };
}

export interface Booking {
  id: string;
  date: string;
  client: string;
  time?: string;
  estimatedValue?: number;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
}

export type ExpenseSource = 'COMPANY' | 'DRIVER' | 'RESERVE';

export type ExpenseCategory = 'FUEL' | 'MAINTENANCE' | 'TOLL' | 'FOOD' | 'OTHER';

export interface Expense {
  id: string;
  date: string;
  description: string;
  value: number;
  source: ExpenseSource;
  category?: ExpenseCategory;
  bank_account_id?: string | null;
  vehicle_id?: string | null;
  liters?: number | null;
  odometer_km?: number | null;
}

export interface User {
  id: string;
  name: string;
  cpf: string;
  email: string;
  password: string;
  createdAt: string; // ISO Date do cadastro
  isPremium: boolean; // Status da assinatura
  plano?: 'free' | 'pro';
  status_assinatura?: 'ativa' | 'cancelada' | 'inadimplente';

  // Referral System
  profile_photo_url?: string;
  profile_photo_changes_used?: number;
  premiumUntil?: string; // ISO Date string
  rotasUntil?: string | null; // PRO Entregas (gestor de rotas) vale até esta data
  lastPaymentId?: string;
  trialStart?: string; // ISO Date string
  trialEnd?: string; // ISO Date string
  role?: 'user' | 'admin';
  account_status?: 'active' | 'suspended' | 'banned';
  privacy_accepted?: boolean;
  privacy_accepted_at?: string; // ISO Date string
  referrer_id?: string;
  referral_code?: string;
  partner_code?: string;
}

export interface GoalHistoryEntry {
  month: string; // YYYY-MM
  goal: number;
  achieved: number;
}

export interface AppSettings {
  defaultCompanyPercent: number;
  defaultDriverPercent: number;
  defaultReservePercent: number;
  theme: 'light' | 'dark';
  monthlyGoal?: number;
  monthlyGoalDeadline?: string;
  goalHistory?: GoalHistoryEntry[];

  // Receipt Issuer Details
  issuerName?: string;
  issuerDoc?: string;
  issuerPhone?: string;

  // Address Details
  issuerAddressStreet?: string;
  issuerAddressNumber?: string;
  issuerAddressNeighborhood?: string;
  issuerAddressCity?: string;
  issuerAddressState?: string;
  issuerAddressZip?: string;
  issuerLogoUrl?: string;
  customPercentages?: PercentageCategory[];
}

export interface Driver {
  id: string;
  user_id: string;
  name: string;
  phone?: string;
  cnh?: string;
  cnh_expiry_date?: string | null;
  cnh_alert_days_before?: number;
  cnh_alert_at?: string | null;
  created_at: string;
}

export interface Client {
  id: string;
  user_id: string;
  name: string;
  doc?: string;
  phone?: string;
  email?: string;
  street?: string;
  number?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  zip?: string;
  created_at: string;
}

export type ViewState = 'DASHBOARD' | 'ADD_FREIGHT' | 'ADD_EXPENSE' | 'HISTORY' | 'RECEIVABLES' | 'SETTINGS' | 'CALCULATOR' | 'AGENDA' | 'GOALS' | 'PAYMENT' | 'ADMIN' | 'SUPPORT' | 'NOTICES' | 'FREIGHT_INTEGRATION' | 'CLIENTS' | 'FLEET' | 'VEHICLE_DETAILS' | 'MAINTENANCE' | 'FINANCIAL' | 'PARTNERS' | 'DRIVERS' | 'DELIVERY_ROUTE' | 'SCANNER';

export interface BankAccount {
  id: string;
  user_id: string;
  name: string;
  bank_code?: string;
  color: string;
  initial_balance: number;
  current_balance?: number; // Calculated on frontend or view
  created_at: string;
}

export interface DashboardStats {
  monthTotal: number;
  weekTotal: number;
  companyMonth: number;
  driverMonth: number;
  reserveMonth: number;
  distributionMonth: Record<string, number>; // Dynamic categories: id -> value
  receivedMonth: number;
  expenseMonth: number;
  extraMonth: number;
  netProfit: number;
  netCompany: number;
  netDriver: number;
  netReserve: number;
  netDistribution: Record<string, number>; // Dynamic categories: id -> netValue
  previousMonthTotal: number;
}

export interface AccountPayable {
  id: string;
  description: string;
  value: number;
  due_date: string; // ISO Date "YYYY-MM-DD"
  status: 'aberto' | 'pago';
  recurrence: 'unica' | 'mensal' | 'semanal';
  user_id: string;
  payment_source?: ExpenseSource;
}

export interface SupportTicket {
  id: string;
  user_id: string;
  title: string;
  category: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high';
  admin_reply?: string;
  attachment_url?: string;
  created_at: string;
  updated_at: string;
}

export interface Partner {
  id: string;
  name: string;
  category: string;
  description?: string;
  logo_url?: string;
  cover_image_url?: string;
  whatsapp_phone?: string;
  website_url?: string;
  city?: string;
  state?: string;
  is_featured: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PartnerOffer {
  id: string;
  partner_id: string;
  title: string;
  description?: string;
  rules?: string;
  valid_until?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PartnerLead {
  id: string;
  user_id: string;
  partner_id: string;
  offer_id?: string;
  user_name?: string;
  user_phone?: string;
  user_partner_code?: string;
  status: 'novo' | 'contatado' | 'convertido' | 'descartado';
  admin_notes?: string;
  created_at: string;
  updated_at: string;
}

export interface AdminLog {
  id: string;
  admin_id: string;
  action: string;
  target_type: 'user' | 'support_ticket' | 'system';
  target_id?: string;
  description: string;
  created_at: string;
}

export interface PlatformNotice {
  id: string;
  title: string;
  summary?: string;
  content: string;
  level: 'info' | 'important' | 'critical';
  is_mandatory: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NoticeRead {
  id: string;
  notice_id: string;
  user_id: string;
  read_at: string;
}

export interface AccountActivityLog {
  id: string;
  user_id: string;
  action: string;
  actor: 'user' | 'admin' | 'system';
  created_at: string;
}

export interface ExtraIncome {
  id: string;
  user_id: string;
  date: string;
  description: string;
  value: number;
  source: ExpenseSource;
  created_at: string;
  bank_account_id?: string | null;
}

export type VehicleStatus = 'ativo' | 'em_manutencao' | 'vendido' | 'inativo';

export interface Vehicle {
  id: string;
  user_id: string;
  plate: string;
  brand?: string;
  model: string;
  year?: number;
  current_km: number;
  status?: VehicleStatus;
  driver_name?: string | null;
  driver_id?: string | null;
  created_at: string;
}

export type MaintenanceCategory = 'OIL' | 'TIRES' | 'BRAKES' | 'ENGINE' | 'REVISION' | 'OTHER';

export interface MaintenanceLog {
  id: string;
  user_id: string;
  vehicle_id: string;
  date: string;
  description: string;
  category: MaintenanceCategory;
  km_at_service?: number;
  next_revision_km?: number;
  next_revision_date?: string;
  cost: number;
  created_at: string;
}

export interface VehicleInspection {
  id: string;
  user_id: string;
  vehicle_id: string;
  date: string;
  items: Record<string, boolean>;
  notes?: string;
  created_at: string;
}

export type OdometerSource = 'manual' | 'maintenance' | 'freight' | 'correction' | 'fuel';

export interface OdometerReading {
  id: string;
  user_id: string;
  vehicle_id: string;
  km: number;
  reading_date: string;
  source: OdometerSource;
  note?: string | null;
  created_at: string;
}

export interface VehicleMaintenancePlan {
  id: string;
  user_id: string;
  vehicle_id: string;
  next_revision_km?: number | null;
  next_revision_date?: string | null;
  updated_at: string;
}

export type IssueSeverity = 'baixa' | 'media' | 'alta';
export type IssueStatus = 'aberta' | 'em_andamento' | 'resolvida';

export interface InspectionIssue {
  id: string;
  user_id: string;
  vehicle_id: string;
  inspection_id: string;
  item: string;
  description?: string | null;
  severity: IssueSeverity;
  status: IssueStatus;
  maintenance_log_id?: string | null;
  photo_url?: string | null;
  resolved_at?: string | null;
  created_at: string;
}

export type VehicleDocumentType = 'seguro' | 'licenciamento' | 'ipva' | 'outro';

export interface VehicleDocument {
  id: string;
  user_id: string;
  vehicle_id: string;
  type: VehicleDocumentType;
  expiry_date: string;
  alert_days_before: number;
  last_alert_at?: string | null;
  notes?: string | null;
  created_at: string;
}


export interface PartnerApplication {
  id: string;
  company_name: string;
  contact_name: string;
  whatsapp: string;
  category: string;
  city?: string;
  state?: string;
  offer_idea?: string;
  status: 'novo' | 'em_conversa' | 'aprovado' | 'recusado';
  partner_id?: string;
  admin_notes?: string;
  created_at: string;
  updated_at: string;
}
