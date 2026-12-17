// Servidor do Sorteio DPL: guarda os dados, faz o sorteio e transmite ao vivo.
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3001;
const ADMIN_USER = process.env.ADMIN_USER || 'gualter.junior@dpl.srv.br';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Dpl@2027';
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'db.json');
const SEED_FILE = path.join(__dirname, 'seed.json');

if (!process.env.ADMIN_PASSWORD) {
  console.warn('[aviso] Usando o login padrão. Defina ADMIN_USER e ADMIN_PASSWORD para trocar.');
}

/* ---------------- dados ---------------- */
const readSeed = () => JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
let db;
try {
  db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
} catch {
  db = readSeed();
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, DATA_FILE);
  }, 150);
}
save();

const uid = (p) => p + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const keyOf = (p) => (p.chapa ? 'c' + clean(p.chapa) + '|' : 'n') + norm(p.nome);

const valid = () => db.resultados.filter((r) => !r.anulado);
const left = (pz) => Math.max(0, (+pz.qtd || 1) - valid().filter((r) => r.premioId === pz.id).length);
function eligible(pz) {
  const won = new Set(valid().map((r) => r.participanteId));
  return db.participantes.filter(
    (p) => p.ativo !== false && !(db.config.naoRepetir && won.has(p.id)) && (!pz?.base || p.base === pz.base),
  );
}
function cleanPerson(p) {
  return {
    nome: clean(p.nome).toUpperCase(),
    chapa: clean(p.chapa),
    funcao: clean(p.funcao),
    setor: clean(p.setor),
    base: clean(p.base),
    ativo: p.ativo !== false,
  };
}

/* ---------------- autenticação ---------------- */
const tokens = new Map(); // token -> expira em (ms)
const TOKEN_TTL = 1000 * 60 * 60 * 12;
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const isValidToken = (t) => {
  const exp = t && tokens.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { tokens.delete(t); return false; }
  return true;
};
const attempts = new Map(); // ip -> {n, until}

/* ---------------- http ---------------- */
const app = express();
app.use(express.json({ limit: '5mb' }));

app.post('/api/login', (req, res) => {
  const ip = req.ip;
  const a = attempts.get(ip) || { n: 0, until: 0 };
  if (a.until > Date.now()) return res.status(429).json({ error: 'Muitas tentativas. Aguarde um minuto.' });
  const { usuario, senha } = req.body || {};
  if (safeEq(String(usuario ?? '').trim().toLowerCase(), ADMIN_USER.trim().toLowerCase()) && safeEq(senha, ADMIN_PASSWORD)) {
    attempts.delete(ip);
    const token = crypto.randomBytes(24).toString('hex');
    tokens.set(token, Date.now() + TOKEN_TTL);
    return res.json({ token });
  }
  a.n += 1;
  if (a.n >= 5) { a.n = 0; a.until = Date.now() + 60_000; }
  attempts.set(ip, a);
  res.status(401).json({ error: 'E-mail ou senha incorretos.' });
});

app.get('/api/resultados.csv', (req, res) => {
  if (!isValidToken(req.query.token)) return res.status(401).send('Não autorizado');
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [['Data/Hora', 'Prêmio', 'Ganhador', 'Chapa', 'Base', 'Situação']].concat(
    [...db.resultados].sort((a, b) => a.em - b.em).map((r) => [
      new Date(r.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
      r.premio, r.nome, r.chapa, r.base, r.anulado ? 'Anulado' : 'Válido',
    ]),
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="resultados-sorteio-dpl.csv"');
  res.send('\uFEFF' + rows.map((r) => r.map(q).join(';')).join('\r\n'));
});

const dist = path.join(ROOT, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

/* ---------------- tempo real ---------------- */
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });

const publicState = () => ({
  config: db.config,
  participantes: db.participantes.map(({ id, nome, chapa, base, ativo }) => ({ id, nome, chapa, base, ativo })),
  premios: db.premios,
  resultados: db.resultados,
  live: db.live,
  agora: Date.now(),
});
const adminState = () => ({ ...publicState(), participantes: db.participantes });
function broadcast() {
  save();
  io.to('publico').emit('state', publicState());
  io.to('admins').emit('state', adminState());
}

io.on('connection', (socket) => {
  const admin = isValidToken(socket.handshake.auth?.token);
  socket.join(admin ? 'admins' : 'publico');
  socket.emit('hello', { admin });
  socket.emit('state', admin ? adminState() : publicState());

  const on = (ev, fn) =>
    socket.on(ev, async (payload, ack = () => {}) => {
      if (!isValidToken(socket.handshake.auth?.token)) return ack({ error: 'Sessão expirada ou sem login. Entre de novo no painel.' });
      try {
        const r = (await fn(payload || {})) || {};
        broadcast();
        ack({ ok: true, ...r });
      } catch (e) {
        ack({ error: e.message || 'Erro' });
      }
    });

  /* sorteio */
  on('sortear', ({ premioId }) => {
    if (db.live.status === 'girando') throw new Error('Já há um sorteio em andamento.');
    const pz = db.premios.find((p) => p.id === premioId);
    if (!pz) throw new Error('Prêmio não encontrado.');
    if (!left(pz)) throw new Error('Todas as unidades deste prêmio já foram sorteadas.');
    const el = eligible(pz);
    if (!el.length) throw new Error('Ninguém disponível para este prêmio.');
    const w = el[crypto.randomInt(el.length)];
    const now = Date.now();
    const duracao = Math.min(20, Math.max(2, +db.config.duracao || 6)) * 1000;
    const r = { id: uid('r'), participanteId: w.id, nome: w.nome, chapa: w.chapa, base: w.base, premioId: pz.id, premio: pz.nome, em: now, anulado: false };
    db.resultados.push(r);
    db.live = { status: 'girando', resultadoId: r.id, premio: pz.nome, nome: w.nome, chapa: w.chapa, base: w.base, duracao, seq: now };
    setTimeout(() => {
      if (db.live.seq === now) { db.live = { ...db.live, status: 'revelado' }; broadcast(); }
    }, duracao + 300);
  });
  on('anular', ({ id, ausente = true }) => {
    const r = db.resultados.find((x) => x.id === id);
    if (!r) throw new Error('Resultado não encontrado.');
    r.anulado = true;
    if (ausente) { const p = db.participantes.find((x) => x.id === r.participanteId); if (p) p.ativo = false; }
  });
  on('limparTelao', () => { db.live = { status: 'parado', seq: Date.now() }; });
  on('zerarResultados', () => { db.resultados = []; db.live = { status: 'parado', seq: Date.now() }; });

  /* participantes */
  on('participante:add', (p) => {
    const n = cleanPerson(p);
    if (!n.nome) throw new Error('Informe o nome.');
    db.participantes.push({ id: uid('p'), ...n });
  });
  on('participante:toggle', ({ id }) => {
    const p = db.participantes.find((x) => x.id === id);
    if (p) p.ativo = p.ativo === false;
  });
  on('participante:remove', ({ id }) => { db.participantes = db.participantes.filter((x) => x.id !== id); });
  on('participante:clear', () => { db.participantes = []; });
  on('participante:import', ({ lista = [], modo = 'add' }) => {
    const novos = lista.map(cleanPerson).filter((p) => p.nome);
    const base = modo === 'replace' ? [] : db.participantes;
    const seen = new Set(base.map(keyOf));
    let n = 0;
    for (const p of novos) {
      const k = keyOf(p);
      if (seen.has(k)) continue;
      seen.add(k);
      base.push({ id: uid('p'), ...p });
      n++;
    }
    db.participantes = base;
    return { importados: n };
  });

  /* prêmios */
  const nextOrder = () => db.premios.reduce((m, p) => Math.max(m, p.ordem ?? 0), 0) + 1;
  on('premio:import', ({ lista = [] }) => {
    let n = 0;
    for (const p of lista) {
      const nome = clean(p.nome);
      if (!nome) continue;
      db.premios.push({ id: uid('g'), nome, qtd: Math.max(1, parseInt(p.qtd) || 1), base: clean(p.base), ordem: nextOrder() });
      n++;
    }
    return { importados: n };
  });
  on('premio:update', ({ id, qtd, nome, base }) => {
    const p = db.premios.find((x) => x.id === id);
    if (!p) throw new Error('Prêmio não encontrado.');
    if (nome !== undefined && !clean(nome)) throw new Error('Informe o nome do prêmio.');
    if (qtd !== undefined) {
      const q = Math.max(1, parseInt(qtd) || 1);
      const usados = valid().filter((r) => r.premioId === id).length;
      if (q < usados) throw new Error(`Já foram sorteadas ${usados} unidade(s) deste prêmio. A quantidade não pode ser menor.`);
      p.qtd = q;
    }
    if (nome !== undefined && clean(nome) !== p.nome) {
      p.nome = clean(nome);
      // corrige o nome também nos resultados e no telão
      db.resultados.forEach((r) => { if (r.premioId === id) r.premio = p.nome; });
      const lr = db.resultados.find((r) => r.id === db.live.resultadoId);
      if (lr?.premioId === id) db.live = { ...db.live, premio: p.nome };
    }
    if (base !== undefined) p.base = clean(base);
  });
  on('premio:move', ({ id, dir }) => {
    const l = [...db.premios].sort((a, b) => a.ordem - b.ordem);
    const i = l.findIndex((p) => p.id === id), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    l.forEach((p, k) => (p.ordem = k + 1));
  });
  on('premio:remove', ({ id }) => { db.premios = db.premios.filter((x) => x.id !== id); });

  /* configurações */
  on('config:save', (c) => {
    db.config = {
      titulo: clean(c.titulo) || 'Sorteio DPL Construções',
      naoRepetir: c.naoRepetir !== false,
      mostrarChapa: c.mostrarChapa !== false,
      duracao: Math.min(20, Math.max(2, +c.duracao || 6)),
    };
  });
  on('restaurarPadrao', () => { db = readSeed(); db.live = { status: 'parado', seq: Date.now() }; });
});

server.listen(PORT, () => {
  console.log(`Sorteio DPL rodando em http://localhost:${PORT}`);
  console.log(`  Telão (público):  http://localhost:${PORT}/`);
  console.log(`  Painel (admin):   http://localhost:${PORT}/#/admin`);
});
