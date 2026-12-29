import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { User } from '../types';
import { Button } from './Button';
import { validateCPF, maskCPF } from '../utils';
import { Mail, Lock, User as UserIcon, Eye, EyeOff, FileText, ArrowRight, Loader2, CheckCircle, ChevronLeft, Ticket } from 'lucide-react';
import { PENDING_COUPON_KEY, normalizeCouponCode } from '../utils/proCoupons';
import { supabase } from '../supabase';
import { useToast } from '../contexts/ToastContext';
import { brandLogo } from '../utils/christmasLogo';

interface AuthProps {
  onLogin: (user: User) => void;
  onBack?: () => void;
  initialView?: AuthView;
}

type AuthView = 'LOGIN' | 'REGISTER' | 'SUCCESS' | 'FORGOT_PASSWORD' | 'UPDATE_PASSWORD' | 'CONFIRM_EMAIL';

// Defined OUTSIDE to prevent re-mounting on every render (Fixes focus loss issue)
const InputField = ({
  label, value, onChange, type = 'text', icon, isPass, onTogglePass, passVisible, placeholder, autoComplete, inputMode, hint, hideLabel, testId
}: any) => (
  <div className="space-y-1">
    <label className={hideLabel ? 'sr-only' : 'block text-xs font-extrabold text-slate-600 dark:text-slate-300 ml-0.5'}>{label}</label>
    <div className="relative">
      {icon && <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">{icon}</div>}
      <input
        type={isPass ? (passVisible ? 'text' : 'password') : type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        autoComplete={autoComplete}
        inputMode={inputMode}
        autoCapitalize={type === 'email' || isPass ? 'none' : undefined}
        data-testid={testId}
        className={`w-full ${icon ? 'pl-10' : 'pl-4'} ${isPass ? 'pr-11' : 'pr-4'} py-3.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 outline-none transition-all text-[15px] font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 placeholder:font-medium`}
      />
      {isPass && (
        <button
          type="button"
          onClick={onTogglePass}
          aria-label={passVisible ? 'Esconder senha' : 'Mostrar senha'}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
        >
          {passVisible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      )}
    </div>
    {hint && <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-0.5">{hint}</p>}
  </div>
);

// Ícone do Google guardado no app (antes vinha da internet e sumia com conexão fraca).
const GoogleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

export const Auth: React.FC<AuthProps> = ({ onLogin, onBack, initialView = 'LOGIN' }) => {
  const { success: toastSuccess } = useToast();
  const [view, setView] = useState<AuthView>(initialView);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [recoveryStep, setRecoveryStep] = useState<'VALIDATE' | 'RESET'>('VALIDATE');
  const [justRegisteredUser, setJustRegisteredUser] = useState<User | null>(null);
  const [resendLoading, setResendLoading] = useState(false);
  // Cupom de 30 dias PRO (opcional). Fica guardado e é usado quando a conta entra.
  const [coupon, setCoupon] = useState<string>(() => { try { return localStorage.getItem(PENDING_COUPON_KEY) || ''; } catch { return ''; } });
  const [couponFromLink] = useState(() => !!coupon);
  const [showCouponField, setShowCouponField] = useState(() => !!coupon);
  const changeCoupon = (v: string) => {
    const code = normalizeCouponCode(v).slice(0, 30);
    setCoupon(code);
    try { code ? localStorage.setItem(PENDING_COUPON_KEY, code) : localStorage.removeItem(PENDING_COUPON_KEY); } catch { /* sem localStorage */ }
  };

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    cpf: '',
    password: '',
    confirmPassword: ''
  });

  // Se o usuário fechar a aba de login do Google sem concluir, não deixa o
  // spinner girando pra sempre.
  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listenerPromise = Browser.addListener('browserFinished', () => {
      setLoading(false);
    });
    return () => {
      listenerPromise.then(listener => listener.remove());
    };
  }, []);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.email.includes('@')) { setError('Informe um e-mail válido.'); return; }
    if (!validateCPF(formData.cpf)) { setError('CPF inválido.'); return; }

    setLoading(true);
    setError(null);

    try {
      // E-mail + CPF só confirmam que a conta existe. A troca de senha em si
      // só acontece depois que a pessoa clica no link enviado para o e-mail
      // cadastrado (fluxo tratado em UPDATE_PASSWORD via handleUpdatePassword).
      const { data, error } = await supabase.functions.invoke('reset-password-admin', {
        body: {
          email: formData.email,
          cpf: formData.cpf
        }
      });

      if (!error && !data?.error) {
        toastSuccess('Enviamos um link de redefinição de senha para ' + formData.email + '. Verifique sua caixa de entrada (e o SPAM).');
        setView('LOGIN');
        return;
      }

      // Se a Edge Function retornar erro de validação (ex: CPF incorreto)
      if (data?.error) {
        throw new Error(data.error);
      }

      // Se falhar o envio para a Edge Function (ex: função não implantada no Supabase), ativa fallback via e-mail
      console.warn('Edge Function indisponível. Ativando envio por e-mail...', error);
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(formData.email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (resetErr) throw resetErr;

      toastSuccess('Enviamos um e-mail de recuperação para ' + formData.email + '. Verifique sua caixa de entrada ou SPAM.');
      setView('LOGIN');

    } catch (err: any) {
      setError(err.message || 'Erro ao solicitar redefinição de senha. Verifique seus dados.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.password.length < 6) { setError('Senha deve ter min. 6 caracteres.'); return; }
    if (formData.password !== formData.confirmPassword) { setError('As senhas não coincidem.'); return; }

    setLoading(true);
    setError(null);

    try {
      const { error } = await supabase.auth.updateUser({
        password: formData.password
      });

      if (error) throw error;

      toastSuccess('Senha atualizada com sucesso!');
      setView('LOGIN');
    } catch (err: any) {
      setError(err.message || 'Erro ao atualizar senha.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!formData.email) return;
    setResendLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: formData.email,
        options: {
          emailRedirectTo: window.location.origin
        }
      });
      if (error) throw error;
      toastSuccess('Link de confirmação reenviado!');
    } catch (err: any) {
      setError(err.message || 'Erro ao reenviar confirmação.');
    } finally {
      setResendLoading(false);
    }
  };

  const handleChange = (field: string, value: string) => {
    let v = value;
    if (field === 'cpf') v = maskCPF(value);

    // Correct pattern: preserves previous state
    setFormData(prev => ({ ...prev, [field]: v }));
    setError(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: formData.email,
        password: formData.password
      });

      if (error) throw error;

      if (data.user) {
        // Fetch Profile
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();

        // Robustness: If profile missing (shouldn't happen with new flow), treat as basic user
        const userName = profile?.name || 'Usuário';
        const userCpf = profile?.cpf || '';
        const userPlan = profile?.plano || 'FREE';

        const userObj: User = {
          id: data.user.id,
          email: data.user.email!,
          name: userName,
          cpf: userCpf,
          password: '', // do not keep in memory
          createdAt: profile?.created_at || new Date().toISOString(),
          isPremium: userPlan === 'PRO',
          plano: userPlan === 'PRO' ? 'pro' : 'free',
          // Default others to avoid crashes
          trialStart: new Date().toISOString(),
          trialEnd: new Date().toISOString()
        };

        onLogin(userObj);

        // Security Log: Login
        supabase.from('account_activity_logs').insert([{
          user_id: data.user.id,
          action: 'Login realizado',
          actor: 'user'
        }]).then(); // Fire and forget
      }
    } catch (err: any) {
      console.error(err);
      // Supabase retorna "Email not confirmed" quando a conta existe mas o
      // e-mail nunca foi confirmado. Sem essa checagem, isso caía no mesmo
      // "E-mail ou senha incorretos" de sempre — a pessoa achava que tinha
      // digitado a senha errada, quando na verdade só faltava confirmar o
      // e-mail. Manda direto pra tela de confirmação, com o botão de reenvio.
      if (err?.message?.toLowerCase().includes('email not confirmed')) {
        setView('CONFIRM_EMAIL');
      } else {
        setError('E-mail ou senha incorretos.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // 1. Basic Validation
    if (!formData.name.trim()) { setError('Nome é obrigatório.'); return; }
    if (!validateCPF(formData.cpf)) { setError('CPF inválido.'); return; }
    if (!formData.email.includes('@')) { setError('E-mail inválido.'); return; }
    if (formData.password.length < 6) { setError('A senha precisa ter pelo menos 6 caracteres.'); return; }

    setLoading(true);

    try {
      // 1.5. Validate CPF uniqueness on backend
      const { data: cpfCheck, error: cpfCheckError } = await supabase.functions.invoke('check-cpf', {
        body: { cpf: formData.cpf }
      });
      if (cpfCheckError || cpfCheck?.error) {
        setError(cpfCheck?.error || 'Não foi possível validar o CPF. Tente novamente.');
        setLoading(false);
        return;
      }
      if (cpfCheck?.exists) {
        setError('Este CPF já está cadastrado no sistema.');
        setLoading(false);
        return;
      }

      // 1.6 Resolve Referral Code (Before Signup)
      let finalReferrerId = null;
      const params = new URLSearchParams(window.location.search);
      const refCode = params.get('ref');

      if (refCode) {
        try {
          // Check if it's a UUID (Legacy) or a Short Code (New)
          const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(refCode);

          if (isUUID) {
            finalReferrerId = refCode;
          } else {
            // Resolve Short Code to UUID
            const { data: refProfile } = await supabase
              .from('profiles')
              .select('id')
              .eq('referral_code', refCode.toUpperCase())
              .single();

            if (refProfile) {
              finalReferrerId = refProfile.id;
            }
          }
        } catch (e) {
          console.warn("Could not resolve referral", e);
        }
      }

      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: formData.email,
        password: formData.password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            name: formData.name,
            cpf: formData.cpf,
            referrer_id: finalReferrerId || undefined
          }
        }
      });

      if (authError) throw authError;

      if (authData.user) {
        const userId = authData.user.id;

        // Se o Supabase exigir confirmação, identities ou session dirão.
        // Se session for null, provavelmente enviou o email.
        const needsConfirmation = !authData.session;

        // Profile and Settings are handled by 'handle_new_user' trigger on auth.users insert.
        // No need to manually insert here.

        // 5. Success
        const newUser: User = {
          id: userId,
          name: formData.name,
          cpf: formData.cpf,
          email: formData.email,
          createdAt: new Date().toISOString(),
          isPremium: false,
          plano: 'free',
          password: ''
        };

        if (needsConfirmation) {
          setView('CONFIRM_EMAIL');
        } else {
          setJustRegisteredUser(newUser);
          setView('SUCCESS');
        }

        // Security Log: Register
        supabase.from('account_activity_logs').insert([{
          user_id: userId,
          action: 'Conta criada',
          actor: 'user'
        }]).then();
      }
    } catch (err: any) {
      console.error(err);
      if (err.message?.includes('already registered')) {
        setError('Este e-mail já possui conta.');
      } else {
        setError(err.message || 'Erro ao criar conta.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    try {
      if (Capacitor.isNativePlatform()) {
        // WebViews embutidas são bloqueadas pelo Google pra login OAuth, então
        // abrimos numa aba de navegador in-app (Custom Tab) e voltamos pro app
        // via link profundo (com.controlfrete.app://login-callback), capturado
        // em App.tsx pelo listener appUrlOpen.
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: 'com.controlfrete.app://login-callback',
            skipBrowserRedirect: true,
          },
        });
        if (error) throw error;
        if (data?.url) {
          await Browser.open({ url: data.url });
        }
        // O loading fica ativo até o listener appUrlOpen completar a sessão
        // (que muda currentUser e desmonta essa tela) ou o usuário cancelar.
      } else {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: `${window.location.origin}/`,
          }
        });
        if (error) throw error;
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Erro ao iniciar login com Google.');
      setLoading(false);
    }
  };

  // --- RENDERS ---

  if (view === 'SUCCESS') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 animate-fadeIn text-center">
        <div className="bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 p-4 rounded-full mb-6">
          <CheckCircle size={48} />
        </div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Conta Criada!</h2>
        <p className="text-slate-600 dark:text-slate-400 mb-8 max-w-sm">
          Seu cadastro foi realizado com sucesso no plano FREE.
        </p>
        <Button
          fullWidth
          onClick={() => justRegisteredUser && onLogin(justRegisteredUser)}
          className="max-w-xs"
        >
          ACESSAR SISTEMA <ArrowRight className="inline ml-2" size={18} />
        </Button>
      </div>
    );
  }

  const isLogin = view === 'LOGIN';
  const linkBtn = 'text-sm font-extrabold text-blue-700 dark:text-blue-400 hover:underline';
  const backBtn = (to: AuthView, label: string) => (
    <button type="button" onClick={() => { setError(null); setView(to); }} className="flex items-center gap-1 -ml-1 text-sm font-extrabold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white mb-4">
      <ChevronLeft size={16} /> {label}
    </button>
  );
  const primaryCls = 'w-full py-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-black text-[15px] shadow-lg shadow-blue-700/25 transition-colors disabled:opacity-60 flex items-center justify-center';
  const divider = (text: string) => (
    <div className="flex items-center gap-3 text-xs font-bold text-slate-400">
      <span className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />{text}<span className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
    </div>
  );
  const googleBtn = (label: string) => (
    <button
      type="button"
      onClick={handleGoogleLogin}
      disabled={loading}
      data-testid="entrar-google"
      className="w-full py-3.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-center gap-3 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
    >
      <GoogleIcon />
      <span className="text-[15px] font-extrabold text-slate-800 dark:text-white">{label}</span>
    </button>
  );
  const errorBox = error && (
    <div role="alert" className="mb-4 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-sm font-bold p-3 rounded-xl border border-red-100 dark:border-red-900/40 text-center">
      {error}
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 via-slate-50 to-slate-50 dark:from-slate-900 dark:via-slate-950 dark:to-slate-950 flex justify-center px-6 sm:items-center sm:py-10">
      <div className="w-full max-w-sm flex flex-col min-h-screen sm:min-h-0 py-8 animate-fadeIn">

        {isLogin ? (
          <div className="flex flex-col items-center text-center mt-6 mb-7" data-testid="logo-login">
            <img src={brandLogo('/logo-official.png')} alt="Control Frete" className="w-32 h-32 object-contain drop-shadow-sm" />
            <p className="mt-3 text-[15px] font-bold text-slate-600 dark:text-slate-300 leading-snug">
              Seus fretes, gastos e lucro<br />organizados no celular.
            </p>
          </div>
        ) : view === 'REGISTER' ? (
          <div className="mt-2">
            {backBtn('LOGIN', 'Entrar')}
            <div className="flex items-center gap-3 mb-6">
              <img src={brandLogo('/logo-official.png')} alt="" className="w-16 h-16 object-contain shrink-0" />
              <div>
                <h1 className="text-2xl font-black text-slate-900 dark:text-white leading-tight">Criar conta grátis</h1>
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">Leva menos de 1 minuto.</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-2 mb-6">
            {view === 'FORGOT_PASSWORD' && backBtn('LOGIN', 'Entrar')}
            <div className="flex justify-center">
              <img src={brandLogo('/logo-official.png')} alt="Control Frete" className="w-20 h-20 object-contain" />
            </div>
          </div>
        )}

        {errorBox}

        {isLogin ? (
          <div className="space-y-4">
            {googleBtn('Entrar com Google')}
            {divider('ou com e-mail')}
            <form onSubmit={handleLogin} className="space-y-3">
              <InputField label="E-mail" hideLabel value={formData.email} onChange={(v: string) => handleChange('email', v)} type="email" placeholder="seu@email.com" autoComplete="email" inputMode="email" testId="campo-email" />
              <InputField label="Senha" hideLabel value={formData.password} onChange={(v: string) => handleChange('password', v)} placeholder="Senha" autoComplete="current-password" isPass passVisible={showPassword} onTogglePass={() => setShowPassword(!showPassword)} testId="campo-senha" />
              <div className="text-right -mt-1">
                <button type="button" onClick={() => { setError(null); setView('FORGOT_PASSWORD'); }} className={linkBtn}>Esqueci a senha</button>
              </div>
              <button type="submit" disabled={loading} className={primaryCls}>
                {loading ? <Loader2 className="animate-spin" size={20} /> : 'Entrar'}
              </button>

              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={() => {
                    onLogin({
                      id: 'dev-mode-user',
                      email: 'dev@localhost',
                      name: 'Usuário de Teste (Dev)',
                      cpf: '000.000.000-00',
                      password: '',
                      createdAt: new Date().toISOString(),
                      isPremium: true,
                      plano: 'pro',
                      account_status: 'active'
                    });
                  }}
                  className="w-full py-2.5 border border-dashed border-slate-300 dark:border-slate-600 text-slate-400 dark:text-slate-500 rounded-lg font-bold text-[10px] uppercase tracking-widest"
                >
                  ⚙ Entrar como Teste (Localhost)
                </button>
              )}
            </form>
            {divider('primeira vez aqui?')}
            <button
              type="button"
              onClick={() => { setError(null); setView('REGISTER'); }}
              data-testid="criar-conta"
              className="w-full py-3.5 rounded-xl border-2 border-blue-700 dark:border-blue-400 bg-white dark:bg-transparent text-blue-700 dark:text-blue-300 font-black text-[15px]"
            >
              Criar conta grátis
            </button>
          </div>
        ) : view === 'FORGOT_PASSWORD' ? (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white">Recuperar a senha</h1>
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">Confirme o e-mail e o CPF da sua conta. Vamos mandar um link para você criar uma senha nova.</p>
            </div>
            <InputField label="E-mail" value={formData.email} onChange={(v: string) => handleChange('email', v)} type="email" placeholder="seu@email.com" autoComplete="email" inputMode="email" />
            <InputField label="CPF" value={formData.cpf} onChange={(v: string) => handleChange('cpf', v)} placeholder="000.000.000-00" inputMode="numeric" />
            <button type="submit" disabled={loading} className={primaryCls}>
              {loading ? <Loader2 className="animate-spin" size={20} /> : 'Enviar link'}
            </button>
          </form>
        ) : view === 'UPDATE_PASSWORD' ? (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white">Nova senha</h1>
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">Crie uma senha nova para entrar na sua conta.</p>
            </div>
            <InputField label="Nova senha" value={formData.password} onChange={(v: string) => handleChange('password', v)} placeholder="Mínimo 6 caracteres" autoComplete="new-password" isPass passVisible={showPassword} onTogglePass={() => setShowPassword(!showPassword)} />
            <InputField label="Repita a nova senha" value={formData.confirmPassword} onChange={(v: string) => handleChange('confirmPassword', v)} autoComplete="new-password" isPass passVisible={showConfirmPassword} onTogglePass={() => setShowConfirmPassword(!showConfirmPassword)} />
            <button type="submit" disabled={loading} className={primaryCls}>
              {loading ? <Loader2 className="animate-spin" size={20} /> : 'Salvar nova senha'}
            </button>
          </form>
        ) : view === 'CONFIRM_EMAIL' ? (
          <div className="text-center animate-fadeIn">
            <div className="bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-full w-20 h-20 flex items-center justify-center mx-auto mb-5">
              <Mail size={38} />
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white mb-2">Confirme seu e-mail</h1>
            <p className="text-slate-600 dark:text-slate-400 text-sm mb-7 leading-relaxed">
              Mandamos um link para <span className="font-bold text-slate-800 dark:text-white">{formData.email}</span>.
              Abra o seu e-mail e toque no link para ativar a conta.
            </p>
            <div className="space-y-3">
              <button onClick={handleResendConfirmation} disabled={resendLoading} className="w-full py-3.5 rounded-xl border-2 border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-300 font-black text-[15px] flex items-center justify-center disabled:opacity-60">
                {resendLoading ? <Loader2 className="animate-spin" size={18} /> : 'Reenviar link'}
              </button>
              <button onClick={() => { setError(null); setView('LOGIN'); }} className={linkBtn}>Voltar para entrar</button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            {couponFromLink && coupon && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3.5 py-3" data-testid="aviso-cupom-cadastro">
                <Ticket className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-sm font-bold text-amber-900 dark:text-amber-200">Cupom <span className="font-mono">{coupon}</span>: você ganha 30 dias de PRO ao criar a conta.</p>
              </div>
            )}
            {googleBtn('Criar com Google')}
            {divider('ou preencha')}
            <InputField label="Nome" value={formData.name} onChange={(v: string) => handleChange('name', v)} placeholder="Seu nome completo" autoComplete="name" testId="campo-nome" />
            <InputField label="CPF" value={formData.cpf} onChange={(v: string) => handleChange('cpf', v)} placeholder="000.000.000-00" inputMode="numeric" hint="Usado no recibo e para recuperar a senha." testId="campo-cpf" />
            <InputField label="E-mail" value={formData.email} onChange={(v: string) => handleChange('email', v)} type="email" placeholder="seu@email.com" autoComplete="email" inputMode="email" testId="campo-email" />
            <InputField label="Senha" value={formData.password} onChange={(v: string) => handleChange('password', v)} placeholder="Mínimo 6 caracteres" autoComplete="new-password" isPass passVisible={showPassword} onTogglePass={() => setShowPassword(!showPassword)} testId="campo-senha" />
            {showCouponField ? (
              <InputField label="Cupom (opcional)" value={coupon} onChange={changeCoupon} placeholder="Código do cupom" testId="campo-cupom-cadastro" />
            ) : (
              <button type="button" onClick={() => setShowCouponField(true)} className={`${linkBtn} flex items-center gap-1.5`} data-testid="tem-cupom-cadastro">
                <Ticket className="w-4 h-4" /> Tem um cupom?
              </button>
            )}
            <button type="submit" disabled={loading} className={primaryCls}>
              {loading ? <Loader2 className="animate-spin" size={20} /> : 'Criar conta grátis'}
            </button>
          </form>
        )}

        <p className="mt-auto pt-8 text-center text-xs font-semibold text-slate-400 dark:text-slate-500">
          {view === 'REGISTER'
            ? <>Ao criar a conta você aceita a <a href="/privacy" target="_blank" rel="noopener" className="underline">Política de Privacidade</a>.</>
            : <>🔒 Seus dados ficam protegidos · Kiel Tech Studio</>}
        </p>
      </div>
    </div>
  );
};
