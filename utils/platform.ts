import { Capacitor } from '@capacitor/core';

// App da Play Store. As regras do Google não deixam vender plano ali fora do
// pagamento da loja, então o app mostra só informação: sem preço e sem link.
export const isStoreApp = Capacitor.isNativePlatform();
