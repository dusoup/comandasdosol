// NFC-e pela API da Focus NFe (https://doc.focusnfe.com.br). Atende Simples Nacional e MEI (CSOSN).
import { cleanDoc, itemTotal, unitOf } from '../public/core.js';
const PAY = { dinheiro: '01', credito: '03', debito: '04', vale: '11', pix: '20' };
const HOST = { homologacao: 'https://homologacao.focusnfe.com.br', producao: 'https://api.focusnfe.com.br' };
const r2 = c => Math.round(c) / 100;

// Reparte um valor em centavos na proporção dos pesos, sem sobrar nem faltar centavo.
export function share(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0); let acc = 0, given = 0;
  return weights.map(w => { acc += w; const upTo = sum ? Math.round(total * acc / sum) : 0, v = upTo - given; given = upTo; return v; });
}
const iso = d => { const p = n => String(n).padStart(2, '0'), o = -d.getTimezoneOffset(), a = Math.abs(o); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${o < 0 ? '-' : '+'}${p(a / 60 | 0)}:${p(a % 60)}`; };

export function notePayments(rec, f) { // sem a taxa de serviço, os pagamentos precisam bater com o total da nota
  const t = rec.totals, total = f.service === 'fora' ? t.sub - t.disc : t.total, pays = rec.comanda.payments, v = share(total, pays.map(p => p.value));
  return pays.map((p, i) => ({ method: p.method, value: v[i] })).filter(p => p.value > 0);
}
export function buildNfce(rec, state, f, now = new Date()) {
  const items = rec.items.filter(i => i.status !== 'cancelado' && itemTotal(i) > 0), gross = items.map(itemTotal), t = rec.totals, missing = new Set();
  const disc = share(t.disc, gross), other = share(f.service === 'despesa' ? t.service : 0, gross);
  const out = {
    cnpj_emitente: f.cnpj, data_emissao: iso(now), natureza_operacao: 'VENDA AO CONSUMIDOR', presenca_comprador: '1', modalidade_frete: '9', local_destino: '1', indicador_inscricao_estadual_destinatario: '9',
    ...(rec.doc && { [cleanDoc(rec.doc).length === 11 ? 'cpf_destinatario' : 'cnpj_destinatario']: rec.doc }),
    items: items.map((i, n) => {
      const p = state.products[i.productId], from = [p?.fiscal, state.categories[p?.categoryId]?.fiscal, f], g = k => from.find(x => x?.[k])?.[k] || '', ncm = g('ncm');
      if (!ncm || !g('cfop') || !g('csosn')) missing.add(i.name);
      const net = gross[n] - disc[n] + other[n], cut = 1 - f.ibsRed / 100, val = a => Math.round(net * a * cut / 100);
      const line = {
        numero_item: String(n + 1), codigo_produto: p?.code || i.productId.slice(0, 60), descricao: f.env === 'homologacao' && n === 0 ? 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL' : [i.name, ...i.extras.map(e => e.name)].join(' + ').slice(0, 120),
        codigo_ncm: ncm, cfop: g('cfop'), ...(g('cest') && { cest: g('cest') }), icms_origem: f.origem, icms_situacao_tributaria: g('csosn'), unidade_comercial: 'UN', unidade_tributavel: 'UN',
        quantidade_comercial: i.qty, quantidade_tributavel: i.qty, valor_unitario_comercial: r2(unitOf(i)), valor_unitario_tributavel: r2(unitOf(i)), valor_bruto: r2(gross[n]),
        ...(disc[n] && { valor_desconto: r2(disc[n]) }), ...(other[n] && { valor_outras_despesas: r2(other[n]) }), ...(f.trib && { valor_total_tributos: r2(net * f.trib / 100) }),
      };
      if (f.ibsCst) Object.assign(line, {
        ibs_cbs_situacao_tributaria: f.ibsCst, ibs_cbs_classificacao_tributaria: f.ibsClass, ibs_cbs_base_calculo: r2(net), ibs_uf_aliquota: f.ibsUf, ibs_uf_valor: r2(val(f.ibsUf)), ibs_mun_aliquota: f.ibsMun, ibs_mun_valor: r2(val(f.ibsMun)),
        ibs_valor_total: r2(val(f.ibsUf) + val(f.ibsMun)), cbs_aliquota: f.cbs, cbs_valor: r2(val(f.cbs)),
        ...(f.ibsRed && Object.fromEntries([['ibs_uf', f.ibsUf], ['ibs_mun', f.ibsMun], ['cbs', f.cbs]].flatMap(([k, a]) => [[`${k}_percentual_reducao_aliquota`, f.ibsRed], [`${k}_aliquota_efetiva`, Math.round(a * cut * 1e4) / 1e4]]))),
      });
      return line;
    }),
    formas_pagamento: notePayments(rec, f).map(p => ({ forma_pagamento: PAY[p.method], valor_pagamento: r2(p.value), ...(['credito', 'debito'].includes(p.method) && { tipo_integracao: '2' }) })),
  };
  if (missing.size) throw new Error(`Falta NCM, CFOP ou CSOSN em: ${[...missing].join(', ')}. Preencha no Cardápio ou em NFC-e.`);
  return out;
}

async function call(env, token, method, ref, body) {
  const base = process.env.COMANDA_FOCUS_URL || HOST[env], q = method === 'POST' ? `?ref=${encodeURIComponent(ref)}&completa=1` : `/${encodeURIComponent(ref)}${method === 'GET' ? '?completa=1' : ''}`;
  const r = await fetch(`${base}/v2/nfce${q}`, { method, signal: AbortSignal.timeout(45e3), headers: { Authorization: `Basic ${Buffer.from(token + ':').toString('base64')}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { http: r.status, j: await r.json().catch(() => ({})) };
}
const text = j => [j.mensagem_sefaz || j.mensagem, ...(j.erros || []).map(e => e.mensagem)].filter(Boolean).join(' ').slice(0, 400);
const good = (j, base) => ({
  status: 'autorizada', msg: '', chave: String(j.chave_nfe || '').replace(/\D/g, ''), numero: j.numero, serie: j.serie, qr: j.qrcode_url, url: j.url_consulta_nf,
  prot: j.protocolo_nota_fiscal?.numero_protocolo || j.protocolo_nota_fiscal?.protocolo || j.numero_protocolo || j.protocolo || '', cont: !!j.contingencia_offline && !j.contingencia_offline_efetivada, danfe: j.caminho_danfe ? (HOST[base] || '') + j.caminho_danfe : '',
});
// Leva uma nota da fila até uma resposta. "save" grava cada passo antes de seguir, então uma queda no meio não duplica.
export async function transmit(n, { token, build, save }) {
  const read = ({ http, j }) => {
    if (j.status === 'autorizado') return good(j, n.env);
    if (j.status === 'cancelado') return { status: 'cancelada', msg: '' };
    if (j.status === 'processando_autorizacao') return { status: 'fila', msg: 'A Sefaz ainda está processando.' };
    if (j.status === 'erro_autorizacao') return { status: 'rejeitada', msg: text(j) || 'A Sefaz rejeitou a nota.' };
    if (http === 401 || http === 403) return { status: 'rejeitada', msg: `Token ou permissão recusados pela Focus NFe. ${text(j)}`.trim() };
    if (['already_processed', 'pending_operation', 'em_processamento'].includes(j.codigo)) return { status: 'fila', tried: true, msg: 'Conferindo a nota na Focus NFe.' };
    if (http >= 400 && http < 500 && http !== 408 && http !== 429) return { status: 'rejeitada', msg: text(j) || `A Focus NFe recusou o pedido (${http}).` };
    return { status: 'fila', msg: 'A Focus NFe está fora do ar. Tento de novo sozinho.' };
  };
  try {
    if (n.tried) { const g = await call(n.env, token, 'GET', n.ref); if (g.http !== 404 && g.j.status !== 'erro_autorizacao') return read(g); }
    let body; try { body = build(); } catch (e) { return { status: 'rejeitada', msg: e.message }; }
    save({ status: 'enviando', tried: true, issued: Date.now(), msg: '' });
    return read(await call(n.env, token, 'POST', n.ref, body));
  } catch (e) { console.error('NFC-e:', e.message); return { status: 'fila', msg: 'Sem internet. A nota vai sozinha quando voltar.' }; }
}
export async function recheck(n, token) { const { j } = await call(n.env, token, 'GET', n.ref); return j.status === 'autorizado' ? good(j, n.env) : null; }
export async function cancel(n, token, reason) {
  const { http, j } = await call(n.env, token, 'DELETE', n.ref, { justificativa: reason });
  if (http < 300 && j.status === 'cancelado') return; throw new Error(text(j) || 'A Sefaz não aceitou o cancelamento.');
}
