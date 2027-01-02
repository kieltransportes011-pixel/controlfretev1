// "Estou chegando" pelo WhatsApp e comprovante de entrega (foto + quem recebeu).
// Nada vai para o servidor: o WhatsApp é só um link e a foto fica no celular por 7 dias.
import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, Share2, Trash2 } from 'lucide-react';
import {
  DeliveryProof,
  RECEIVED_BY_LABEL,
  ReceivedBy,
  RouteSettings,
  RouteStop,
  DEFAULT_ARRIVING_TEMPLATE,
  cleanPhone,
  formatPhone,
  whatsappUrl,
} from '../utils/deliveryRoute';
import { Capacitor } from '@capacitor/core';
import { saveOrShareFile } from '../utils/saveFile';
import { PROOF_DAYS, ProofRecord, compressPhoto, deleteProof, getProof, listProofs } from '../utils/proofStore';

export const RouteSheet: React.FC<{ onClose: () => void; children: React.ReactNode; testId?: string; top?: boolean }> = ({ onClose, children, testId, top }) => (
  <div className={`fixed inset-0 ${top ? 'z-[90]' : 'z-[70]'} flex items-end md:items-center justify-center`} data-testid={testId}>
    <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose} />
    <div className="relative w-full md:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-3xl p-5 pb-8 max-h-[92vh] overflow-y-auto shadow-2xl">
      <div className="w-10 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-4 md:hidden" />
      {children}
    </div>
  </div>
);

const useObjectUrl = (blob?: Blob | null) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) { setUrl(null); return; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
};

// Abre o WhatsApp com a mensagem pronta. Com foto, usa o "Compartilhar" do celular quando dá.
export const sendWhatsApp = async (phone: string | undefined, text: string, photo?: Blob | null) => {
  // No app Android o navegador interno não compartilha arquivo: usa o "Compartilhar" do celular.
  if (photo && Capacitor.isNativePlatform()) {
    try {
      await saveOrShareFile(photo, 'comprovante.jpg', 'Mandar comprovante', text);
      return;
    } catch (e) {
      console.error('Comprovante: falha ao compartilhar a foto', e);
    }
  }
  if (photo && typeof navigator !== 'undefined' && navigator.share) {
    try {
      const file = new File([photo], 'comprovante.jpg', { type: photo.type || 'image/jpeg' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return;
      }
    } catch (e: any) {
      if (e?.name === 'AbortError') return; // a pessoa desistiu
    }
  }
  window.open(whatsappUrl(phone, text), '_blank');
};

export const ProofThumb: React.FC<{ proofKey: string; className?: string }> = ({ proofKey, className }) => {
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => {
    let alive = true;
    getProof(proofKey).then(r => { if (alive) setBlob(r?.photo || null); }).catch(() => {});
    return () => { alive = false; };
  }, [proofKey]);
  const url = useObjectUrl(blob);
  if (!url) return null;
  return <img src={url} alt="Foto da entrega" className={`object-cover ${className || ''}`} data-testid="foto-comprovante" />;
};

// ---------- Foto e quem recebeu ----------
export const ProofSheet: React.FC<{
  stop: RouteStop;
  position: number;
  settings: RouteSettings;
  onSave: (proof: DeliveryProof, photo: Blob | null) => void;
  onSkip: () => void;
}> = ({ stop, position, settings, onSave, onSkip }) => {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState<ReceivedBy | null>(stop.proof?.receivedBy || null);
  const [name, setName] = useState(stop.proof?.receiverName || '');
  const input = useRef<HTMLInputElement>(null);
  const url = useObjectUrl(photo);

  const pick = async (f?: File | null) => {
    if (!f) return;
    setBusy(true);
    setPhoto(await compressPhoto(f));
    setBusy(false);
  };

  const save = () => onSave({
    at: stop.doneAt || new Date().toISOString(),
    ...(photo || stop.proof?.photo ? { photo: true } : {}),
    ...(who ? { receivedBy: who } : {}),
    ...(name.trim() ? { receiverName: name.trim() } : {}),
  }, photo);

  return (
    <RouteSheet onClose={onSkip} testId="sheet-comprovante" top>
      <h2 className="text-xl font-black text-slate-800 dark:text-white">Entregue! Comprovante</h2>
      <p className="text-sm text-slate-500 mt-1">Parada {position} · {stop.address}</p>
      {settings.askPhoto && (
        <>
          <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} data-testid="campo-foto" />
          {url ? (
            <div className="relative mt-4 rounded-2xl overflow-hidden h-48 bg-slate-100 dark:bg-slate-800">
              <img src={url} alt="Foto da entrega" className="w-full h-full object-cover" data-testid="previa-foto" />
              <button onClick={() => input.current?.click()} className="absolute right-2.5 bottom-2.5 bg-white text-slate-900 rounded-full px-3 py-1.5 text-sm font-black flex items-center gap-1 shadow"><Camera className="w-4 h-4" /> Tirar de novo</button>
            </div>
          ) : (
            <button onClick={() => input.current?.click()} disabled={busy} className="mt-4 w-full h-36 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-2 text-slate-600 dark:text-slate-300 font-black disabled:opacity-50" data-testid="botao-tirar-foto">
              <Camera className="w-8 h-8 text-brand dark:text-blue-400" />
              {busy ? 'Preparando a foto…' : stop.proof?.photo ? 'Trocar a foto do pacote' : 'Tirar foto do pacote entregue'}
            </button>
          )}
        </>
      )}
      {settings.askReceiver && (
        <>
          <p className="mt-5 text-[11px] font-black uppercase tracking-widest text-slate-400">Quem recebeu</p>
          <div className="flex flex-wrap gap-2 mt-2" data-testid="quem-recebeu">
            {(Object.keys(RECEIVED_BY_LABEL) as ReceivedBy[]).map(k => (
              <button key={k} onClick={() => setWho(who === k ? null : k)} className={`px-3.5 py-2 rounded-full text-sm font-bold border ${who === k ? 'bg-brand dark:bg-blue-600 border-brand dark:border-blue-600 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}>{RECEIVED_BY_LABEL[k]}</button>
            ))}
          </div>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Nome de quem recebeu (opcional)" className="mt-3 w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" data-testid="campo-nome-recebeu" />
        </>
      )}
      <div className="grid grid-cols-2 gap-2 mt-5">
        <button onClick={onSkip} className="py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-black" data-testid="comprovante-pular">Pular</button>
        <button onClick={save} disabled={busy || (!photo && !who && !name.trim() && !stop.proof)} className="py-3.5 rounded-2xl bg-emerald-600 text-white font-black disabled:opacity-40" data-testid="comprovante-salvar">Salvar</button>
      </div>
    </RouteSheet>
  );
};

// ---------- Telefone do cliente ----------
export const ContactSheet: React.FC<{ stop: RouteStop; onSave: (phone: string | undefined, name: string) => void; onClose: () => void }> = ({ stop, onSave, onClose }) => {
  const [phone, setPhone] = useState(formatPhone(stop.phone));
  const [name, setName] = useState(stop.contactName || '');
  const clean = cleanPhone(phone);
  return (
    <RouteSheet onClose={onClose} testId="sheet-contato">
      <h2 className="text-xl font-black text-slate-800 dark:text-white">Telefone do cliente</h2>
      <p className="text-sm text-slate-500 mt-1">{stop.address}. Serve para o botão "Estou chegando" e para mandar o comprovante.</p>
      <input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="(11) 98765-4321" className="mt-4 w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white text-lg font-bold" data-testid="campo-telefone" />
      {phone.trim() && !clean && <p className="text-xs text-amber-600 mt-1">Coloque o DDD e o número (10 ou 11 dígitos).</p>}
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Nome do cliente (opcional)" className="mt-3 w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" data-testid="campo-nome-cliente" />
      <div className="grid grid-cols-2 gap-2 mt-5">
        {stop.phone
          ? <button onClick={() => onSave(undefined, '')} className="py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-red-600 font-black">Apagar</button>
          : <button onClick={onClose} className="py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-black">Cancelar</button>}
        <button onClick={() => onSave(clean, name)} disabled={!clean} className="py-3.5 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black disabled:opacity-40" data-testid="contato-salvar">Salvar</button>
      </div>
    </RouteSheet>
  );
};

// ---------- Ajustes ----------
const Switch: React.FC<{ on: boolean; onClick: () => void; testId?: string }> = ({ on, onClick, testId }) => (
  <button onClick={onClick} role="switch" aria-checked={on} className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${on ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`} data-testid={testId}>
    <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${on ? 'left-6' : 'left-1'}`} />
  </button>
);

export const RouteSettingsSheet: React.FC<{ settings: RouteSettings; onChange: (s: RouteSettings) => void; onOpenProofs: () => void; onClose: () => void }> = ({ settings, onChange, onOpenProofs, onClose }) => (
  <RouteSheet onClose={onClose} testId="sheet-ajustes-rota">
    <h2 className="text-xl font-black text-slate-800 dark:text-white">Ajustes da rota</h2>
    <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
      <div className="py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex-1"><b className="block text-slate-800 dark:text-white">Piloto automático</b><span className="text-sm text-slate-500">Depois do "Entregue", o app já abre o Waze na próxima parada. Você não precisa tocar em "Ir".</span></div>
          <Switch on={settings.autopilot} onClick={() => onChange({ ...settings, autopilot: !settings.autopilot })} testId="ajuste-piloto" />
        </div>
        {settings.autopilot && (
          <>
            <p className="mt-3 text-[11px] font-black uppercase tracking-widest text-slate-400">Antes de abrir o mapa, esperar</p>
            <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-1 mt-2" data-testid="ajuste-piloto-espera">
              {([[0, 'Na hora'], [5, '5 segundos'], [10, '10 segundos']] as [0 | 5 | 10, string][]).map(([v, l]) => (
                <button key={v} onClick={() => onChange({ ...settings, autopilotDelay: v })} className={`flex-1 py-2 rounded-lg text-sm font-bold ${settings.autopilotDelay === v ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`}>{l}</button>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-1.5">Os segundos servem para você cancelar se ainda for fazer alguma coisa na parada.</p>
          </>
        )}
      </div>
      <div className="flex items-center gap-3 py-3.5">
        <div className="flex-1"><b className="block text-slate-800 dark:text-white">Pedir foto ao marcar entregue</b><span className="text-sm text-slate-500">Abre a câmera depois do "Entregue". Dá para pular.</span></div>
        <Switch on={settings.askPhoto} onClick={() => onChange({ ...settings, askPhoto: !settings.askPhoto })} testId="ajuste-foto" />
      </div>
      <div className="flex items-center gap-3 py-3.5">
        <div className="flex-1"><b className="block text-slate-800 dark:text-white">Pedir quem recebeu</b><span className="text-sm text-slate-500">Porteiro, vizinho, a própria pessoa…</span></div>
        <Switch on={settings.askReceiver} onClick={() => onChange({ ...settings, askReceiver: !settings.askReceiver })} testId="ajuste-quem" />
      </div>
    </div>
    <p className="mt-3 text-[11px] font-black uppercase tracking-widest text-slate-400">Mensagem do "Estou chegando"</p>
    <textarea value={settings.arrivingTemplate} onChange={e => onChange({ ...settings, arrivingTemplate: e.target.value })} rows={4} className="mt-2 w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white text-sm leading-relaxed" data-testid="ajuste-mensagem" />
    <p className="text-xs text-slate-500 mt-1">O app troca {'{nome}'}, {'{plataforma}'}, {'{endereço}'} e {'{tempo}'} pelos dados da parada. {settings.arrivingTemplate !== DEFAULT_ARRIVING_TEMPLATE && <button onClick={() => onChange({ ...settings, arrivingTemplate: DEFAULT_ARRIVING_TEMPLATE })} className="text-brand dark:text-blue-400 font-black">Voltar ao texto padrão</button>}</p>
    <button onClick={onOpenProofs} className="mt-5 w-full py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-black flex items-center justify-center gap-2" data-testid="ver-comprovantes"><Camera className="w-5 h-5" /> Comprovantes dos últimos {PROOF_DAYS} dias</button>
    <p className="text-xs text-slate-500 mt-2 text-center">As fotos ficam guardadas só neste celular por {PROOF_DAYS} dias.</p>
  </RouteSheet>
);

// ---------- Comprovantes guardados ----------
const ProofRow: React.FC<{ rec: ProofRecord; onDelete: () => void }> = ({ rec, onDelete }) => {
  const url = useObjectUrl(rec.photo);
  const when = new Date(rec.at);
  const text = `Olá${rec.contactName ? `, ${rec.contactName.split(/\s+/)[0]}` : ''}! Seu pacote da ${rec.client} foi entregue em ${when.toLocaleDateString('pt-BR')} às ${when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} na ${rec.address}.${rec.receivedText ? ` ${rec.receivedText}.` : ''}`;
  return (
    <div className="flex gap-3 py-3" data-testid="linha-comprovante">
      {url ? <img src={url} alt="" className="w-16 h-16 rounded-xl object-cover shrink-0" /> : <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0 flex items-center justify-center text-2xl">📦</div>}
      <div className="flex-1 min-w-0">
        <p className="font-bold text-slate-800 dark:text-white text-[15px] leading-snug">{rec.address}</p>
        <p className="text-xs text-slate-500">{when.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} {when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · {rec.client}{rec.receivedText ? ` · ${rec.receivedText}` : ''}</p>
        <div className="flex gap-3 mt-1.5">
          <button onClick={() => sendWhatsApp(rec.phone, text, rec.photo)} className="text-sm font-black text-emerald-600 flex items-center gap-1"><Share2 className="w-4 h-4" /> Mandar</button>
          <button onClick={onDelete} className="text-sm font-bold text-slate-400 flex items-center gap-1"><Trash2 className="w-4 h-4" /> Apagar</button>
        </div>
      </div>
    </div>
  );
};

export const ProofsListSheet: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [items, setItems] = useState<ProofRecord[] | null>(null);
  const load = () => listProofs().then(setItems).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  return (
    <RouteSheet onClose={onClose} testId="sheet-comprovantes">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-black text-slate-800 dark:text-white">Comprovantes</h2>
        <button onClick={onClose} className="p-2 -mr-2 text-slate-400" aria-label="Fechar"><X className="w-5 h-5" /></button>
      </div>
      <p className="text-sm text-slate-500 mt-1">Últimos {PROOF_DAYS} dias, guardados neste celular.</p>
      {items === null ? <p className="mt-6 text-center text-slate-400">Carregando…</p>
        : items.length === 0 ? <p className="mt-6 text-center text-slate-500">Nenhum comprovante ainda.</p>
          : <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">{items.map(r => <ProofRow key={r.key} rec={r} onDelete={() => deleteProof(r.key).then(load)} />)}</div>}
    </RouteSheet>
  );
};
