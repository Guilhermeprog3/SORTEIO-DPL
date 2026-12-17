// Conexão em tempo real com o servidor e funções de apoio.
import { useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';

const TOKEN_KEY = 'sorteio-dpl-token';
export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
};
export const setToken = (t) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {}
};

export function useSorteio() {
  const [state, setState] = useState(null);
  const [admin, setAdmin] = useState(false);
  const [online, setOnline] = useState(false);
  const [socket, setSocket] = useState(null);
  const [token, setTok] = useState(getToken());

  useEffect(() => {
    const s = io({ auth: { token }, transports: ['websocket', 'polling'] });
    s.on('connect', () => setOnline(true));
    s.on('disconnect', () => setOnline(false));
    s.on('hello', ({ admin }) => {
      setAdmin(admin);
      if (!admin && token) setToken('');
    });
    s.on('state', setState);
    setSocket(s);
    return () => s.close();
  }, [token]);

  const login = useCallback(async (usuario, senha) => {
    const r = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario, senha }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Falha no login');
    setToken(j.token);
    setTok(j.token);
  }, []);
  const logout = useCallback(() => { setToken(''); setTok(''); }, []);

  const act = useCallback(
    (ev, payload) =>
      new Promise((res, rej) => {
        if (!socket) return rej(new Error('Sem conexão'));
        socket.timeout(15000).emit(ev, payload, (err, r) => {
          if (err) return rej(new Error('O servidor não respondeu.'));
          if (r?.error) {
            if (/Sessão expirada/.test(r.error)) { setToken(''); setTok(''); }
            return rej(new Error(r.error));
          }
          res(r);
        });
      }),
    [socket],
  );

  return { state, admin, online, login, logout, act, token };
}

/* ---- regras compartilhadas ---- */
export const valid = (R) => R.filter((r) => !r.anulado);
export const left = (pz, R) => Math.max(0, (+pz.qtd || 1) - valid(R).filter((r) => r.premioId === pz.id).length);
export const sortedPrizes = (PR) => [...PR].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
export function eligible(st, pz) {
  const won = new Set(valid(st.resultados).map((r) => r.participanteId));
  return st.participantes.filter(
    (p) => p.ativo !== false && !(st.config.naoRepetir && won.has(p.id)) && (!pz?.base || p.base === pz.base),
  );
}
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const rnd = (n) => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
};
