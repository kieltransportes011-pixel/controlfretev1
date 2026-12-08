// Testes da tela Clientes (resumo por cliente).
// Rodar: node --experimental-strip-types --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeClients, filterClients, normName } from '../utils/clientsSummary.ts';

const now = new Date(2026, 11, 8, 12);
const f = (id: string, client: string, date: string, totalValue: number, status = 'PAID', pendingValue = 0, dueDate?: string, receivedValue = status === 'PAID' ? totalValue : totalValue - pendingValue) =>
  ({ id, client, date, totalValue, status, pendingValue, receivedValue, dueDate });

const freights = [
  f('1', 'Cerâmica Boa Vista', '2026-11-17', 3200, 'PENDING', 3200, '2026-11-27'),
  f('2', ' ceramica  boa vista ', '2026-12-02', 3400, 'PARTIAL', 2000, '2026-12-15'),
  f('3', 'Cerâmica Boa Vista', '2026-10-01', 2900),
  f('4', 'Agro Sul', '2026-12-05', 5000),
  f('5', '', '2026-12-05', 999),
];
const clients = [
  { id: 'c1', name: 'Cerâmica Boa Vista', phone: '' },
  { id: 'c2', name: 'Sem Frete Ltda', phone: '11999990000' },
];

test('nome: ignora acento, maiúscula e espaços', () => {
  assert.equal(normName('  Cerâmica   BOA vista '), 'ceramica boa vista');
});

test('junta cadastro e fretes pelo nome, ignora frete sem cliente', () => {
  const list = summarizeClients(clients, freights, now);
  assert.equal(list.length, 3);
  const c = list.find(s => s.key === 'ceramica boa vista')!;
  assert.equal(c.record?.id, 'c1');
  assert.equal(c.name, 'Cerâmica Boa Vista');
  assert.equal(c.freights.length, 3);
  assert.equal(c.total, 9500);
  assert.equal(c.monthTotal, 3400);
  assert.equal(c.pending, 5200);
  assert.equal(c.overdue, 3200);
  assert.equal(c.lastDate, '2026-12-02');
  assert.deepEqual(c.open.map(x => x.id), ['1', '2']);
  const agro = list.find(s => s.key === 'agro sul')!;
  assert.equal(agro.record, undefined);
  assert.equal(agro.pending, 0);
});

test('filtros: devendo, mais fretes e busca', () => {
  const list = summarizeClients(clients, freights, now);
  assert.deepEqual(filterClients(list, 'owing').map(s => s.key), ['ceramica boa vista']);
  assert.deepEqual(filterClients(list, 'top').map(s => s.key), ['ceramica boa vista', 'agro sul']);
  assert.deepEqual(filterClients(list, 'all', 'ceram').map(s => s.key), ['ceramica boa vista']);
  assert.equal(filterClients(list, 'all').length, 3);
});
