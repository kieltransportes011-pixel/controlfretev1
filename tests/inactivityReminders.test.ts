// Testes dos lembretes para quem parou de lançar ou nunca lançou um frete.
// Rodar: node --experimental-strip-types --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderPush, STOPPED_REMINDERS, NEVER_REMINDERS, NEW_REMINDERS_START } from '../supabase/functions/_shared/engagement.ts';

const at18h = (day: string) => new Date(day + 'T21:00:00Z');
const daysBefore = (day: string, n: number) => new Date(at18h(day).getTime() - n * 86400000).toISOString();
const none = new Set<string>();
const stopped = (day: string, n: number) => ({ createdAt: daysBefore(day, 300), lastEntryAt: daysBefore(day, n), totalFreights: 3 });
const never = (day: string, n: number) => ({ createdAt: daysBefore(day, n), lastEntryAt: null, totalFreights: 0 });
const AFTER = '2027-02-10';
const BEFORE = '2026-12-24';

test('quem parou recebe só em 7, 14, 21, 45 e 90 dias', () => {
  for (let d = 0; d <= 200; d++) assert.deepEqual(reminderPush(stopped(AFTER, d), none, at18h(AFTER)), STOPPED_REMINDERS[d] ?? null, `${d} dias`);
});

test('quem nunca lançou frete recebe só em 2, 7 e 30 dias do cadastro', () => {
  for (let d = 0; d <= 200; d++) assert.deepEqual(reminderPush(never(AFTER, d), none, at18h(AFTER)), NEVER_REMINDERS[d] ?? null, `${d} dias`);
});

test('antes da estreia só valem os prazos de 7, 14 e 21 dias', () => {
  for (let d = 0; d <= 200; d++) {
    assert.deepEqual(reminderPush(stopped(BEFORE, d), none, at18h(BEFORE)), d <= 21 ? STOPPED_REMINDERS[d] ?? null : null);
    assert.equal(reminderPush(never(BEFORE, d), none, at18h(BEFORE)), null);
  }
});

test('na estreia, quem já passou do prazo recebe só o último da lista', () => {
  const s = NEW_REMINDERS_START;
  const n = (d: number) => reminderPush(never(s, d), none, at18h(s));
  const p = (d: number) => reminderPush(stopped(s, d), none, at18h(s));
  assert.equal(n(1), null);
  assert.equal(n(5), NEVER_REMINDERS[2]);
  assert.equal(n(29), NEVER_REMINDERS[7]);
  assert.equal(n(250), NEVER_REMINDERS[30]);
  assert.equal(p(30), null);
  assert.equal(p(60), STOPPED_REMINDERS[45]);
  assert.equal(p(130), STOPPED_REMINDERS[90]);
  assert.equal(reminderPush(never('2027-01-06', 250), none, at18h('2027-01-06')), null);
});

test('dia de campanha adia para o primeiro dia livre, um aviso por pessoa', () => {
  const campaigns = new Set(['2026-12-28', '2026-12-29', '2026-12-30']);
  const u = stopped('2026-12-28', 21);
  for (const d of campaigns) assert.equal(reminderPush(u, campaigns, at18h(d)), null);
  assert.equal(reminderPush(u, campaigns, at18h('2026-12-31')), STOPPED_REMINDERS[21]);
  assert.equal(reminderPush(u, campaigns, at18h('2027-01-01')), null);
  // Lançou um frete enquanto o aviso esperava: não recebe mais.
  assert.equal(reminderPush({ ...u, lastEntryAt: at18h('2026-12-29').toISOString() }, campaigns, at18h('2026-12-31')), null);
});

test('campanha no dia da estreia adia a estreia', () => {
  const c = new Set([NEW_REMINDERS_START]);
  const u = never(NEW_REMINDERS_START, 100);
  assert.equal(reminderPush(u, c, at18h(NEW_REMINDERS_START)), null);
  assert.equal(reminderPush(u, c, at18h('2027-01-06')), NEVER_REMINDERS[30]);
});
