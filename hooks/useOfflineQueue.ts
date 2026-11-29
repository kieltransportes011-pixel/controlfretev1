import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../supabase';
import { enqueue, flushQueue, isNetworkError, QueuedInsert, readQueue } from '../utils/offlineQueue';

// Fila de lançamentos feitos sem internet. Envia sozinha quando o sinal volta
// (evento "online", ao abrir o app e a cada 1 minuto enquanto houver algo na fila).

const store = typeof window !== 'undefined' ? window.localStorage : (undefined as any);

export function useOfflineQueue(userId: string | undefined, onSynced: (r: { sent: number; rejected: string[] }) => void) {
  const [items, setItems] = useState<QueuedInsert[]>(() => (store ? readQueue(store) : []));
  const [syncing, setSyncing] = useState(false);
  const busy = useRef(false);
  const syncedRef = useRef(onSynced);
  syncedRef.current = onSynced;

  const flush = useCallback(async () => {
    if (!userId || busy.current || !store || readQueue(store).length === 0) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    busy.current = true; setSyncing(true);
    try {
      const r = await flushQueue(store, async (it) => {
        if (it.row.user_id && it.row.user_id !== userId) return { error: { message: 'Lançamento de outra conta' } };
        const { error } = await supabase.from(it.table).upsert([it.row], { onConflict: 'id', ignoreDuplicates: true });
        return { error };
      });
      setItems(r.remaining);
      if (r.sent.length || r.rejected.length) syncedRef.current({ sent: r.sent.length, rejected: r.rejected.map(x => `${x.item.label}: ${x.message}`) });
    } finally {
      busy.current = false; setSyncing(false);
    }
  }, [userId]);

  useEffect(() => {
    flush();
    const on = () => flush();
    window.addEventListener('online', on);
    const t = window.setInterval(() => { if (readQueue(store).length) flush(); }, 60000);
    return () => { window.removeEventListener('online', on); window.clearInterval(t); };
  }, [flush]);

  // Tenta gravar; se não houver sinal, guarda na fila. Erro do banco é repassado (ex.: limite do plano).
  const insertOrQueue = useCallback(async (table: QueuedInsert['table'], row: QueuedInsert['row'], label: string): Promise<'sent' | 'queued'> => {
    const queue = () => { setItems(enqueue(store, { table, row, label })); return 'queued' as const; };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return queue();
    try {
      const { error } = await supabase.from(table).insert([row]);
      if (!error) return 'sent';
      if (isNetworkError(error)) return queue();
      throw error;
    } catch (e: any) {
      if (isNetworkError(e)) return queue();
      throw e;
    }
  }, []);

  return { items, syncing, flush, insertOrQueue };
}
