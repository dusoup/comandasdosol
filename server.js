// Servidor do Comandas do Sol. Roda num computador do restaurante e atende os aparelhos pelo Wi-Fi.
// Não usa internet nem precisa instalar pacotes.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import sea from 'node:sea';
import { COLLS, Erro, apply, can, conf, emptyState, newId, patch, report, seedState } from './public/core.js';
import { billDoc, danfeDoc, orderDoc, testDoc } from './public/receipt.js';
import { listPrinters, send } from './src/printer.js';
import { buildNfce, cancel, notePayments, recheck, transmit } from './src/fiscal.js';
import pkg from './package.json' with { type: 'json' };

const EXE = sea.isSea(); // dentro do ComandasDoSol.exe, as telas vêm embutidas no próprio arquivo
const ROOT = EXE ? path.dirname(process.execPath) : path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(ROOT, 'public');
// A pasta dos dados continua "Comanda" para não perder o que já foi cadastrado.
const DATA = process.env.COMANDA_DADOS || (EXE ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'Comanda', 'dados') : path.join(ROOT, 'dados'));
const FOTOS = path.join(DATA, 'fotos'), BKP = path.join(DATA, 'copias');
let PORT = Number(process.env.PORT) || 8090;
for (const d of [FOTOS, BKP]) fs.mkdirSync(d, { recursive: true });

if (EXE) { // sem janela preta: o que seria escrito nela vai para um arquivo
  const log = path.join(DATA, 'comanda.log'); try { if (fs.statSync(log).size > 1e6) fs.renameSync(log, log + '.antigo'); } catch { /* primeiro uso */ }
  const w = (...a) => { try { fs.appendFileSync(log, `${new Date().toISOString()} ${a.map(x => x?.stack || String(x)).join(' ')}\n`); } catch { /* disco cheio */ } };
  console.log = w; console.error = w;
}
function box(msg) { // aviso na tela do Windows
  if (process.platform !== 'win32' || !EXE || process.env.COMANDA_SEM_NAVEGADOR) return;
  spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms;[void][Windows.Forms.MessageBox]::Show($env:COMANDA_MSG,"Comandas do Sol")'], { env: { ...process.env, COMANDA_MSG: msg }, windowsHide: true });
}
process.on('uncaughtException', e => { console.error(e); box(`O Comandas do Sol parou por um erro: ${e.message}\nDetalhes em ${path.join(DATA, 'comanda.log')}`); process.exit(1); });

// ---------- banco ----------
const db = new DatabaseSync(path.join(DATA, 'comanda.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
  CREATE TABLE IF NOT EXISTS docs(coll TEXT, id TEXT, json TEXT, PRIMARY KEY(coll,id));
  CREATE TABLE IF NOT EXISTS archive(id TEXT PRIMARY KEY, closed INTEGER, json TEXT);
  CREATE INDEX IF NOT EXISTS archive_closed ON archive(closed);
  CREATE TABLE IF NOT EXISTS ops(id TEXT PRIMARY KEY, at INTEGER);
  CREATE TABLE IF NOT EXISTS pins(user TEXT PRIMARY KEY, salt TEXT, hash TEXT);
  CREATE TABLE IF NOT EXISTS secrets(id TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user TEXT, at INTEGER);`);
const q = Object.fromEntries(Object.entries({
  put: 'INSERT OR REPLACE INTO docs VALUES(?,?,?)', del: 'DELETE FROM docs WHERE coll=? AND id=?',
  arch: 'INSERT OR REPLACE INTO archive VALUES(?,?,?)', unarch: 'DELETE FROM archive WHERE id=?', getArch: 'SELECT json FROM archive WHERE id=?',
  range: 'SELECT json FROM archive WHERE closed>=? AND closed<? ORDER BY closed DESC',
  op: 'INSERT INTO ops VALUES(?,?)', hasOp: 'SELECT 1 FROM ops WHERE id=?', oldOps: 'DELETE FROM ops WHERE at<?',
  pin: 'INSERT OR REPLACE INTO pins VALUES(?,?,?)', getPin: 'SELECT * FROM pins WHERE user=?', delPin: 'DELETE FROM pins WHERE user=?',
  sec: 'INSERT OR REPLACE INTO secrets VALUES(?,?)', getSec: 'SELECT value FROM secrets WHERE id=?', arJson: 'UPDATE archive SET json=? WHERE id=?',
  ses: 'INSERT INTO sessions VALUES(?,?,?)', getSes: 'SELECT user FROM sessions WHERE hash=? AND at>?', delSes: 'DELETE FROM sessions WHERE hash=?', delUserSes: 'DELETE FROM sessions WHERE user=?',
}).map(([k, sql]) => [k, db.prepare(sql)]));
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const state = emptyState();
const rows = db.prepare('SELECT * FROM docs').all();
if (rows.length) { for (const r of rows) if (COLLS.includes(r.coll)) state[r.coll][r.id] = JSON.parse(r.json); }
else {
  Object.assign(state, seedState());
  tx(() => { for (const c of COLLS) for (const d of Object.values(state[c])) q.put.run(c, d.id, JSON.stringify(d)); });
}
const needsSetup = () => !Object.values(state.users).some(u => u.role === 'admin' && u.active);

// ---------- PIN e sessão ----------
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const scrypt = (pin, salt) => crypto.scryptSync(pin, salt, 32).toString('hex');
function setPin(user, pin) {
  pin = String(pin || '');
  if (pin.length < 4 || pin.length > 40) throw new Erro('A senha precisa ter pelo menos 4 números ou letras.');
  const salt = crypto.randomBytes(16).toString('hex');
  q.pin.run(user, salt, scrypt(pin, salt)); q.delUserSes.run(user);
}
const fails = new Map(); // trava depois de 5 erros seguidos
function checkPin(user, pin, ip) {
  const k = user + '|' + ip, f = fails.get(k) || { n: 0, until: 0 };
  if (f.until > Date.now()) throw new Erro('Muitas tentativas. Espere 30 segundos.');
  const p = q.getPin.get(user);
  const ok = p && crypto.timingSafeEqual(Buffer.from(scrypt(String(pin), p.salt)), Buffer.from(p.hash));
  if (ok) { fails.delete(k); return; }
  if (fails.size > 5000) fails.clear();
  f.n++; if (f.n >= 5) { f.n = 0; f.until = Date.now() + 30e3; } fails.set(k, f);
  throw new Erro('Senha errada.');
}
const SESSION = 30 * 864e5;
function newSession(res, user) {
  const t = crypto.randomBytes(32).toString('hex');
  q.ses.run(sha(t), user, Date.now());
  res.setHeader('Set-Cookie', `comanda=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION / 1000}`);
}
const tokenOf = req => /(?:^|;\s*)comanda=([0-9a-f]{64})/.exec(req.headers.cookie || '')?.[1];
function whoIs(req) {
  const t = tokenOf(req), r = t && q.getSes.get(sha(t), Date.now() - SESSION), u = r && state.users[r.user];
  return u?.active ? u : null;
}

// ---------- redefinir senha pelo computador ----------
if (process.argv.includes('--redefinir-senha')) {
  const adm = Object.values(state.users).find(u => u.role === 'admin' && u.active);
  if (!adm) { console.log('Ainda não existe administrador. Abra o sistema normalmente para criar.'); box('Ainda não existe administrador. Abra o Comandas do Sol normalmente para criar.'); }
  else {
    const pin = String(crypto.randomInt(100000, 1000000)); setPin(adm.id, pin);
    if (EXE) box(`Nova senha de ${adm.name}: ${pin}\n\nEntre com ela e troque em Gestão, Equipe.`); else console.log(`\nNova senha de ${adm.name}: ${pin}\nEntre com ela e troque em Gestão > Equipe.\n`);
  }
  db.close(); process.exit(0);
}

// ---------- tempo real ----------
let rev = Date.now();
const clients = new Set();
const sse = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
function broadcast(type, data) { const m = sse(type, data); for (const c of clients) c.res.write(m); }
setInterval(() => broadcast('ping', { now: Date.now() }), 5000).unref();

function run(op, actor, extra) {
  if (typeof op?.opId !== 'string' || !/^[\w-]{8,60}$/.test(op.opId)) throw new Erro('Operação inválida.');
  if (q.hasOp.get(op.opId)) return rev; // reenvio depois de queda do Wi-Fi: não repete
  if (op.type === 'comanda.reopen' || op.type === 'nota.emit') { const r = q.getArch.get(String(op.id)); op = { ...op, record: r && JSON.parse(r.json) }; }
  const now = Date.now(), r = apply(state, op, actor, now);
  tx(() => {
    for (const [c, id, d] of r.changes) d ? q.put.run(c, id, JSON.stringify(d)) : q.del.run(c, id);
    if (r.archive) q.arch.run(r.archive.id, r.archive.closedAt, JSON.stringify(r.archive));
    if (r.unarchive) q.unarch.run(r.unarchive);
    extra?.();
    q.op.run(op.opId, now);
  });
  patch(state, r.changes); rev++;
  broadcast('patch', { rev, now, changes: r.changes });
  after(op, r); return rev;
}
// O que o próprio servidor muda (situação das notas), fora das ações das pessoas.
function put(coll, doc) {
  const id = doc.id;
  tx(() => {
    q.put.run(coll, id, JSON.stringify(doc));
    const a = coll === 'notas' && q.getArch.get(id); if (a) q.arJson.run(JSON.stringify({ ...JSON.parse(a.json), nota: doc }), id);
  });
  patch(state, [[coll, id, doc]]); rev++; broadcast('patch', { rev, now: Date.now(), changes: [[coll, id, doc]] });
}

// ---------- impressão ----------
const printers = () => conf(state, 'printers'), hasPrinter = d => printers()[d]?.kind && printers()[d].kind !== 'nenhuma';
const PLACE = { caixa: 'do caixa', cozinha: 'da cozinha', balcao: 'do balcão' };
async function print(dest, doc, drawer) {
  try { await send(printers()[dest], doc, drawer); } catch (e) { const m = `Impressora ${PLACE[dest]}: ${e.message}.`; console.error(m); broadcast('notice', { text: m, to: [dest, 'admin', 'caixa'] }); throw new Erro(m); }
}
const quiet = p => p.catch(() => {});
const title = i => { const t = state.tables[i.tableId], c = state.comandas[i.comandaId]; return (t ? `Mesa ${t.name}` : 'Viagem') + (c?.label ? ` ${c.label}` : ''); };
const record = id => { const r = q.getArch.get(String(id)); if (!r) throw new Erro('Conta não encontrada.'); return JSON.parse(r.json); };
const danfe = rec => danfeDoc(conf(state, 'main'), conf(state, 'fiscal'), { ...rec, items: rec.items.map(i => ({ ...i, code: state.products[i.productId]?.code })) }, rec.nota);
function after(op, r) {
  if (op.type === 'order.send' && printers().autoOrder) for (const st of ['cozinha', 'balcao']) {
    const l = r.changes.filter(([c, , d]) => c === 'items' && d?.station === st && d.status === 'novo').map(x => x[2]); if (l.length && hasPrinter(st)) quiet(print(st, orderDoc(title(l[0]), l)));
  }
  if (r.archive && printers().drawer && hasPrinter('caixa') && r.archive.comanda.payments.some(p => p.method === 'dinheiro')) quiet(print('caixa', [], true));
  if (r.changes.some(([c, , d]) => c === 'notas' && d)) setImmediate(pump);
}

// ---------- NFC-e ----------
const token = env => q.getSec.get('focus-' + env)?.value || '';
for (const n of Object.values(state.notas)) if (n.status === 'enviando') put('notas', { ...n, status: 'fila', tried: true });
let pumping = false;
async function pump() {
  if (pumping) return; pumping = true;
  try {
    for (const { id } of Object.values(state.notas).filter(n => n.status === 'fila').sort((a, b) => a.at - b.at)) {
      const upd = o => { if (state.notas[id]) put('notas', { ...state.notas[id], ...o }); }, n = state.notas[id];
      if (!n || n.status !== 'fila') continue;
      const rec = record(id), f = { ...conf(state, 'fiscal'), env: n.env };
      const res = await transmit(n, { token: token(n.env), build: () => buildNfce(rec, state, f), save: upd });
      if (res.status === 'fila' && res.msg === state.notas[id]?.msg && state.notas[id]?.status === 'fila') continue; // nada mudou, não incomoda os aparelhos
      upd({ ...res, ...(res.status === 'autorizada' && { pays: notePayments(rec, f) }) });
      if (res.status === 'autorizada' && printers().autoNota && hasPrinter('caixa')) quiet(print('caixa', danfe(record(id))));
      if (res.status === 'rejeitada') broadcast('notice', { text: `NFC-e rejeitada (${n.name}): ${res.msg}`, to: ['admin', 'caixa'] });
    }
  } catch (e) { console.error(e); } finally { pumping = false; }
}
setInterval(pump, 20e3).unref(); setTimeout(pump, 1500).unref();
setInterval(async () => { // contingência: confere se a Sefaz já recebeu; notas antigas saem da memória e ficam no histórico
  for (const n of Object.values(state.notas)) {
    if (n.status === 'autorizada' && n.cont) try { const g = await recheck(n, token(n.env)); if (g && !g.cont) put('notas', { ...n, ...g }); } catch { /* tenta na próxima */ }
    else if (Date.now() - n.at > 3 * 864e5 && ['autorizada', 'cancelada'].includes(n.status)) { q.del.run('notas', n.id); patch(state, [['notas', n.id, null]]); rev++; broadcast('patch', { rev, now: Date.now(), changes: [['notas', n.id, null]] }); }
  }
}, 6e5).unref();
function kick(user) { for (const c of clients) if (c.user === user) { c.res.end(sse('bye', {})); clients.delete(c); } }

// ---------- cópia de segurança diária ----------
function backup() {
  const d = new Date(), name = `comanda-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.db`, f = path.join(BKP, name);
  if (!fs.existsSync(f)) db.prepare('VACUUM INTO ?').run(f);
  fs.readdirSync(BKP).filter(x => /^comanda-[\d-]+\.db$/.test(x)).sort().slice(0, -14).forEach(x => fs.unlinkSync(path.join(BKP, x)));
  q.oldOps.run(Date.now() - 7 * 864e5);
}
const safeBackup = () => { try { backup(); } catch (e) { console.error('Falha na cópia de segurança:', e.message); } };
safeBackup(); setInterval(safeBackup, 36e5).unref();

// ---------- HTTP ----------
const LOOP = /^(::1|(::ffff:)?127\.)/;
const addresses = () => Object.entries(os.networkInterfaces())
  .flatMap(([n, l]) => l.filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254')).map(a => ({ n, ip: a.address })))
  .sort((a, b) => /virtual|vbox|vmware|vethernet|docker|wsl/i.test(a.n) - /virtual|vbox|vmware|vethernet|docker|wsl/i.test(b.n))
  .map(a => `http://${a.ip}:${PORT}`);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
const json = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
async function body(req, max) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Erro('Arquivo grande demais.'); parts.push(c); }
  return Buffer.concat(parts);
}
const bodyJson = async req => {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Erro('Formato inválido.');
  try { return JSON.parse(await body(req, 1e6)) ?? {}; } catch (e) { throw e instanceof Erro ? e : new Erro('Formato inválido.'); }
};
const imageExt = b => (b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? '.jpg' : b.subarray(0, 4).toString('latin1') === '\x89PNG' ? '.png'
  : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? '.webp' : null);
function page(res, rel, cache) { // telas embutidas no .exe
  let b; try { b = Buffer.from(sea.getRawAsset(rel)); } catch { return json(res, 404, { error: 'Não encontrado.' }); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(rel)] || 'application/octet-stream', 'Cache-Control': cache ? 'public, max-age=604800' : 'no-cache' }); res.end(b);
}
function file(res, base, rel, cache) {
  const f = path.resolve(base, rel);
  if (!f.startsWith(base + path.sep)) return json(res, 404, { error: 'Não encontrado.' });
  fs.readFile(f, (e, b) => {
    if (e) return json(res, 404, { error: 'Não encontrado.' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': cache ? 'public, max-age=604800' : 'no-cache' }); res.end(b);
  });
}

async function api(req, res, url) {
  const p = url.pathname.slice(5), post = req.method === 'POST', ip = req.socket.remoteAddress;
  if (p === 'public') return json(res, 200, { app: 'comanda', setup: needsSetup(), settings: state.settings.main, me: whoIs(req), users: Object.values(state.users).filter(u => u.active).map(({ id, name, role }) => ({ id, name, role })) });
  if (p === 'setup' && post) {
    if (!needsSetup()) throw new Erro('O sistema já foi configurado.');
    const b = await bodyJson(req), id = newId();
    if (!needsSetup()) throw new Erro('O sistema já foi configurado.');
    const root = { id, name: 'Instalação', role: 'admin' };
    run({ opId: newId(), type: 'user.save', user: { id, name: b.name, role: 'admin' } }, root, () => setPin(id, b.pin));
    run({ opId: newId(), type: 'settings.save', settings: { name: b.company } }, root);
    newSession(res, id); return json(res, 200, { ok: true });
  }
  if (p === 'login' && post) {
    const b = await bodyJson(req), u = Object.hasOwn(state.users, String(b.user)) && state.users[b.user];
    if (!u?.active) throw new Erro('Conta não encontrada.');
    checkPin(u.id, b.pin, ip); newSession(res, u.id); return json(res, 200, { ok: true });
  }
  if (p === 'logout' && post) { const t = tokenOf(req); if (t) q.delSes.run(sha(t)); res.setHeader('Set-Cookie', 'comanda=; Path=/; Max-Age=0'); return json(res, 200, { ok: true }); }

  const me = whoIs(req);
  if (!me) return json(res, 401, { error: 'Entre com sua conta.' });
  const manager = () => { if (!can(me.role, 'manage')) throw new Erro('Só o administrador pode fazer isso.'); };
  if (p === 'events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    const c = { res, user: me.id }; clients.add(c);
    res.write(sse('snapshot', { rev, now: Date.now(), me, state }));
    res.on('error', () => {}); req.on('close', () => clients.delete(c)); return;
  }
  if (p === 'op' && post) {
    const op = await bodyJson(req);
    if (op.type === 'user.save') {
      const id = String(op.user?.id), old = state.users[id];
      if (!op.pin && !q.getPin.get(id)) throw new Erro('Defina uma senha para a conta.');
      const r = run(op, me, () => { if (op.pin) setPin(id, op.pin); if (op.user.active === false) q.delUserSes.run(id); });
      if (id === me.id && op.pin) newSession(res, id); // troquei a minha senha: continuo dentro
      else if (op.pin || op.user.active === false || (old && old.role !== op.user.role)) kick(id);
      return json(res, 200, { rev: r });
    }
    if (op.type === 'fiscal.save') {
      manager(); const t = Object.entries(op.newTokens || {}).filter(([k, v]) => ['homologacao', 'producao'].includes(k) && typeof v === 'string' && v.trim());
      if (t.some(([, v]) => !/^[\x21-\x7e]{8,200}$/.test(v.trim()))) throw new Erro('Esse token parece incompleto. Copie de novo no painel da Focus NFe.');
      const r = run({ ...op, newTokens: undefined, tokens: Object.fromEntries(t.map(([k]) => [k, true])) }, me, () => t.forEach(([k, v]) => q.sec.run('focus-' + k, v.trim())));
      return json(res, 200, { rev: r });
    }
    if (op.type === 'user.delete') { const r = run(op, me, () => { q.delPin.run(op.id); q.delUserSes.run(op.id); }); kick(op.id); return json(res, 200, { rev: r }); }
    return json(res, 200, { rev: run(op, me) });
  }
  if (p === 'image' && post) {
    manager();
    const b = await body(req, 4e6), ext = imageExt(b);
    if (!ext) throw new Erro('Use uma imagem JPG, PNG ou WebP.');
    const name = crypto.createHash('sha256').update(b).digest('hex').slice(0, 24) + ext;
    fs.writeFileSync(path.join(FOTOS, name), b); return json(res, 200, { url: 'fotos/' + name });
  }
  if (p === 'report') {
    if (!can(me.role, 'reopen')) throw new Erro('Seu cargo não vê os relatórios.');
    const l = q.range.all(Number(url.searchParams.get('from')) || 0, Number(url.searchParams.get('to')) || 9e15).map(r => JSON.parse(r.json));
    return json(res, 200, { report: report(l), closed: l.slice(0, 200) });
  }
  if (p === 'net') return json(res, 200, { addresses: addresses(), clients: clients.size, version: pkg.version, data: me.role === 'admin' ? DATA : '', local: LOOP.test(ip) && EXE });
  if (p === 'printers') { manager(); return json(res, 200, { printers: await listPrinters() }); }
  if (p === 'print' && post) {
    const b = await bodyJson(req), dest = b.dest || 'caixa'; if (!PLACE[dest]) throw new Erro('Impressora desconhecida.');
    if (!hasPrinter(dest)) throw new Erro('Essa impressora ainda não foi configurada.');
    let doc;
    if (b.what === 'teste') { manager(); doc = testDoc(conf(state, 'main'), dest); }
    else if (b.what === 'pedido') { const l = Object.values(state.items).filter(i => i.orderId === b.id && i.station === dest && i.status !== 'cancelado'); if (!l.length) throw new Erro('Esse pedido não está mais aberto.'); doc = orderDoc(title(l[0]), l); }
    else {
      if (!can(me.role, 'pay', state.settings.main)) throw new Erro('Seu cargo não permite fazer isso.');
      const c = state.comandas[b.id];
      if (c) doc = billDoc(conf(state, 'main'), c, Object.values(state.items).filter(i => i.comandaId === c.id), state.tables[c.tableId]?.name);
      else { const r = record(b.id); if (b.what === 'nota' && r.nota?.status !== 'autorizada') throw new Erro('A NFC-e ainda não foi autorizada.'); doc = b.what === 'nota' ? danfe(r) : billDoc(conf(state, 'main'), r.comanda, r.items, r.tableName, r.closedAt); }
    }
    await print(dest, doc); return json(res, 200, { ok: true });
  }
  if (p === 'nota-cancelar' && post) {
    if (!can(me.role, 'nota')) throw new Erro('Seu cargo não permite fazer isso.');
    const b = await bodyJson(req), rec = record(b.id), n = state.notas[rec.id] || rec.nota, why = String(b.reason || '').trim();
    if (n?.status !== 'autorizada') throw new Erro('Só dá para cancelar uma nota autorizada.');
    if (why.length < 15 || why.length > 255) throw new Erro('Explique o motivo com pelo menos 15 letras.');
    try { await cancel(n, token(n.env), why); } catch (e) { throw new Erro(e.name === 'TypeError' || e.name === 'TimeoutError' ? 'Sem internet para cancelar a nota. Tente de novo.' : e.message); }
    put('notas', { ...n, status: 'cancelada', msg: why, by: me.name }); return json(res, 200, { ok: true });
  }
  if (p === 'stop' && post) { manager(); if (!LOOP.test(ip)) throw new Erro('Encerre pelo computador onde o Comandas do Sol está instalado.'); json(res, 200, { ok: true }); setTimeout(() => { db.close(); process.exit(0); }, 300); return; }
  if (p === 'backup') {
    manager();
    const f = path.join(DATA, `baixar-${newId()}.db`);
    db.prepare('VACUUM INTO ?').run(f); const b = fs.readFileSync(f); fs.unlinkSync(f);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="copia-comanda.db"' }); return res.end(b);
  }
  json(res, 404, { error: 'Não encontrado.' });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'");
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const rel = decodeURIComponent(url.pathname).slice(1) || 'index.html';
    if (rel.startsWith('fotos/')) return file(res, FOTOS, rel.slice(6), true);
    (EXE ? page.bind(null, res, rel) : file.bind(null, res, PUB, rel))(/^(img|fonts|lib)\//.test(rel));
  } catch (e) {
    if (!(e instanceof Erro) && !(e instanceof URIError)) console.error(e);
    if (!res.headersSent) json(res, e instanceof Erro || e instanceof URIError ? 400 : 500, { error: e instanceof Erro ? e.message : 'Erro no servidor.' }); else res.end();
  }
});
const openBrowser = u => { if (process.platform === 'win32' && !process.env.COMANDA_SEM_NAVEGADOR) spawn('cmd', ['/c', 'start', '', u], { detached: true, stdio: 'ignore' }).unref(); };
server.on('error', async e => {
  if (e.code !== 'EADDRINUSE') throw e;
  const j = await fetch(`http://127.0.0.1:${PORT}/api/public`, { signal: AbortSignal.timeout(3000) }).then(r => r.json()).catch(() => null);
  if (j?.app === 'comanda') { console.log('O Comandas do Sol já está aberto neste computador.'); openBrowser(`http://localhost:${PORT}`); setTimeout(() => process.exit(0), 1500); }
  else if (PORT < 8099) { PORT++; listen(); } else throw e; // outro programa usa essa porta
});
const listen = () => server.listen(PORT, '0.0.0.0');
server.on('listening', () => {
  console.log(`\n  COMANDAS DO SOL ${pkg.version} está funcionando.\n\n  Neste computador:  http://localhost:${PORT}`);
  for (const a of addresses()) console.log(`  Celulares e tablets no mesmo Wi-Fi:  ${a}`);
  console.log(''); if (!process.argv.includes('--quieto')) openBrowser(`http://localhost:${PORT}`);
});
listen();
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { db.close(); process.exit(0); });
