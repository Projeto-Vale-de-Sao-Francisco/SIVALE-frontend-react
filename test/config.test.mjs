// O modo demonstração só liga quando pedido: configuração ausente nunca mostra dado falso.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

test('só VITE_USE_MOCK=true liga a demonstração', async () => {
  const { useMock } = await import('../src/api/client.js');
  assert.equal(useMock('true'), true);
  for (const v of [undefined, '', 'false', 'TRUE ', '1', 'sim']) assert.equal(useMock(v), false, String(v));
});

test('sem variáveis de ambiente o app fala com a API, sem o prefixo /api', async () => {
  const { CONFIG } = await import('../src/api/client.js');
  assert.equal(CONFIG.mock, false);
  assert.equal(CONFIG.baseUrl, 'http://localhost:3000');
});
