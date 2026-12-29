import React, { useState } from 'react';
import { CheckCircle, Handshake, Loader2, Search, XCircle } from 'lucide-react';
import { supabase } from '../supabase';
import { brandLogo } from '../utils/christmasLogo';

// Página pública "Conferir código" (/conferir-codigo): o parceiro digita o
// código CF-XXXXX que o motorista mostrou e vê se ele é usuário do Control Frete.
// A resposta vem da função check_partner_code: só "válido" e o primeiro nome.

type Result = { valid: true; display_name: string } | { valid: false } | null;

const formatCode = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^CF/, '').slice(0, 5);
    return clean ? `CF-${clean}` : '';
};

export const CheckPartnerCode: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
    const [code, setCode] = useState(() => formatCode(new URLSearchParams(window.location.search).get('c') || ''));
    const [checking, setChecking] = useState(false);
    const [result, setResult] = useState<Result>(null);
    const [failed, setFailed] = useState(false);
    const complete = /^CF-[A-Z0-9]{5}$/.test(code);

    const check = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!complete) return;
        setChecking(true);
        setFailed(false);
        setResult(null);
        const { data, error } = await supabase.rpc('check_partner_code', { p_code: code });
        setChecking(false);
        if (error) { console.error('check_partner_code', error); setFailed(true); return; }
        setResult(data?.valid ? { valid: true, display_name: data.display_name || '' } : { valid: false });
    };

    return (
        <div className="min-h-screen bg-[#F5F7FA]">
            <header className="bg-[#0B1F33] text-white">
                <div className="max-w-md mx-auto px-5 pt-5 pb-12">
                    <button onClick={onBack} className="flex items-center gap-2">
                        <img src={brandLogo('/logo-symbol.png')} alt="" className="h-8 w-auto object-contain" />
                        <span className="font-black tracking-tight">Control Frete</span>
                    </button>
                    <div className="mt-8 flex items-center gap-2 text-pink-300 text-[11px] font-black uppercase tracking-widest">
                        <Handshake className="w-4 h-4" /> Área do parceiro
                    </div>
                    <h1 className="text-3xl font-black leading-tight mt-2">Conferir código do motorista</h1>
                    <p className="text-slate-300 mt-2 text-sm">Digite o código que o motorista mostrou no app para confirmar que ele tem direito ao benefício.</p>
                </div>
            </header>

            <main className="max-w-md mx-auto px-5 -mt-6 pb-16 space-y-4">
                <form onSubmit={check} className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3" data-testid="form-conferir">
                    <label className="block">
                        <span className="text-xs font-bold text-slate-600">Código Control Frete</span>
                        <div className="mt-1 relative">
                            <input
                                value={code}
                                onChange={e => { setCode(formatCode(e.target.value)); setResult(null); setFailed(false); }}
                                placeholder="CF-XXXXX"
                                autoCapitalize="characters"
                                autoComplete="off"
                                spellCheck={false}
                                className="w-full px-4 py-4 bg-white rounded-xl border border-slate-200 outline-none focus:border-brand text-2xl font-mono font-black tracking-[0.2em] text-slate-800 text-center"
                            />
                        </div>
                    </label>
                    <button type="submit" disabled={!complete || checking} className="w-full py-3.5 rounded-xl bg-brand text-white font-black uppercase tracking-wide text-sm flex items-center justify-center gap-2 disabled:opacity-50">
                        {checking ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Search className="w-4 h-4" /> Conferir</>}
                    </button>
                </form>

                {result?.valid && (
                    <div className="bg-green-50 border border-green-200 rounded-2xl p-5 text-center" data-testid="codigo-valido">
                        <CheckCircle className="w-12 h-12 text-green-600 mx-auto" />
                        <p className="text-lg font-black text-green-800 mt-2">Código válido</p>
                        {result.display_name && <p className="text-sm text-green-800 mt-1">Motorista: <span className="font-black">{result.display_name}</span></p>}
                        <p className="text-xs text-green-700 mt-3">Confira se o nome bate com o da pessoa e anote o código {code} no orçamento ou na nota.</p>
                    </div>
                )}
                {result && !result.valid && (
                    <div className="bg-red-50 border border-red-200 rounded-2xl p-5 text-center" data-testid="codigo-invalido">
                        <XCircle className="w-12 h-12 text-red-500 mx-auto" />
                        <p className="text-lg font-black text-red-700 mt-2">Código não encontrado</p>
                        <p className="text-xs text-red-600 mt-2">Peça para o motorista abrir o app em Parceiros e mostrar o código de novo.</p>
                    </div>
                )}
                {failed && (
                    <p className="text-sm text-red-600 bg-red-50 rounded-xl p-3 text-center">Não conseguimos conferir agora. Tente de novo em alguns minutos.</p>
                )}

                <p className="text-[11px] text-slate-400 text-center">Por segurança, mostramos só o primeiro nome do motorista.</p>
            </main>
        </div>
    );
};
