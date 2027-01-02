import { Capacitor } from '@capacitor/core';
import { DocumentScanner } from '@capacitor-mlkit/document-scanner';

// Câmera do Google que acha as bordas da nota ao vivo. Só no app Android.
// O Google baixa essa parte no celular na primeira vez. Enquanto não estiver
// pronta, ou em celular que não aceita, o digitalizador usa a câmera comum.
const isAndroidApp = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export async function prepareGoogleScan(): Promise<boolean> {
  if (!isAndroidApp()) return false;
  try {
    const { available } = await DocumentScanner.isGoogleDocumentScannerModuleAvailable();
    if (!available) DocumentScanner.installGoogleDocumentScannerModule().catch(() => {});
    return available;
  } catch {
    return false;
  }
}

// Cancelar na câmera chega como erro com "Result code: 0".
export const isScanCancelled = (e: unknown) => /Result code: 0\b/.test(String((e as any)?.message ?? e));

// Páginas já recortadas pelo Google. Devolve null se a pessoa desistiu.
export async function googleScan(): Promise<Blob[] | null> {
  let images: string[];
  try {
    const r = await DocumentScanner.scanDocument({ galleryImportAllowed: false, pageLimit: 10, resultFormats: 'JPEG', scannerMode: 'FULL' });
    images = r.scannedImages || [];
  } catch (e) {
    if (isScanCancelled(e)) return null;
    throw e;
  }
  return Promise.all(images.map(async uri => (await fetch(Capacitor.convertFileSrc(uri))).blob()));
}
