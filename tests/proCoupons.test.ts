// Testes dos cupons de 30 dias PRO.
// Rodar: node --experimental-strip-types --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../utils/proCoupons.ts';

test('código: tira espaços e deixa em maiúsculas', () => {
  assert.equal(C.normalizeCouponCode(' fretesp 30 '), 'FRETESP30');
  assert.equal(C.isValidCouponCode('ab'), false);
  assert.equal(C.isValidCouponCode('frete-sp'), true);
  assert.equal(C.isValidCouponCode('frete!'), false);
});

test('situação do cupom', () => {
  const now = new Date('2026-12-10T12:00:00Z').getTime();
  const base = { active: true, expires_at: '2026-12-31T23:59:59-03:00', uses_count: 3, max_uses: 10 };
  assert.equal(C.couponStatus(base, now), 'ativo');
  assert.equal(C.couponStatus({ ...base, uses_count: 10 }, now), 'esgotado');
  assert.equal(C.couponStatus({ ...base, expires_at: '2026-12-01T00:00:00Z' }, now), 'vencido');
  assert.equal(C.couponStatus({ ...base, active: false }, now), 'desativado');
});

test('mensagens de erro em português', () => {
  assert.match(C.couponErrorMessage('sold_out'), /todas as pessoas/);
  assert.match(C.couponErrorMessage('expired', '2026-12-20T23:59:59-03:00'), /20\/12\/2026/);
  assert.match(C.couponErrorMessage('xyz'), /Tente de novo/);
});

test('link e texto para o grupo', () => {
  assert.equal(C.couponLink('fretesp30'), 'https://www.controlfrete.com.br/?cupom=FRETESP30');
  assert.match(C.couponShareText('fretesp30'), /\*FRETESP30\*/);
  assert.equal(C.endOfDayBrasilia('2026-12-31'), '2027-01-01T02:59:59.000Z');
});
