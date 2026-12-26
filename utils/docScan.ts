// Digitalizador de notas: regras puras (sem tela), usadas pelo DocumentScanner.
//
// Lançamento: fica escondido até VITE_DIGITALIZADOR=on na Vercel.
// Administradores (role = admin) já enxergam, para testar antes.

export const scannerFeatureEnabled = (role?: string) =>
  (import.meta as any).env?.VITE_DIGITALIZADOR === 'on' || role === 'admin';

export interface Pt { x: number; y: number }
export interface Corners { topLeft: Pt; topRight: Pt; bottomRight: Pt; bottomLeft: Pt }

export const A4_RATIO = 297 / 210;

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Proporção real da folha (altura / largura) a partir dos 4 cantos na foto.
// Foto tirada inclinada "achata" a folha; aqui a perspectiva é desfeita
// (método de Zhang e He para quadros brancos). Perto de A4, usa A4 exato.
export const pageRatio = (c: Corners, imgW: number, imgH: number): number => {
  const byEdges = (dist(c.topLeft, c.bottomLeft) + dist(c.topRight, c.bottomRight))
    / Math.max(1, dist(c.topLeft, c.topRight) + dist(c.bottomLeft, c.bottomRight));
  const long = Math.max(imgW, imgH);
  const m = (p: Pt): V3 => [(p.x - imgW / 2) / long, (p.y - imgH / 2) / long, 1];
  const [m1, m2, m3, m4] = [m(c.topLeft), m(c.topRight), m(c.bottomLeft), m(c.bottomRight)];
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3);
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
  const n2 = m2.map((v, i) => k2 * v - m1[i]) as V3;
  const n3 = m3.map((v, i) => k3 * v - m1[i]) as V3;
  // Distância focal (em relação ao lado maior). Sem estimativa confiável, a de um celular comum.
  const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  const f = f2 > 0.25 && f2 < 4 ? Math.sqrt(f2) : 0.75;
  const len = (n: V3) => Math.hypot(n[0] / f, n[1] / f, n[2]);
  let ratio = len(n3) / len(n2);
  if (!Number.isFinite(ratio) || ratio / byEdges > 1.6 || byEdges / ratio > 1.6) ratio = byEdges;
  if (Math.abs(ratio / A4_RATIO - 1) < 0.07) return A4_RATIO;
  if (Math.abs(ratio * A4_RATIO - 1) < 0.07) return 1 / A4_RATIO;
  return ratio;
};

export const defaultCorners = (w: number, h: number): Corners => {
  const dx = w * 0.08, dy = h * 0.08;
  return { topLeft: { x: dx, y: dy }, topRight: { x: w - dx, y: dy }, bottomRight: { x: w - dx, y: h - dy }, bottomLeft: { x: dx, y: h - dy } };
};

// Onde a imagem entra na folha A4 (mm). Folha A4 ocupa tudo; cupom comprido fica centralizado.
export const pdfPlacement = (w: number, h: number) => {
  const landscape = w > h;
  const [pw, ph] = landscape ? [297, 210] : [210, 297];
  const scale = Math.min(pw / w, ph / h);
  const iw = w * scale, ih = h * scale;
  return { landscape, x: (pw - iw) / 2, y: (ph - ih) / 2, w: iw, h: ih };
};

// "Nota - Agro Silva - 24-12-2026"
export const scanName = (client?: string, now: Date = new Date()) => {
  const d = [String(now.getDate()).padStart(2, '0'), String(now.getMonth() + 1).padStart(2, '0'), now.getFullYear()].join('-');
  return ['Nota', (client || '').trim(), d].filter(Boolean).join(' - ');
};

// Nome aceito por Windows, Android e iPhone.
export const safeFileName = (name: string) =>
  `${name.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Nota'}.pdf`;

export const fileSizeLabel = (bytes: number) =>
  bytes < 100 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`;

export const SCAN_DAYS = 30;
export const isExpired = (at: string, now: Date = new Date()) =>
  now.getTime() - new Date(at).getTime() > SCAN_DAYS * 86400000;
