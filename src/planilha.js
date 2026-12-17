// Leitura de planilhas (.xls, .xlsx, .csv, .ods) para importar participantes e prêmios.
let XLSX = null; // carregado só quando o admin importa uma planilha
import { clean, norm } from './store.js';

async function readBook(file) {
  XLSX = XLSX || (await import('xlsx'));
  const buf = await file.arrayBuffer();
  return XLSX.read(new Uint8Array(buf), { type: 'array' });
}
const rowsOf = (ws) => XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
function findHead(rows, test) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = rows[i].map(norm);
    if (h.some(test)) return { i, h };
  }
  return null;
}

const NOME = /^(nome( completo)?|participante|colaborador|funcionario)$/;

export async function lerParticipantes(file) {
  const wb = await readBook(file);
  const lista = [];
  const porAba = [];
  for (const sn of wb.SheetNames) {
    const rows = rowsOf(wb.Sheets[sn]);
    const hd = findHead(rows, (c) => NOME.test(c));
    if (!hd) continue;
    const col = (re) => hd.h.findIndex((c) => re.test(c));
    const cN = col(NOME), cC = col(/chapa|matricula/), cF = col(/funcao|cargo/), cS = col(/setor|departamento/), cB = col(/^base$|unidade|filial/);
    const base = clean(sn.replace(/^efetivo[-\s]*/i, ''));
    let n = 0;
    for (const r of rows.slice(hd.i + 1)) {
      const nome = clean(r[cN]).toUpperCase();
      if (!nome) continue;
      lista.push({
        nome,
        chapa: cC >= 0 ? clean(r[cC]) : '',
        funcao: cF >= 0 ? clean(r[cF]) : '',
        setor: cS >= 0 ? clean(r[cS]) : '',
        base: cB >= 0 && clean(r[cB]) ? clean(r[cB]) : base,
      });
      n++;
    }
    porAba.push(`${base}: ${n}`);
  }
  const seen = new Set();
  const unicos = lista.filter((p) => {
    const k = (p.chapa ? 'c' + p.chapa + '|' : 'n') + norm(p.nome);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { lista: unicos, resumo: porAba.join(' · '), repetidos: lista.length - unicos.length };
}

const PREMIO = /^(premio|premios|nome|item|descricao)$/;

export async function lerPremios(file) {
  const wb = await readBook(file);
  const lista = [];
  for (const sn of wb.SheetNames) {
    const rows = rowsOf(wb.Sheets[sn]);
    const hd = findHead(rows, (c) => PREMIO.test(c));
    if (!hd) {
      rows.forEach((r) => { const nome = clean(r[0]); if (nome) lista.push({ nome, qtd: parseInt(r[1]) || 1 }); });
      continue;
    }
    const cN = hd.h.findIndex((c) => PREMIO.test(c)), cQ = hd.h.findIndex((c) => /qtd|quant/.test(c)), cB = hd.h.findIndex((c) => c === 'base');
    for (const r of rows.slice(hd.i + 1)) {
      const nome = clean(r[cN]);
      if (nome) lista.push({ nome, qtd: cQ >= 0 ? parseInt(r[cQ]) || 1 : 1, base: cB >= 0 ? clean(r[cB]) : '' });
    }
  }
  return lista;
}

export function lerListaColada(texto) {
  return texto
    .split(/\r?\n/)
    .map((l) => l.split(/[;\t]/))
    .map(([n, q]) => ({ nome: clean(String(n || '').replace(/^\s*\d+\s*[-–.)]\s*/, '')), qtd: parseInt(q) || 1 }))
    .filter((p) => p.nome);
}
