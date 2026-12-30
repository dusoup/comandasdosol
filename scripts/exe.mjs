// Gera dist/ComandasDoSol.exe: o Node.js oficial com o sistema embutido. Rode no Windows (ou aponte NODE_EXE para um node.exe).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { inject } from 'postject';
const base = process.env.NODE_EXE || process.execPath, win = base.endsWith('.exe'), out = win ? 'dist/ComandasDoSol.exe' : 'dist/comanda';
const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
fs.mkdirSync('dist', { recursive: true });
await build({ entryPoints: ['server.js'], outfile: 'dist/app.cjs', bundle: true, platform: 'node', format: 'cjs', target: 'node24', logOverride: { 'empty-import-meta': 'silent' } });
const assets = Object.fromEntries(fs.readdirSync('public', { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => { const p = path.join(f.parentPath, f.name).replaceAll('\\', '/'); return [p.replace(/^public\//, ''), p]; }));
fs.writeFileSync('dist/sea.json', JSON.stringify({ main: 'dist/app.cjs', output: 'dist/app.blob', disableExperimentalSEAWarning: true, useCodeCache: false, assets }));
execFileSync(process.execPath, ['--experimental-sea-config', 'dist/sea.json'], { stdio: 'inherit' });
fs.rmSync(out, { force: true }); fs.copyFileSync(base, out); fs.chmodSync(out, 0o755);
if (win) { // tira a assinatura do Node.js, que deixaria de valer com o arquivo mudado
  const b = fs.readFileSync(out), dir = b.readUInt32LE(0x3c) + 24 + 112 + 4 * 8, at = b.readUInt32LE(dir), size = b.readUInt32LE(dir + 4);
  if (size) { b.writeUInt32LE(0, dir); b.writeUInt32LE(0, dir + 4); fs.writeFileSync(out, at + size >= b.length - 8 ? b.subarray(0, at) : b); }
}
if (process.platform === 'win32') {
  const { rcedit } = await import('rcedit').then(m => ({ rcedit: m.default?.rcedit || m.rcedit || m.default }));
  await rcedit(out, { icon: 'instalador/comanda.ico', 'file-version': version, 'product-version': version, 'version-string': { ProductName: 'Comandas do Sol', FileDescription: 'Comandas do Sol', CompanyName: 'dusoup', OriginalFilename: 'ComandasDoSol.exe', InternalName: 'ComandasDoSol', LegalCopyright: 'Eduardo. Inclui Node.js (MIT).' } });
}
await inject(out, 'NODE_SEA_BLOB', fs.readFileSync('dist/app.blob'), { sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2' });
if (win) { // programa de janela, sem o console preto
  const f = fs.openSync(out, 'r+'), b = Buffer.alloc(4); fs.readSync(f, b, 0, 4, 0x3c); const pe = b.readUInt32LE(0);
  fs.readSync(f, b, 0, 4, pe); if (b.toString('latin1') !== 'PE\0\0') throw new Error('Cabeçalho PE inesperado');
  fs.writeSync(f, Buffer.from([2, 0]), 0, 2, pe + 24 + 68); fs.closeSync(f);
}
console.log(out, (fs.statSync(out).size / 1048576).toFixed(0) + ' MB');
