import React, { useEffect, useState } from 'react';
import { CircleDot, Plus, RotateCw, Trash2 } from 'lucide-react';
import { supabase } from '../supabase';
import { Vehicle } from '../types';
import { tireInfo, TIRE_POSITIONS, DEFAULT_ROTATION_KM } from '../utils/tires';
import { useConfirm } from '../contexts/ConfirmContext';

// Pneus do caminhão (dentro da tela do veículo). Busca e grava direto na tabela vehicle_tires.
// Se a tabela ainda não existir no banco, a seção simplesmente não aparece.

interface Tire {
  id: string; vehicle_id: string; position: string; brand?: string | null; fire_number?: string | null;
  installed_km: number; installed_date: string; last_rotation_km?: number | null; recaps: number;
  status: 'em_uso' | 'estoque' | 'descartado';
}

export const VehicleTires: React.FC<{ vehicle: Vehicle; userId: string }> = ({ vehicle, userId }) => {
  const confirm = useConfirm();
  const [tires, setTires] = useState<Tire[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [position, setPosition] = useState(TIRE_POSITIONS[0]);
  const [brand, setBrand] = useState('');
  const [fire, setFire] = useState('');
  const [km, setKm] = useState(String(vehicle.current_km || ''));
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const { data, error } = await supabase.from('vehicle_tires').select('*').eq('vehicle_id', vehicle.id).order('position', { ascending: true });
    if (error) { setAvailable(false); return; }
    setTires((data ?? []) as Tire[]);
  };
  useEffect(() => { load(); }, [vehicle.id]);

  if (!available) return null;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { error } = await supabase.from('vehicle_tires').insert([{ user_id: userId, vehicle_id: vehicle.id, position, brand: brand || null, fire_number: fire || null, installed_km: Number(km) || 0, installed_date: new Date().toISOString().slice(0, 10), recaps: 0, status: 'em_uso' }]);
    setSaving(false);
    if (!error) { setShowForm(false); setBrand(''); setFire(''); load(); }
  };
  const rotate = async (t: Tire) => { await supabase.from('vehicle_tires').update({ last_rotation_km: vehicle.current_km }).eq('id', t.id); load(); };
  const discard = async (t: Tire) => {
    if (!(await confirm({ title: 'Tirar este pneu de uso?', message: `${t.position}${t.fire_number ? ` (fogo ${t.fire_number})` : ''} vai para "descartado".`, confirmLabel: 'Tirar de uso', danger: true }))) return;
    await supabase.from('vehicle_tires').update({ status: 'descartado' }).eq('id', t.id); load();
  };

  const inUse = (tires ?? []).filter(t => t.status === 'em_uso');
  const alerts = inUse.filter(t => { const i = tireInfo(t, vehicle.current_km); return i.needsRotation || i.nearEndOfLife; }).length;
  const n = (v: number) => v.toLocaleString('pt-BR');

  return (
    <div data-testid="pneus" className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-[0.2em]">
          <CircleDot className="w-3.5 h-3.5" /> Pneus {alerts > 0 && <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px]">{alerts}</span>}
        </h2>
        <button onClick={() => setShowForm(s => !s)} className="text-[10px] font-black text-brand dark:text-blue-300 uppercase tracking-widest flex items-center gap-1"><Plus className="w-3 h-3" /> Pneu</button>
      </div>

      {showForm && (
        <form onSubmit={add} className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 grid grid-cols-2 gap-3">
          <select aria-label="Posição" value={position} onChange={e => setPosition(e.target.value)} className="col-span-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm dark:text-white">
            {TIRE_POSITIONS.map(p => <option key={p}>{p}</option>)}
          </select>
          <input aria-label="Marca" placeholder="Marca (opcional)" value={brand} onChange={e => setBrand(e.target.value)} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm dark:text-white" />
          <input aria-label="Número de fogo" placeholder="Nº de fogo (opcional)" value={fire} onChange={e => setFire(e.target.value)} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm dark:text-white" />
          <label className="col-span-2 text-xs font-bold text-slate-500">KM do caminhão quando o pneu foi colocado
            <input type="number" value={km} onChange={e => setKm(e.target.value)} className="mt-1 w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm dark:text-white" />
          </label>
          <button disabled={saving} className="col-span-2 py-3 rounded-xl bg-brand text-white text-xs font-black uppercase tracking-widest disabled:opacity-60">Salvar pneu</button>
        </form>
      )}

      {tires && inUse.length === 0 && !showForm && (
        <p className="px-1 text-xs text-slate-400 font-semibold">Cadastre os pneus para saber quanto cada um rodou e quando fazer o rodízio (a cada {n(DEFAULT_ROTATION_KM)} km).</p>
      )}

      {inUse.map(t => {
        const i = tireInfo(t, vehicle.current_km);
        const warn = i.needsRotation || i.nearEndOfLife;
        return (
          <div key={t.id} className={`p-3 rounded-2xl border bg-white dark:bg-slate-800 ${warn ? 'border-amber-300 dark:border-amber-700' : 'border-slate-100 dark:border-slate-700'}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-black text-slate-800 dark:text-white">{t.position}</p>
                <p className="text-[11px] font-semibold text-slate-500">{[t.brand, t.fire_number && `fogo ${t.fire_number}`, t.recaps ? `${t.recaps} recapagem(ns)` : ''].filter(Boolean).join(' · ') || 'Sem marca informada'}</p>
              </div>
              <div className="flex gap-1 shrink-0">
                <button onClick={() => rotate(t)} title="Marcar rodízio feito agora" className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"><RotateCw className="w-4 h-4" /></button>
                <button onClick={() => discard(t)} title="Tirar de uso" className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
              <div className={`h-full ${i.nearEndOfLife ? 'bg-red-500' : 'bg-brand-secondary'}`} style={{ width: `${i.lifeUsedPct}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Rodou {n(i.kmRun)} km ({i.lifeUsedPct}% da vida estimada)
              {i.needsRotation && <span className="text-amber-600 dark:text-amber-400"> · Rodízio vencido ({n(i.kmSinceRotation)} km desde o último)</span>}
              {i.nearEndOfLife && <span className="text-red-600 dark:text-red-400"> · Perto do fim da vida</span>}
            </p>
          </div>
        );
      })}
    </div>
  );
};
