import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from '../supabase';

// Registers this device for push notifications and keeps its token saved in
// Supabase so the backend knows where to send things like "conta vencendo"
// or "resposta do suporte". No-ops entirely on web — push tokens only make
// sense for the native Android app.
//
// A permissão NÃO é mais pedida na abertura do app. Quem ainda não respondeu
// vê o cartão "Ativar avisos" depois do primeiro frete (ver PushOptInCard),
// e o pedido do Android só aparece quando a pessoa toca em "Ativar".
// Quem já tinha permitido continua registrado automaticamente, como antes.

export type PushPermission = 'unsupported' | 'checking' | 'prompt' | 'granted' | 'denied';

export function usePushNotifications(userId: string | undefined) {
  const native = Capacitor.isNativePlatform();
  const [permission, setPermission] = useState<PushPermission>(native ? 'checking' : 'unsupported');

  useEffect(() => {
    if (!userId || !native) return;

    let cancelled = false;

    const saveToken = async (token: string) => {
      if (cancelled) return;
      await supabase.from('push_tokens').upsert(
        {
          user_id: userId,
          token,
          platform: Capacitor.getPlatform(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,token' }
      );
    };

    const registrationListener = PushNotifications.addListener('registration', (token) => {
      saveToken(token.value);
    });

    const registrationErrorListener = PushNotifications.addListener('registrationError', (error) => {
      console.error('Push registration error:', error);
    });

    const setup = async () => {
      const status = await PushNotifications.checkPermissions();
      if (cancelled) return;
      if (status.receive === 'granted') {
        setPermission('granted');
        await PushNotifications.register();
      } else if (status.receive === 'denied') {
        setPermission('denied');
      } else {
        setPermission('prompt');
      }
    };

    setup();

    return () => {
      cancelled = true;
      registrationListener.then(l => l.remove());
      registrationErrorListener.then(l => l.remove());
    };
  }, [userId, native]);

  // Chamado pelo botão "Ativar avisos".
  const requestPermission = useCallback(async () => {
    if (!native) return 'unsupported' as PushPermission;
    const requested = await PushNotifications.requestPermissions();
    if (requested.receive === 'granted') {
      setPermission('granted');
      await PushNotifications.register();
      return 'granted' as PushPermission;
    }
    setPermission('denied');
    return 'denied' as PushPermission;
  }, [native]);

  return { permission, requestPermission };
}
