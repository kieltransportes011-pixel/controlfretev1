// Testes do digitalizador de notas (regras puras).
// Rodar: node --experimental-strip-types --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A4_RATIO, isExpired, pageRatio, pdfPlacement, safeFileName, scanName, scannerFeatureEnabled } from '../utils/docScan.ts';

// Fotografa uma folha w x h (cm) inclinada, com uma câmera de celular, e devolve os cantos na foto.
const shoot = (w: number, h: number, tiltX: number, tiltY: number, spin = 0) => {
  const W = 3000, H = 4000, f = 0.75 * H, z = 45;
  const p = (x: number, y: number) => {
    [x, y] = [x * Math.cos(spin) - y * Math.sin(spin), x * Math.sin(spin) + y * Math.cos(spin)];
    const y1 = y * Math.cos(tiltX), z1 = y * Math.sin(tiltX);
    const x2 = x * Math.cos(tiltY) + z1 * Math.sin(tiltY), z2 = -x * Math.sin(tiltY) + z1 * Math.cos(tiltY) + z;
    return { x: W / 2 + f * x2 / z2, y: H / 2 + f * y1 / z2 };
  };
  return pageRatio({ topLeft: p(-w / 2, -h / 2), topRight: p(w / 2, -h / 2), bottomRight: p(w / 2, h / 2), bottomLeft: p(-w / 2, h / 2) }, W, H);
};

test('só o administrador vê enquanto não é lançado', () => {
  assert.equal(scannerFeatureEnabled('admin'), true);
  assert.equal(scannerFeatureEnabled('user'), false);
  assert.equal(scannerFeatureEnabled(undefined), false);
});

test('folha A4 sai A4, de frente ou inclinada', () => {
  assert.equal(shoot(21, 29.7, 0, 0), A4_RATIO);
  assert.equal(shoot(21, 29.7, 0.5, 0), A4_RATIO);
  assert.equal(shoot(21, 29.7, 0.4, -0.3, 0.2), A4_RATIO);
  assert.equal(shoot(29.7, 21, 0.4, 0.1), 1 / A4_RATIO);
});

test('cupom comprido mantém a proporção', () => {
  assert.ok(Math.abs(shoot(8, 24, 0.3, 0.1) - 3) < 0.1);
});

test('PDF: A4 ocupa a folha, cupom fica centralizado', () => {
  const a4 = pdfPlacement(1000, 1000 * A4_RATIO);
  assert.ok(Math.abs(a4.w - 210) < 0.01 && Math.abs(a4.h - 297) < 0.01);
  const c = pdfPlacement(500, 1500);
  assert.equal(Math.round(c.h), 297);
  assert.ok(c.x > 50 && c.y === 0);
  assert.equal(pdfPlacement(1400, 1000).landscape, true);
});

test('nome do arquivo', () => {
  const d = new Date(2026, 11, 4);
  assert.equal(scanName(' Agro Silva ', d), 'Nota - Agro Silva - 04-12-2026');
  assert.equal(scanName('', d), 'Nota - 04-12-2026');
  assert.equal(safeFileName('Nota: A/B?.pdf'), 'Nota A B.pdf');
  assert.equal(safeFileName('  '), 'Nota.pdf');
});

test('vence depois de 30 dias', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  assert.equal(isExpired('2026-11-27T12:00:00Z', now), false);
  assert.equal(isExpired('2026-11-25T12:00:00Z', now), true);
});
