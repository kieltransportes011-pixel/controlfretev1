// Digitalizador de notas: tratamento da foto e montagem do PDF. Roda tudo no aparelho.
import { Corners, defaultCorners, pageRatio, pdfPlacement } from './docScan';

const MAX_PHOTO = 2600; // lado maior da foto, para não estourar a memória do celular
const MAX_PAGE = 2200;

const newCanvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

const toJpeg = (c: HTMLCanvasElement, quality: number) => new Promise<Blob>((ok, bad) =>
  c.toBlob(b => (b ? ok(b) : bad(new Error('Não foi possível gerar a imagem'))), 'image/jpeg', quality));

const loadImage = (blob: Blob) => new Promise<HTMLImageElement>((ok, bad) => {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); ok(img); };
  img.onerror = () => { URL.revokeObjectURL(url); bad(new Error('Foto inválida')); };
  img.src = url;
});

// Abre a foto já na posição certa (o <img> respeita a rotação gravada pelo celular) e reduz.
export const photoToCanvas = async (blob: Blob): Promise<HTMLCanvasElement> => {
  const img = await loadImage(blob);
  const scale = Math.min(1, MAX_PHOTO / Math.max(img.naturalWidth, img.naturalHeight));
  const c = newCanvas(img.naturalWidth * scale, img.naturalHeight * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c;
};

export const normalizePhoto = async (file: Blob) => toJpeg(await photoToCanvas(file), 0.9);

// Acha a folha na foto. Sem certeza, devolve found = false e a pessoa ajusta os cantos.
export const findCorners = async (photo: HTMLCanvasElement): Promise<{ corners: Corners; found: boolean }> => {
  try {
    const { scanDocument } = await import('scanic');
    const r = await scanDocument(photo, { mode: 'detect' });
    if (r.success && r.corners && r.isValid !== false && (r.confidence ?? 1) >= 0.5) return { corners: r.corners, found: true };
  } catch (e) {
    console.error('Digitalizador: falha ao achar as bordas', e);
  }
  return { corners: defaultCorners(photo.width, photo.height), found: false };
};

// Tira a sombra e clareia o papel: divide cada ponto pelo tom do papel em volta dele.
const cleanPaper = (c: HTMLCanvasElement) => {
  const ctx = c.getContext('2d')!;
  const { width: W, height: H } = c;
  const data = ctx.getImageData(0, 0, W, H);
  const p = data.data;
  const B = Math.max(16, Math.round(Math.max(W, H) / 40));
  const gw = Math.ceil(W / B), gh = Math.ceil(H / B);
  const block = new Float32Array(gw * gh);
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y / B) * gw;
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const l = (p[k] + p[k + 1] + p[k + 2]) / 3;
      const q = row + Math.floor(x / B);
      if (l > block[q]) block[q] = l;
    }
  }
  // O piso evita que uma área toda preta (logotipo, tarja) vire branca.
  const floor = block.reduce((a, b) => Math.max(a, b), 0) * 0.45;
  const paper = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let best = floor;
    for (let j = Math.max(0, y - 1); j <= Math.min(gh - 1, y + 1); j++)
      for (let i = Math.max(0, x - 1); i <= Math.min(gw - 1, x + 1); i++) best = Math.max(best, block[j * gw + i]);
    paper[y * gw + x] = best || 255;
  }
  for (let y = 0; y < H; y++) {
    const fy = Math.min(gh - 1, Math.max(0, y / B - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), v = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(gw - 1, Math.max(0, x / B - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), u = fx - x0;
      const bg = (paper[y0 * gw + x0] * (1 - u) + paper[y0 * gw + x1] * u) * (1 - v)
        + (paper[y1 * gw + x0] * (1 - u) + paper[y1 * gw + x1] * u) * v;
      const k = (y * W + x) * 4;
      for (let j = 0; j < 3; j++) p[k + j] = (p[k + j] / bg * 1.15 - 0.12) * 262; // o array já limita a 0..255
    }
  }
  ctx.putImageData(data, 0, 0);
};

export interface PageImage { blob: Blob; width: number; height: number }

// Recorta, endireita, limpa e gira. `turns` = quantos quartos de volta para a direita.
export const renderPage = async (photo: HTMLCanvasElement, corners: Corners, turns: number, clean: boolean): Promise<PageImage> => {
  const { extractDocument } = await import('scanic');
  const r = await extractDocument(photo, corners, { output: 'canvas' });
  const flat = r.output as HTMLCanvasElement | null;
  if (!r.success || !flat) throw new Error(r.message || 'Não foi possível recortar');
  const ratio = pageRatio(corners, photo.width, photo.height);
  const h = Math.min(MAX_PAGE, MAX_PAGE * ratio, Math.max(flat.height, flat.width * ratio));
  const w = h / ratio;
  const t = ((turns % 4) + 4) % 4;
  const out = t % 2 ? newCanvas(h, w) : newCanvas(w, h);
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate(t * Math.PI / 2);
  ctx.drawImage(flat, -w / 2, -h / 2, w, h);
  if (clean) cleanPaper(out);
  return { blob: await toJpeg(out, 0.8), width: out.width, height: out.height };
};

export const buildScanPdf = async (pages: PageImage[]): Promise<Blob> => {
  const { jsPDF } = await import('jspdf');
  let doc: InstanceType<typeof jsPDF> | null = null;
  for (const page of pages) {
    const at = pdfPlacement(page.width, page.height);
    const orientation = at.landscape ? 'landscape' : 'portrait';
    if (!doc) doc = new jsPDF({ unit: 'mm', format: 'a4', orientation });
    else doc.addPage('a4', orientation);
    doc.addImage(new Uint8Array(await page.blob.arrayBuffer()), 'JPEG', at.x, at.y, at.w, at.h);
  }
  return doc!.output('blob');
};

export const makeThumb = async (page: PageImage): Promise<Blob> => {
  const img = await loadImage(page.blob);
  const c = newCanvas(120, 120 * page.height / page.width);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return toJpeg(c, 0.7);
};
