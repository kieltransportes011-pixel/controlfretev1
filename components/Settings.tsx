import React, { useState, useEffect, useMemo } from 'react';
import { AppSettings, User, ViewState, PercentageCategory, Freight } from '../types';
import {
  Info, FileText, Moon, Sun, Crown, CheckCircle, Shield, Camera, Loader2, MessageCircle, Megaphone, Users,
  AlertTriangle, Share, Copy, Handshake, ChevronRight, ChevronLeft, PieChart, Compass, Trash2, Plus, Minus, Eye, Lock, X, LogOut, Ticket,
} from 'lucide-react';
import { CouponRedeem } from './CouponRedeem';
import { supabase } from '../supabase';
import { getPlanPrices } from '../utils/blackFriday';
import { isStoreApp } from '../utils/platform';
import { maskPhone } from '../utils';
import { useSubscription } from '../hooks/useSubscription';
import { ActivityHistory } from './ActivityHistory';
import { useImageUpload } from '../hooks/useImageUpload';
import { useToast } from '../contexts/ToastContext';
import { ReceiptModal } from './ReceiptModal';
import {
  splitTotal, splitSummary, splitExample, clampPercent, SPLIT_COLORS, maskDoc, maskCEP, maskUF,
  receiptMissing, receiptSummary, initials, planBadge, sameJSON,
} from '../utils/settingsView';

interface SettingsProps {
  settings: AppSettings;
  user: User;
  onSave: (newSettings: AppSettings) => Promise<void>;
  onNavigate: (view: ViewState) => void;
  onUpdateUser?: (user: User) => Promise<void>;
  onOpenTour?: () => void;
  onLogout?: () => void;
}

type Page = 'MENU' | 'SPLIT' | 'RECEIPT' | 'REFERRAL' | 'SECURITY' | 'COUPON';

const defaultParts = (s: AppSettings): PercentageCategory[] => s.customPercentages || [
  { id: 'company', label: 'Empresa', percent: s.defaultCompanyPercent },
  { id: 'driver', label: 'Motorista', percent: s.defaultDriverPercent },
  { id: 'reserve', label: 'Reserva', percent: s.defaultReservePercent },
];

const receiptFromSettings = (s: AppSettings, userName?: string) => ({
  name: s.issuerName || userName || '',
  doc: s.issuerDoc || '',
  phone: s.issuerPhone ? maskPhone(s.issuerPhone) : '',
  street: s.issuerAddressStreet || '',
  number: s.issuerAddressNumber || '',
  neighborhood: s.issuerAddressNeighborhood || '',
  city: s.issuerAddressCity || '',
  state: s.issuerAddressState || '',
  zip: s.issuerAddressZip || '',
  logo: s.issuerLogoUrl || '',
});
type ReceiptForm = ReturnType<typeof receiptFromSettings>;

const inputCls = 'w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 outline-none focus:border-brand text-sm font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 placeholder:font-medium';
const missingCls = '!border-amber-300 !bg-amber-50 dark:!bg-amber-900/20 dark:!border-amber-700';
const labelCls = 'block text-[11px] font-extrabold text-slate-500 dark:text-slate-400 mb-1';
const cardCls = 'bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 shadow-sm';

const Row: React.FC<{ icon: React.ReactNode; iconBg: string; title: string; sub?: string; right?: React.ReactNode; onClick?: () => void; testId?: string }> = ({ icon, iconBg, title, sub, right, onClick, testId }) => {
  const inner = (
    <>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-extrabold text-slate-800 dark:text-white">{title}</p>
        {sub && <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">{sub}</p>}
      </div>
      {right}
      {onClick && <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />}
    </>
  );
  const cls = 'w-full flex items-center gap-3 px-3.5 py-3 text-left border-t border-slate-100 dark:border-slate-700/60 first:border-t-0';
  return onClick
    ? <button onClick={onClick} data-testid={testId} className={`${cls} hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors`}>{inner}</button>
    : <div className={cls} data-testid={testId}>{inner}</div>;
};

const Group: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section>
    <h2 className="px-1 mb-1.5 text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">{title}</h2>
    <div className={`${cardCls} overflow-hidden`}>{children}</div>
  </section>
);

export const Settings: React.FC<SettingsProps> = ({ settings, user, onSave, onNavigate, onUpdateUser, onOpenTour, onLogout }) => {
  const { isTrial, isActive, daysRemaining } = useSubscription(user);
  const { success: toastSuccess, error: toastError } = useToast();
  const avatarUpload = useImageUpload({ bucket: 'avatars', minDimension: 150 });
  const logoUpload = useImageUpload({ bucket: 'avatars', minDimension: 100 });

  const [page, setPage] = useState<Page>('MENU');
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // Divisão do frete e dados do recibo: rascunho local até a pessoa salvar.
  const savedParts = useMemo(() => defaultParts(settings), [settings]);
  // Contas criadas pelo Google podem não ter nome no perfil: usa o nome do recibo
  const displayName = (user?.name || '').trim() || (settings.issuerName || '').trim();
  const savedReceipt = useMemo(() => receiptFromSettings(settings, user?.name), [settings, user?.name]);
  const [parts, setParts] = useState<PercentageCategory[]>(savedParts);
  const [receipt, setReceipt] = useState<ReceiptForm>(savedReceipt);
  useEffect(() => { setParts(savedParts); }, [savedParts]);
  useEffect(() => { setReceipt(savedReceipt); }, [savedReceipt]);

  const total = splitTotal(parts);
  const splitDirty = !sameJSON(parts, savedParts);
  const receiptDirty = !sameJSON(receipt, savedReceipt);
  const dirty = (page === 'SPLIT' && splitDirty) || (page === 'RECEIPT' && receiptDirty);
  const missing = receiptMissing(savedReceipt);

  useEffect(() => { window.scrollTo({ top: 0 }); }, [page]);

  // Avisos não lidos
  const [unreadCount, setUnreadCount] = useState(0);
  useEffect(() => {
    const checkUnread = async () => {
      const { count: totalActive } = await supabase.from('platform_notices').select('id', { count: 'exact' }).eq('is_active', true);
      const { count: totalRead } = await supabase.from('notice_reads').select('id', { count: 'exact' }).eq('user_id', user.id);
      if (totalActive !== null && totalRead !== null) setUnreadCount(Math.max(0, totalActive - totalRead));
    };
    checkUnread();
  }, [user.id]);

  // Indique e ganhe
  const referralLink = user.referral_code ? `${window.location.origin}/?ref=${user.referral_code}` : '';
  const [linkCopied, setLinkCopied] = useState(false);
  const handleCopyReferralLink = async () => {
    if (!referralLink) return;
    await navigator.clipboard.writeText(referralLink);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };
  const handleShareReferralLink = async () => {
    if (!referralLink) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Control Frete', text: 'Use o Control Frete pra organizar seus fretes e despesas. Cadastre-se pelo meu link:', url: referralLink });
      } catch { /* cancelou */ }
    } else {
      handleCopyReferralLink();
    }
  };

  // Foto de perfil (mesma regra de antes: 3 trocas grátis)
  const changesUsed = user.profile_photo_changes_used || 0;
  const freeChangesRemaining = Math.max(0, 3 - changesUsed);
  const handleProfileUpload = async () => {
    try {
      const publicUrl = await avatarUpload.upload(`${user.id}.webp`);
      const { error: rpcError } = await supabase.rpc('update_profile_avatar', { new_photo_url: publicUrl, cost: 0 });
      if (rpcError) throw rpcError;
      if (onUpdateUser) await onUpdateUser({ ...user, profile_photo_url: publicUrl, profile_photo_changes_used: changesUsed + 1 });
      avatarUpload.cancel();
      toastSuccess('Foto de perfil atualizada com sucesso!');
    } catch (error: any) {
      console.error(error);
      toastError('Erro ao salvar foto: ' + (error.message || 'Erro desconhecido'));
    }
  };

  const handleLogoUpload = async () => {
    try {
      const publicUrl = await logoUpload.upload(`logos/${user.id}_logo.webp`);
      setReceipt(r => ({ ...r, logo: publicUrl }));
      logoUpload.cancel();
      toastSuccess('Logo carregada! Toque em "Salvar dados" para confirmar.');
    } catch (error: any) {
      console.error(error);
      toastError('Erro ao salvar logo: ' + (error.message || 'Erro desconhecido'));
    }
  };

  const saveSplit = async () => {
    if (total !== 100) { toastError(`A soma está em ${total}%. Precisa dar exatamente 100%.`); return; }
    try {
      setSaving(true);
      await onSave({
        ...settings,
        defaultCompanyPercent: parts.find(p => p.id === 'company')?.percent || 0,
        defaultDriverPercent: parts.find(p => p.id === 'driver')?.percent || 0,
        defaultReservePercent: parts.find(p => p.id === 'reserve')?.percent || 0,
        customPercentages: parts,
      });
      toastSuccess('Divisão salva!');
      setPage('MENU');
    } catch (error: any) {
      toastError('Falha ao salvar: ' + (error.message || 'Erro desconhecido'));
    } finally {
      setSaving(false);
    }
  };

  const receiptSettings = (r: ReceiptForm): AppSettings => ({
    ...settings,
    issuerName: r.name,
    issuerDoc: r.doc,
    issuerPhone: r.phone,
    issuerAddressStreet: r.street,
    issuerAddressNumber: r.number,
    issuerAddressNeighborhood: r.neighborhood,
    issuerAddressCity: r.city,
    issuerAddressState: r.state,
    issuerAddressZip: r.zip,
    issuerLogoUrl: r.logo,
  });

  const saveReceipt = async () => {
    try {
      setSaving(true);
      await onSave(receiptSettings(receipt));
      toastSuccess('Dados do recibo salvos!');
      setPage('MENU');
    } catch (error: any) {
      toastError('Falha ao salvar: ' + (error.message || 'Erro desconhecido'));
    } finally {
      setSaving(false);
    }
  };

  const goBack = () => {
    if (dirty) { setLeaveAsk(true); return; }
    setPage('MENU');
  };
  const discardAndLeave = () => {
    setParts(savedParts);
    setReceipt(savedReceipt);
    logoUpload.cancel();
    setLeaveAsk(false);
    setPage('MENU');
  };

  const updatePart = (id: string, updates: Partial<PercentageCategory>) => setParts(ps => ps.map(p => (p.id === id ? { ...p, ...updates } : p)));

  const badge = planBadge({ isActive, isTrial, daysRemaining, premiumUntil: user.premiumUntil });
  const prices = getPlanPrices();

  const sampleFreight: Freight = useMemo(() => ({
    id: 'exemplo', date: new Date().toISOString().slice(0, 10), client: 'Cliente de exemplo', totalValue: 1000,
    companyValue: 400, driverValue: 400, reserveValue: 200, companyPercent: 40, driverPercent: 40, reservePercent: 20,
    status: 'PAID', receivedValue: 1000, pendingValue: 0, origin: 'Campinas, SP', destination: 'Santos, SP', description: 'Frete de exemplo',
  } as Freight), []);

  // ---------- Subtelas ----------
  const subHeader = (title: string) => (
    <header className="space-y-1">
      <button onClick={goBack} className="flex items-center gap-1 -ml-1 text-sm font-extrabold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white" data-testid="voltar-ajustes">
        <ChevronLeft className="w-4 h-4" /> Ajustes
      </button>
      <h1 className="text-2xl font-black text-slate-800 dark:text-white">{title}</h1>
    </header>
  );

  const leaveModal = leaveAsk && (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white dark:bg-slate-800 w-full max-w-sm rounded-2xl p-6 shadow-2xl animate-slideUp">
        <div className="bg-amber-100 dark:bg-amber-900/30 p-3 rounded-full text-amber-600 w-fit mb-4"><AlertTriangle className="w-6 h-6" /></div>
        <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-2">Sair sem salvar?</h3>
        <p className="text-slate-600 dark:text-slate-400 text-sm mb-6">Você mudou alguma coisa aqui e ainda não salvou.</p>
        <div className="flex gap-3">
          <button onClick={discardAndLeave} className="flex-1 py-3 rounded-xl font-bold text-sm bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">Sair sem salvar</button>
          <button onClick={() => { setLeaveAsk(false); page === 'SPLIT' ? saveSplit() : saveReceipt(); }} disabled={page === 'SPLIT' && total !== 100} className="flex-1 py-3 rounded-xl font-bold text-sm bg-brand text-white disabled:opacity-50">Salvar</button>
        </div>
      </div>
    </div>
  );

  const saveButton = (label: string, onClick: () => void, disabled = false) => (
    <button
      onClick={onClick}
      disabled={disabled || saving}
      className="w-full py-3.5 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black text-sm uppercase tracking-wide disabled:opacity-50 flex items-center justify-center gap-2"
    >
      {saving && <Loader2 className="w-4 h-4 animate-spin" />} {label}
    </button>
  );

  if (page === 'SPLIT') {
    return (
      <div className="pb-24 space-y-4">
        {subHeader('Divisão do frete')}
        <div className={`${cardCls} p-4`}>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Como cada frete novo é dividido. Exemplo num frete de R$ 1.000:</p>
          <div className="flex h-3.5 rounded-full overflow-hidden my-3 bg-slate-100 dark:bg-slate-700">
            {parts.map((p, i) => <div key={p.id} style={{ width: `${Math.min(100, p.percent)}%`, background: SPLIT_COLORS[i % SPLIT_COLORS.length] }} />)}
          </div>
          {parts.map((p, i) => (
            <div key={p.id} className="flex items-center gap-2 py-2.5 border-t border-slate-100 dark:border-slate-700/60" data-testid={`parte-${p.id}`}>
              <span className="w-3 h-3 rounded shrink-0" style={{ background: SPLIT_COLORS[i % SPLIT_COLORS.length] }} />
              <div className="flex-1 min-w-0">
                <input
                  value={p.label}
                  onChange={e => updatePart(p.id, { label: e.target.value })}
                  aria-label="Nome da parte"
                  className="w-full bg-transparent text-sm font-extrabold text-slate-800 dark:text-white outline-none focus:underline"
                />
                <p className="text-[11px] font-bold text-slate-400">R$ {splitExample(p.percent).toLocaleString('pt-BR')}</p>
              </div>
              <button onClick={() => updatePart(p.id, { percent: clampPercent(p.percent - 5) })} aria-label={`Diminuir ${p.label}`} className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-200"><Minus className="w-4 h-4" /></button>
              <div className="relative w-14">
                <input
                  type="number"
                  inputMode="numeric"
                  value={p.percent}
                  onChange={e => updatePart(p.id, { percent: clampPercent(Number(e.target.value)) })}
                  aria-label={`Porcentagem ${p.label}`}
                  className="w-full text-center bg-transparent text-[15px] font-black text-slate-800 dark:text-white outline-none pr-3"
                />
                <span className="absolute right-0.5 top-1/2 -translate-y-1/2 text-sm font-black text-slate-400">%</span>
              </div>
              <button onClick={() => updatePart(p.id, { percent: clampPercent(p.percent + 5) })} aria-label={`Aumentar ${p.label}`} className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-200"><Plus className="w-4 h-4" /></button>
              {parts.length > 1 && (
                <button onClick={() => setParts(ps => ps.filter(x => x.id !== p.id))} aria-label={`Apagar ${p.label}`} className="w-8 h-8 flex items-center justify-center text-slate-300 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
              )}
            </div>
          ))}
          <button onClick={() => setParts(ps => [...ps, { id: `custom_${Date.now()}`, label: 'Nova parte', percent: 0 }])} className="flex items-center gap-1 text-xs font-black text-brand mt-1">
            <Plus className="w-3.5 h-3.5" /> Adicionar parte
          </button>
          <div className={`mt-3 text-xs font-extrabold rounded-xl py-2 text-center ${total === 100 ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-300' : 'text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300'}`} data-testid="soma-divisao">
            {total === 100 ? '✓ Soma 100%' : total < 100 ? `Soma ${total}%: faltam ${100 - total}%` : `Soma ${total}%: passou ${total - 100}%`}
          </div>
        </div>
        {saveButton('Salvar divisão', saveSplit, total !== 100 || !splitDirty)}
        {leaveModal}
      </div>
    );
  }

  if (page === 'RECEIPT') {
    const miss = receiptMissing(receipt);
    const set = (k: keyof ReceiptForm) => (v: string) => setReceipt(r => ({ ...r, [k]: v }));
    return (
      <div className="pb-24 space-y-4">
        {subHeader('Dados do recibo')}
        <div className={`${cardCls} p-4 space-y-3`}>
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-xl bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
              {logoUpload.previewUrl ? <img src={logoUpload.previewUrl} alt="Logo" className="w-full h-full object-contain" />
                : receipt.logo ? <img src={receipt.logo} alt="Logo" className="w-full h-full object-contain" />
                  : <Camera className="w-5 h-5 text-slate-300" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">Logotipo {!isActive && <Lock className="w-3 h-3 text-slate-400" />}</p>
              {logoUpload.previewUrl ? (
                <div className="flex gap-2 mt-1">
                  <button onClick={handleLogoUpload} disabled={logoUpload.uploading} className="text-xs bg-brand text-white px-3 py-1.5 rounded-lg font-bold disabled:opacity-50">{logoUpload.uploading ? 'Carregando...' : 'Usar esta'}</button>
                  <button onClick={logoUpload.cancel} className="text-xs bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200 px-3 py-1.5 rounded-lg font-bold">Cancelar</button>
                </div>
              ) : (
                <>
                  <input type="file" ref={logoUpload.fileInputRef} className="hidden" accept="image/jpeg, image/png" onChange={logoUpload.handleFileSelect} />
                  <button
                    onClick={() => { if (!isActive) { onNavigate('PAYMENT'); return; } logoUpload.fileInputRef.current?.click(); }}
                    className="text-xs font-black text-brand dark:text-brand-400 mt-0.5"
                  >
                    {!isActive ? 'Recurso PRO' : receipt.logo ? 'Trocar logo' : 'Adicionar logo'}
                  </button>
                  <p className="text-[11px] font-semibold text-slate-400">Aparece no topo do recibo. PNG ou JPG.</p>
                </>
              )}
            </div>
          </div>
          <div>
            <label className={labelCls}>Nome ou empresa</label>
            <input value={receipt.name} onChange={e => set('name')(e.target.value)} placeholder="Ex: Transportes Silva" className={`${inputCls} ${miss.includes('nome') ? missingCls : ''}`} />
          </div>
          <div>
            <label className={labelCls}>CPF ou CNPJ</label>
            <input value={receipt.doc} onChange={e => set('doc')(maskDoc(e.target.value))} inputMode="numeric" placeholder="Falta preencher" data-testid="campo-doc" className={`${inputCls} ${miss.includes('CPF/CNPJ') ? missingCls : ''}`} />
          </div>
          <div>
            <label className={labelCls}>Telefone</label>
            <input value={receipt.phone} onChange={e => set('phone')(maskPhone(e.target.value))} inputMode="tel" placeholder="(00) 00000-0000" className={`${inputCls} ${miss.includes('telefone') ? missingCls : ''}`} />
          </div>
        </div>

        <div className={`${cardCls} p-4 space-y-3`}>
          <p className="text-sm font-black text-slate-800 dark:text-white">Endereço <span className="text-xs font-bold text-slate-400">(opcional)</span></p>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>CEP</label><input value={receipt.zip} onChange={e => set('zip')(maskCEP(e.target.value))} inputMode="numeric" placeholder="00000-000" className={inputCls} /></div>
            <div><label className={labelCls}>Número</label><input value={receipt.number} onChange={e => set('number')(e.target.value)} placeholder="123" className={inputCls} /></div>
          </div>
          <div><label className={labelCls}>Rua ou avenida</label><input value={receipt.street} onChange={e => set('street')(e.target.value)} placeholder="Rua das Flores" className={inputCls} /></div>
          <div><label className={labelCls}>Bairro</label><input value={receipt.neighborhood} onChange={e => set('neighborhood')(e.target.value)} placeholder="Centro" className={inputCls} /></div>
          <div className="grid grid-cols-[1fr_80px] gap-3">
            <div><label className={labelCls}>Cidade</label><input value={receipt.city} onChange={e => set('city')(e.target.value)} placeholder="São Paulo" className={inputCls} /></div>
            <div><label className={labelCls}>UF</label><input value={receipt.state} onChange={e => set('state')(maskUF(e.target.value))} placeholder="SP" className={inputCls} /></div>
          </div>
        </div>

        <button onClick={() => setShowPreview(true)} className="w-full flex items-center justify-center gap-1.5 text-sm font-black text-brand py-1" data-testid="ver-recibo">
          <Eye className="w-4 h-4" /> Ver como fica o recibo
        </button>
        {saveButton('Salvar dados', saveReceipt, !receiptDirty)}
        {showPreview && <ReceiptModal freight={sampleFreight} settings={receiptSettings(receipt)} onClose={() => setShowPreview(false)} />}
        {leaveModal}
      </div>
    );
  }

  if (page === 'REFERRAL') {
    return (
      <div className="pb-24 space-y-4">
        {subHeader('Indique e ganhe')}
        <div className={`${cardCls} p-4 space-y-3`}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Compartilhe seu link. Você ganha <strong>+5 dias de teste PRO</strong> a cada pessoa que se cadastrar por ele.
          </p>
          <div className="flex items-center gap-2 p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
            <span className="flex-1 text-xs text-slate-600 dark:text-slate-300 truncate font-mono">{referralLink}</span>
            <button onClick={handleCopyReferralLink} className="p-2 text-slate-400 hover:text-brand shrink-0" title="Copiar link">
              {linkCopied ? <CheckCircle className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          <button onClick={handleShareReferralLink} className="w-full py-3 rounded-xl bg-brand text-white font-bold flex items-center justify-center gap-2">
            <Share className="w-4 h-4" /> Compartilhar link
          </button>
        </div>
      </div>
    );
  }

  if (page === 'COUPON') {
    return (
      <div className="pb-24 space-y-4">
        {subHeader('Tenho um cupom')}
        <CouponRedeem
          onRedeemed={() => { onUpdateUser?.(user); }}
          onDone={() => onNavigate('DASHBOARD')}
        />
      </div>
    );
  }

  if (page === 'SECURITY') {
    return (
      <div className="pb-24 space-y-4">
        {subHeader('Segurança')}
        <ActivityHistory userId={user.id} />
      </div>
    );
  }

  // ---------- Tela principal ----------
  return (
    <div className="pb-24 space-y-5">
      <h1 className="text-2xl font-black text-slate-800 dark:text-white">Ajustes</h1>

      {/* Perfil e plano */}
      <div className="bg-gradient-to-br from-slate-900 to-blue-900 text-white rounded-3xl p-4 shadow-lg" data-testid="perfil-ajustes">
        <div className="flex items-center gap-3.5">
          <input type="file" ref={avatarUpload.fileInputRef} className="hidden" accept="image/jpeg, image/png" onChange={avatarUpload.handleFileSelect} />
          <button
            onClick={() => avatarUpload.fileInputRef.current?.click()}
            disabled={avatarUpload.uploading}
            aria-label="Trocar foto de perfil"
            className="relative w-16 h-16 rounded-full shrink-0"
          >
            <div className="w-16 h-16 rounded-full overflow-hidden bg-slate-700 flex items-center justify-center text-xl font-black border-2 border-white/20">
              {avatarUpload.previewUrl ? <img src={avatarUpload.previewUrl} alt="" className="w-full h-full object-cover" />
                : user.profile_photo_url ? <img src={user.profile_photo_url} alt="" className="w-full h-full object-cover" />
                  : initials(displayName)}
            </div>
            <span className="absolute -right-0.5 -bottom-0.5 w-6 h-6 rounded-full bg-white text-slate-800 flex items-center justify-center shadow">
              {avatarUpload.uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            </span>
          </button>
          <div className="min-w-0 flex-1">
            {displayName
              ? <p className="text-lg font-black truncate" data-testid="nome-perfil">{displayName}</p>
              : <button onClick={() => setPage('RECEIPT')} className="text-lg font-black truncate underline decoration-white/40 underline-offset-4" data-testid="nome-perfil">Adicionar seu nome</button>}
            <p className="text-xs font-semibold text-slate-300 truncate">{user.email}</p>
            <span className={`inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide ${badge.tone === 'pro' ? 'bg-amber-400 text-amber-950' : badge.tone === 'trial' ? 'bg-sky-300 text-sky-950' : 'bg-white/15 text-white'}`} data-testid="selo-plano">
              {badge.tone === 'pro' && <Crown className="inline w-3 h-3 -mt-0.5 mr-1" />}{badge.label}
            </span>
          </div>
        </div>

        {avatarUpload.previewUrl && (
          <div className="mt-3 pt-3 border-t border-white/10 flex items-center gap-2">
            <p className="text-xs font-semibold text-slate-300 flex-1">{freeChangesRemaining > 0 ? `Trocar a foto? Restam ${freeChangesRemaining} de 3 trocas grátis.` : 'Trocas grátis esgotadas: esta troca custa 50 CF.'}</p>
            <button onClick={handleProfileUpload} disabled={avatarUpload.uploading} className="text-xs bg-white text-slate-900 px-3 py-1.5 rounded-lg font-black">Salvar</button>
            <button onClick={avatarUpload.cancel} disabled={avatarUpload.uploading} className="p-1.5 text-slate-300"><X className="w-4 h-4" /></button>
          </div>
        )}

        {(!isActive || isTrial) && (
          <button onClick={() => onNavigate('PAYMENT')} className="mt-3 w-full py-2.5 rounded-xl bg-amber-400 text-amber-950 font-black text-sm flex items-center justify-center gap-2" data-testid="assinar-pro">
            <Crown className="w-4 h-4" />
            {isStoreApp ? 'Conhecer o PRO' : prices.blackFriday ? `Black Friday: PRO por ${prices.annual}/ano` : `Assinar o PRO (${prices.annual}/ano)`}
          </button>
        )}
      </div>

      {missing.includes('CPF/CNPJ') && (
        <button onClick={() => setPage('RECEIPT')} className="w-full text-left flex items-start gap-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-2xl px-3.5 py-3 text-xs font-bold" data-testid="aviso-cpf">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Falta o CPF ou CNPJ no recibo. Toque aqui para completar.</span>
        </button>
      )}

      <Group title="Meu negócio">
        <Row icon={<PieChart className="w-4 h-4 text-blue-600" />} iconBg="bg-blue-50 dark:bg-blue-900/30" title="Divisão do frete" sub={splitSummary(savedParts)} onClick={() => setPage('SPLIT')} testId="menu-divisao" />
        <Row icon={<FileText className="w-4 h-4 text-emerald-600" />} iconBg="bg-emerald-50 dark:bg-emerald-900/30" title="Dados do recibo" sub={receiptSummary(savedReceipt)} onClick={() => setPage('RECEIPT')} testId="menu-recibo" />
      </Group>

      <Group title="App">
        <Row
          icon={settings.theme === 'dark' ? <Moon className="w-4 h-4 text-slate-500" /> : <Sun className="w-4 h-4 text-slate-500" />}
          iconBg="bg-slate-100 dark:bg-slate-700"
          title="Aparência"
          right={
            <div className="flex bg-slate-100 dark:bg-slate-900 rounded-lg p-0.5 text-[11px] font-extrabold">
              <button onClick={() => onSave({ ...settings, theme: 'light' })} className={`px-2.5 py-1 rounded-md ${settings.theme !== 'dark' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Claro</button>
              <button onClick={() => onSave({ ...settings, theme: 'dark' })} className={`px-2.5 py-1 rounded-md ${settings.theme === 'dark' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500'}`}>Escuro</button>
            </div>
          }
        />
        <Row
          icon={<Megaphone className="w-4 h-4 text-purple-600" />} iconBg="bg-purple-50 dark:bg-purple-900/30" title="Central de avisos" sub="Novidades e manutenções"
          right={unreadCount > 0 ? <span className="bg-red-500 text-white text-[10px] font-black rounded-full px-1.5 py-0.5">{unreadCount}</span> : undefined}
          onClick={() => onNavigate('NOTICES')}
        />
        {onOpenTour && <Row icon={<Compass className="w-4 h-4 text-slate-500" />} iconBg="bg-slate-100 dark:bg-slate-700" title="Ver o tour do app" onClick={onOpenTour} />}
      </Group>

      <Group title="Ajuda e benefícios">
        {!user.isPremium && <Row icon={<Ticket className="w-4 h-4 text-amber-600" />} iconBg="bg-amber-50 dark:bg-amber-900/30" title="Tenho um cupom" sub="Ganhe 30 dias de PRO" onClick={() => setPage('COUPON')} testId="menu-cupom" />}
        {referralLink && <Row icon={<Users className="w-4 h-4 text-amber-600" />} iconBg="bg-amber-50 dark:bg-amber-900/30" title="Indique e ganhe" sub="+5 dias de PRO por indicação" onClick={() => setPage('REFERRAL')} testId="menu-indique" />}
        <Row icon={<Handshake className="w-4 h-4 text-pink-600" />} iconBg="bg-pink-50 dark:bg-pink-900/30" title="Parceiros" sub="Descontos para quem trabalha com transporte" onClick={() => onNavigate('PARTNERS')} />
        <Row icon={<MessageCircle className="w-4 h-4 text-sky-600" />} iconBg="bg-sky-50 dark:bg-sky-900/30" title="Suporte" sub="Abrir um chamado" onClick={() => onNavigate('SUPPORT')} />
      </Group>

      <Group title="Conta">
        <Row icon={<Shield className="w-4 h-4 text-slate-500" />} iconBg="bg-slate-100 dark:bg-slate-700" title="Segurança" sub="Últimos acessos à conta" onClick={() => setPage('SECURITY')} />
      </Group>

      {onLogout && (
        <button onClick={onLogout} className="w-full py-3 rounded-2xl border-2 border-red-100 dark:border-red-900/40 bg-white dark:bg-red-900/10 text-red-600 dark:text-red-400 font-black text-sm flex items-center justify-center gap-2">
          <LogOut className="w-4 h-4" /> Sair da conta
        </button>
      )}

      <p className="text-center text-[11px] font-semibold text-slate-400 dark:text-slate-600 flex items-center justify-center gap-1">
        <Info className="w-3 h-3" /> Control Frete · Kiel Tech Studio
      </p>
    </div>
  );
};
