// Testes da manutenção que lança no Contas.
// Rodar: node --experimental-strip-types --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billForMaintenance, paidMaintenanceExpenses, tagMaintenanceBills, billBadge } from '../utils/maintenanceBill.ts';

const log = { id: 'm1', date: '2026-12-29', description: ' Troca de óleo ', cost: 850.5 };

test('já paguei: conta paga, na data do serviço, com a origem', () => {
  assert.deepEqual(billForMaintenance(log, { mode: 'PAID', source: 'DRIVER' }, 'ABC1D23'), {
    id: 'm1', description: 'Manutenção ABC1D23: Troca de óleo', value: 850.5, due_date: '2026-12-29',
    status: 'pago', recurrence: 'unica', payment_source: 'DRIVER',
  });
});

test('vou pagar depois: conta aberta no vencimento, sem origem', () => {
  const b = billForMaintenance(log, { mode: 'LATER', dueDate: '2027-01-10' })!;
  assert.equal(b.status, 'aberto');
  assert.equal(b.due_date, '2027-01-10');
  assert.equal(b.payment_source, null);
  assert.equal(billBadge(b), 'A pagar 10/01');
});

test('não lançar ou valor zero: nenhuma conta', () => {
  assert.equal(billForMaintenance(log, { mode: 'NONE' }), null);
  assert.equal(billForMaintenance({ ...log, cost: 0 }, { mode: 'PAID', source: 'COMPANY' }), null);
});

test('Início só desconta manutenção paga; aluguel e conta aberta ficam de fora', () => {
  const paid = billForMaintenance(log, { mode: 'PAID', source: 'COMPANY' })!;
  const open = { ...billForMaintenance({ ...log, id: 'm2' }, { mode: 'LATER', dueDate: '2027-01-10' })! };
  const rent = { id: 'x', description: 'Aluguel', value: 900, due_date: '2026-12-05', status: 'pago', payment_source: 'COMPANY' };
  const logs = [{ id: 'm1' }, { id: 'm2' }];
  const out = paidMaintenanceExpenses([paid, open, rent], logs);
  assert.deepEqual(out.map(e => [e.id, e.value, e.source]), [['m1', 850.5, 'COMPANY']]);
  const tagged = tagMaintenanceBills([paid, open, rent], logs) as any[];
  assert.equal(tagged[0].source, 'COMPANY');
  assert.equal(tagged[2], rent);
});
