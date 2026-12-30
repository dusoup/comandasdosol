// Testa o servidor de verdade: pedidos, permissões, impressora de rede e NFC-e contra uma Focus NFe simulada.
// Com COMANDA_EXE, testa o executável em vez do código.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { validDoc } from '../public/core.js';
import { share } from '../src/fiscal.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comanda-')), PORT = 18090, U = `http://127.0.0.1:${PORT}/`;
let app, focus, printer, cookies = {}, n = 0; const posts = [], prints = [], notes = new Map(); let mode = 'ok';
const wait = async (f, ms = 15e3) => { const end = Date.now() + ms; for (;;) { const r = await f(); if (r) return r; if (Date.now() > end) throw new Error('tempo esgotado'); await new Promise(r => setTimeout(r, 100)); } };
const api = async (p, data, who = 'adm') => { const r = await fetch(U + 'api/' + p, { method: data ? 'POST' : 'GET', headers: { Cookie: cookies[who] || '', ...(data && { 'Content-Type': 'application/json' }) }, body: data && JSON.stringify(data) }); const c = r.headers.get('set-cookie'); if (c) cookies[who] = c.split(';')[0]; return { status: r.status, ...(await r.json()) }; };
const op = (o, who) => api('op', { opId: `teste-${++n}-aaaa`, ...o }, who);
const start = async () => { const exe = process.env.COMANDA_EXE; app = spawn(exe || process.execPath, exe ? [] : ['--no-warnings', 'server.js'], { env: { ...process.env, COMANDA_DADOS: dir, PORT, COMANDA_SEM_NAVEGADOR: '1', COMANDA_FOCUS_URL: `http://127.0.0.1:${focus.address().port}` }, stdio: 'ignore' }); await wait(() => fetch(U + 'api/public').then(r => r.ok).catch(() => false), 40e3); };
const sell = async (id, extra = {}, items = [['x-bacon', 2], ['pudim', 1]], who = 'ana') => {
  assert.equal((await op({ type: 'order.send', orderId: 'o' + id, comandaId: id, tableId: 't-3', items: items.map(([p, qty], i) => ({ id: `${id}-${i}`, productId: 'b-' + p, qty, note: 'Sem cebola', extras: [] })) }, who)).status, 200);
  await op({ type: 'comanda.pay', id, payment: { id: 'p' + id, method: 'credito', value: 7480 } }); // 2x27 + 14 = 68,00 + 10%
  return op({ type: 'comanda.close', id, nota: true, ...extra });
};
const nota = id => api('report?from=0&to=9e15').then(r => r.closed.find(c => c.id === id)?.nota);

before(async () => {
  focus = http.createServer(async (q, s) => {
    let b = ''; for await (const c of q) b += c; const u = new URL(q.url, 'http://x'), ref = u.searchParams.get('ref') || decodeURIComponent(u.pathname.split('/')[3] || ''), out = (c, j) => { s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(j)); };
    if (q.headers.authorization !== 'Basic ' + Buffer.from('token-de-teste:').toString('base64')) return out(401, { mensagem: 'não autorizado' });
    if (q.method === 'GET') return notes.has(ref) ? out(200, notes.get(ref)) : out(404, { codigo: 'nao_encontrado' });
    if (q.method === 'DELETE') { notes.get(ref).status = 'cancelado'; return out(200, { status: 'cancelado' }); }
    posts.push({ ref, body: JSON.parse(b) });
    if (mode === 'rejeita') return out(201, { status: 'erro_autorizacao', status_sefaz: '778', mensagem_sefaz: 'Rejeição: Informado NCM inexistente' });
    if (notes.has(ref)) return out(422, { codigo: 'already_processed', mensagem: 'já processada' });
    notes.set(ref, { status: 'autorizado', chave_nfe: 'NFe' + '1'.repeat(44), numero: String(notes.size + 1), serie: '1', qrcode_url: 'https://exemplo.sefaz/qr?p=123', url_consulta_nf: 'https://exemplo.sefaz/consulta' });
    if (mode === 'cai') return s.destroy(); // autorizou, mas a resposta se perdeu
    out(201, notes.get(ref));
  }); await new Promise(r => focus.listen(0, '127.0.0.1', r));
  printer = net.createServer(c => { const l = []; c.on('data', d => l.push(d)); c.on('end', () => prints.push(Buffer.concat(l))); }); await new Promise(r => printer.listen(0, '127.0.0.1', r));
  await start();
});
after(() => { app?.kill(); focus.close(); printer.close(); focus.closeAllConnections(); });

test('contas pequenas', () => {
  assert.ok(validDoc('111.444.777-35')); assert.ok(!validDoc('111.444.777-36')); assert.ok(validDoc('11.222.333/0001-81')); assert.ok(validDoc('12.ABC.345/01DE-35')); assert.ok(!validDoc('00000000000'));
  assert.deepEqual(share(100, [1, 1, 1]), [33, 34, 33]); assert.equal(share(999, [5, 7, 11]).reduce((a, b) => a + b), 999);
});
test('primeira configuração, contas e permissões', async () => {
  assert.equal((await api('setup', { company: 'Cantina', name: 'Eduardo', pin: '4321' })).status, 200);
  assert.equal((await api('setup', { company: 'X', name: 'Y', pin: '4321' }, 'x')).status, 400);
  assert.equal((await op({ type: 'user.save', user: { id: 'ana', name: 'Ana', role: 'garcom' }, pin: '1111' })).status, 200);
  assert.equal((await api('login', { user: 'ana', pin: '9999' }, 'ana')).status, 400); assert.equal((await api('login', { user: 'ana', pin: '1111' }, 'ana')).status, 200);
  for (const o of [{ type: 'settings.save', settings: { name: 'H' } }, { type: 'fiscal.save', fiscal: {} }, { type: 'printers.save', printers: {} }, { type: 'nota.emit', id: 'x' }]) assert.equal((await op(o, 'ana')).status, 400);
  for (const p of ['printers', 'backup', 'report']) assert.equal((await api(p, null, 'ana')).status, 400);
  const page = await fetch(U); assert.equal(page.status, 200); assert.match(await page.text(), /app\.js/); assert.equal((await fetch(U + 'img/pizza.webp')).headers.get('content-type'), 'image/webp'); assert.equal((await fetch(U + '..%2fserver.js')).status, 404);
});
test('pedido sai na impressora da cozinha', async () => {
  const addr = `127.0.0.1:${printer.address().port}`, p = { kind: 'rede', addr, cols: 48, accents: false };
  assert.equal((await op({ type: 'printers.save', printers: { autoOrder: true, autoNota: true, drawer: false, caixa: p, cozinha: p, balcao: { kind: 'nenhuma' } } })).status, 200);
  assert.equal((await api('print', { what: 'teste', dest: 'caixa' })).status, 200); await wait(() => prints.length === 1); assert.match(prints[0].toString('latin1'), /acao, pao, cafe, tres/); prints.length = 0;
  await sell('semnota', { nota: false }); await wait(() => prints.length === 1); const t = prints[0].toString('latin1'); assert.match(t, /Mesa 3/); assert.match(t, /2x X-bacon/); assert.match(t, />> Sem cebola/); assert.doesNotMatch(t, /Pudim/); assert.equal(await nota('semnota'), undefined);
});
const fiscal = { on: true, auto: true, env: 'homologacao', cnpj: '11.222.333/0001-81', razao: 'Cantina Ltda', service: 'fora', ncm: '21069090', cfop: '5102', csosn: '102', origem: '0', trib: '10', ibsCst: '200', ibsClass: '200047', ibsUf: '0,1', ibsMun: 0, cbs: '0,9', ibsRed: 40 };
test('NFC-e autorizada, impressa e cancelada', async () => {
  assert.equal((await op({ type: 'fiscal.save', fiscal })).status, 400, 'sem token não liga');
  assert.equal((await op({ type: 'fiscal.save', fiscal, newTokens: { homologacao: 'token-de-teste' } })).status, 200);
  prints.length = 0; assert.equal((await sell('ruim', { doc: '123' })).status, 400); await op({ type: 'comanda.close', id: 'ruim', nota: false });
  await wait(() => prints.length === 1); prints.length = 0;
  assert.equal((await sell('n1', { doc: '111.444.777-35' })).status, 200); const v = await wait(async () => { const x = await nota('n1'); return x?.status === 'autorizada' && x; });
  assert.equal(v.chave.length, 44); const b = posts.at(-1).body; assert.equal(b.cpf_destinatario, '11144477735'); assert.equal(b.items.reduce((a, i) => a + i.valor_bruto, 0), 68); assert.deepEqual(b.formas_pagamento, [{ forma_pagamento: '03', valor_pagamento: 68, tipo_integracao: '2' }]);
  assert.match(b.data_emissao, /[+-]\d\d:\d\d$/); assert.ok(Math.abs(Date.parse(b.data_emissao) - Date.now()) < 6e4); assert.equal(b.items[0].cbs_valor, 0.29); assert.equal(b.items[0].cbs_aliquota_efetiva, 0.54);
  await wait(() => prints.length === 2); const t = prints.map(p => p.toString('latin1')).join(''); assert.match(t, /HOMOLOGACAO/); assert.match(t, /exemplo\.sefaz\/qr/); assert.match(t, /111\.444\.777-35/);
  const leak = JSON.stringify(await api('public')) + JSON.stringify(await api('report?from=0&to=9e15')); assert.ok(!leak.includes('token-de-teste'));
  assert.equal((await op({ type: 'comanda.reopen', id: 'n1' })).status, 400, 'com nota não reabre'); assert.equal((await api('nota-cancelar', { id: 'n1', reason: 'curto' })).status, 400);
  assert.equal((await api('nota-cancelar', { id: 'n1', reason: 'Cliente desistiu da compra' })).status, 200); assert.equal((await nota('n1')).status, 'cancelada'); assert.equal((await op({ type: 'comanda.reopen', id: 'n1' })).status, 200);
  assert.equal((await op({ type: 'comanda.close', id: 'n1', nota: true })).status, 200); await wait(async () => (await nota('n1'))?.status === 'autorizada'); assert.notEqual(posts.at(-1).ref, posts.at(-2).ref);
});
test('nota rejeitada pode ser reenviada', async () => {
  mode = 'rejeita'; await sell('n2'); const v = await wait(async () => { const x = await nota('n2'); return x?.status === 'rejeitada' && x; }); assert.match(v.msg, /NCM inexistente/);
  mode = 'ok'; assert.equal((await op({ type: 'nota.emit', id: 'n2' })).status, 200); await wait(async () => (await nota('n2')).status === 'autorizada');
});
test('resposta perdida não duplica a nota, nem com o sistema reiniciando', async () => {
  mode = 'cai'; await sell('n3'); await wait(async () => (await nota('n3'))?.status === 'fila'); const sent = posts.length; app.kill(); await new Promise(r => app.on('exit', r)); mode = 'ok';
  await start(); await wait(async () => (await nota('n3')).status === 'autorizada', 30e3); assert.equal(posts.length, sent);
});
if (process.platform === 'win32' && process.env.COMANDA_IMPRESSORA_TESTE) test('impressora instalada no Windows', async () => {
  const name = process.env.COMANDA_IMPRESSORA_TESTE, l = await api('printers'); assert.ok(l.printers.includes(name), JSON.stringify(l));
  const no = { kind: 'nenhuma' }; await op({ type: 'printers.save', printers: { caixa: { kind: 'sistema', addr: name, cols: 32, accents: true }, cozinha: no, balcao: no } });
  const got = []; const s = net.createServer(c => c.on('data', d => got.push(d))); await new Promise(r => s.listen(9100, '127.0.0.1', r));
  const r = await api('print', { what: 'teste', dest: 'caixa' }); assert.equal(r.status, 200, r.error); await wait(() => Buffer.concat(got).includes('Teste da impressora'), 60e3); s.close(); s.unref();
});
