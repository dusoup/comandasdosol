// Impressora térmica ESC/POS: pela rede (porta 9100) ou instalada no computador.
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';
const bytes = (t, accents) => Buffer.from([...(accents ? t : t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))].map(ch => {
  const n = ch.charCodeAt(0); if (n >= 32 && n < 127) return n; const i = accents ? CP850.indexOf(ch) : -1; return i >= 0 ? 128 + i : /\s/.test(ch) ? 32 : ch === 'º' || ch === 'ª' ? 46 : 63;
}));
export function wrap(t, w) {
  const out = [], pad = /^ */.exec(t)[0]; let cur = '';
  for (let word of t.trim().split(/\s+/)) {
    while (word.length > w - pad.length) { if (cur) { out.push(pad + cur); cur = ''; } out.push(pad + word.slice(0, w - pad.length)); word = word.slice(w - pad.length); }
    if (cur && pad.length + cur.length + 1 + word.length > w) { out.push(pad + cur); cur = word; } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur || !out.length) out.push(pad + cur); return out;
}
export function escpos(doc, { cols = 48, accents = false }, drawer) {
  const b = [Buffer.from([27, 64]), ...(accents ? [Buffer.from([27, 116, 2])] : [])], put = (...x) => b.push(Buffer.from(x)), line = t => b.push(bytes(t, accents), Buffer.from([10]));
  if (drawer) put(27, 112, 0, 25, 250);
  if (!doc.length) return Buffer.concat(b); // só abrir a gaveta
  for (const x of doc) {
    if (x.k === 'logo') continue;
    if (x.k === 'hr') { line('-'.repeat(cols)); continue; }
    if (x.k === 'qr') {
      const d = Buffer.from(x.t), n = d.length + 3; put(27, 97, 1); put(29, 40, 107, 4, 0, 49, 65, 50, 0); put(29, 40, 107, 3, 0, 49, 67, cols === 32 ? 4 : 5); put(29, 40, 107, 3, 0, 49, 69, 48);
      put(29, 40, 107, n & 255, n >> 8, 49, 80, 48); b.push(d); put(29, 40, 107, 3, 0, 49, 81, 48); put(10, 27, 97, 0); continue;
    }
    // "big" dobra a altura; em linha simples e centralizada dobra também a largura
    const wide = x.big && x.k !== 'lr', w = wide ? cols / 2 : cols;
    put(27, 69, x.b ? 1 : 0); put(29, 33, x.big ? (wide ? 17 : 1) : 0); put(27, 97, x.k === 'c' ? 1 : 0);
    if (x.k === 'lr') { const l = wrap(x.a, w - x.z.length - 1); l.forEach((t, i) => line(i === l.length - 1 ? t.padEnd(w - x.z.length) + x.z : t)); } else wrap(x.t, w).forEach(line);
    put(27, 69, 0); put(29, 33, 0); put(27, 97, 0);
  }
  put(10, 10, 10, 10, 29, 86, 66, 0); return Buffer.concat(b);
}

function overNet(addr, data) {
  const [host, port] = addr.split(':');
  return new Promise((ok, no) => {
    const s = net.connect({ host, port: Number(port) || 9100 }); s.setTimeout(6000);
    s.on('connect', () => s.end(data)); s.on('close', e => !e && ok()); s.on('timeout', () => { s.destroy(); no(new Error('a impressora não respondeu')); }); s.on('error', () => no(new Error('não encontrei a impressora na rede')));
  });
}
// Envia bytes crus ao spooler do Windows. Nome e arquivo vão por variável de ambiente, nunca dentro do comando.
const RAW = `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public class Raw{[StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]public class D{public string n;public string o;public string t;}
[DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool OpenPrinterW(string n,out IntPtr h,IntPtr d);
[DllImport("winspool.drv",SetLastError=true)]static extern bool ClosePrinter(IntPtr h);
[DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)]static extern int StartDocPrinterW(IntPtr h,int l,[In]D d);
[DllImport("winspool.drv",SetLastError=true)]static extern bool EndDocPrinter(IntPtr h);
[DllImport("winspool.drv",SetLastError=true)]static extern bool StartPagePrinter(IntPtr h);
[DllImport("winspool.drv",SetLastError=true)]static extern bool EndPagePrinter(IntPtr h);
[DllImport("winspool.drv",SetLastError=true)]static extern bool WritePrinter(IntPtr h,byte[] b,int c,out int w);
static void Ck(bool ok){if(!ok)throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());}
public static void Send(string p,byte[] b){IntPtr h;Ck(OpenPrinterW(p,out h,IntPtr.Zero));try{D d=new D();d.n="Comandas do Sol";d.t="RAW";Ck(StartDocPrinterW(h,1,d)!=0);Ck(StartPagePrinter(h));int w;Ck(WritePrinter(h,b,b.Length,out w));Ck(w==b.Length);EndPagePrinter(h);EndDocPrinter(h);}finally{ClosePrinter(h);}}}
'@
[Raw]::Send($env:COMANDA_IMPRESSORA,[IO.File]::ReadAllBytes($env:COMANDA_ARQUIVO))`;
const run = (cmd, args, env) => new Promise((ok, no) => execFile(cmd, args, { env: { ...process.env, ...env }, timeout: 30e3, windowsHide: true }, (e, out) => (e ? no(e) : ok(out))));
const ps = (script, env) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(`$ProgressPreference='SilentlyContinue';${script}`, 'utf16le').toString('base64')], env);
async function overSystem(name, data) {
  const f = path.join(os.tmpdir(), `comanda-${process.pid}-${Date.now()}.bin`); fs.writeFileSync(f, data);
  try { process.platform === 'win32' ? await ps(RAW, { COMANDA_IMPRESSORA: name, COMANDA_ARQUIVO: f }) : await run('lp', ['-d', name, '-o', 'raw', f]); }
  catch (e) { console.error(e.message.slice(-600)); throw new Error('o computador não conseguiu imprimir nela'); } finally { fs.unlink(f, () => {}); }
}
export async function listPrinters() {
  try {
    if (process.platform !== 'win32') return (await run('lpstat', ['-e'])).split('\n').map(x => x.trim()).filter(Boolean);
    return JSON.parse((await ps('[Console]::OutputEncoding=[Text.Encoding]::UTF8;ConvertTo-Json -Compress @(Get-CimInstance Win32_Printer | ForEach-Object { $_.Name })')) || '[]').filter(Boolean);
  } catch { return []; }
}
const chain = new Map(); // uma impressão por vez em cada impressora
export function send(p, doc, drawer) {
  const key = p.kind + p.addr, job = async () => {
    const data = escpos(doc, p, drawer);
    for (let n = 1; ; n++) try { return await (p.kind === 'rede' ? overNet(p.addr, data) : overSystem(p.addr, data)); } catch (e) { if (n === 3) throw e; await new Promise(r => setTimeout(r, 1500)); }
  };
  const r = (chain.get(key) || Promise.resolve()).then(job); chain.set(key, r.catch(() => {})); return r;
}
