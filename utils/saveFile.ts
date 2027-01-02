import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

// Entrega um arquivo (PDF, planilha) para a pessoa.
// - No app Android: salva no cache do app e abre o "Compartilhar" do celular (WhatsApp, e-mail, Drive...).
// - No celular pelo navegador: usa o compartilhar do navegador quando ele aceita arquivo.
// - No computador: baixa o arquivo.

const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = reject;
  r.readAsDataURL(blob);
});

export type SaveResult = 'shared' | 'downloaded' | 'cancelled';

export async function saveOrShareFile(blob: Blob, filename: string, title: string, text?: string): Promise<SaveResult> {
  if (Capacitor.isNativePlatform()) {
    const data = await blobToBase64(blob);
    const written = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
    try {
      await Share.share({ title, text, files: [written.uri], dialogTitle: title });
      return 'shared';
    } catch {
      return 'cancelled';
    }
  }

  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as any;
  const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  if (isTouch && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title, ...(text ? { text } : {}) });
      return 'shared';
    } catch (e: any) {
      if (e?.name === 'AbortError') return 'cancelled';
      // se o compartilhar falhar, cai para o download
    }
  }

  downloadFile(blob, filename);
  return 'downloaded';
}

// Salva direto no aparelho pelo navegador, sem abrir o "Compartilhar".
export function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
