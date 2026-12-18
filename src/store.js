// Conexão em tempo real com o Supabase e funções de apoio.
import { useEffect, useState, useCallback, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = SUPABASE_URL && KEY ? createClient(SUPABASE_URL, KEY) : null;
if (!supabase) console.error('Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja o README).');

// 'participante:add' -> 'participante_add', 'limparTelao' -> 'limpar_telao'
const rpcName = (ev) => ev.replace(':', '_').replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());

const traduz = (e) => {
  const m = e?.message || 'Erro';
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Aguarde um minuto.';
  if (/failed to fetch|network/i.test(m)) return 'Sem conexão com o servidor.';
  return m;
};

export function useSorteio() {
  const [state, setState] = useState(null);
  const [admin, setAdmin] = useState(false);
  const [online, setOnline] = useState(false);
  const [session, setSession] = useState(null);
  const pedido = useRef(0);

  // Busca o estado completo. Respostas atrasadas de pedidos antigos são ignoradas.
  const carregar = useCallback(async () => {
    if (!supabase) return;
    const n = ++pedido.current;
    const { data, error } = await supabase.rpc('ler_estado');
    if (error) { console.error(error); return; }
    if (n === pedido.current) setState(data);
  }, []);

  // login
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_ev, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) { setAdmin(false); carregar(); return; }
    let vivo = true;
    supabase.rpc('sou_admin').then(({ data }) => {
      if (!vivo) return;
      setAdmin(!!data);
      carregar(); // o painel recebe também função e setor dos participantes
    });
    return () => { vivo = false; };
  }, [userId, carregar]);

  // tempo real: toda ação do painel muda a linha "estado", e as telas buscam de novo
  useEffect(() => {
    if (!supabase) return;
    const ch = supabase
      .channel('sorteio')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'estado' }, carregar)
      .subscribe((status) => {
        setOnline(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') carregar();
      });
    const vis = () => { if (document.visibilityState === 'visible') carregar(); };
    document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      supabase.removeChannel(ch);
    };
  }, [carregar]);

  // fim do suspense: revela o ganhador quando o tempo acaba
  const live = state?.live;
  useEffect(() => {
    if (live?.status !== 'girando') return;
    const falta = live.seq + (live.duracao || 6000) + 300 - (state.agora || Date.now());
    const t = setTimeout(() => {
      setState((s) => (s?.live?.seq === live.seq ? { ...s, live: { ...s.live, status: 'revelado' } } : s));
    }, Math.max(0, falta) + 100);
    return () => clearTimeout(t);
  }, [live?.seq, live?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(async (usuario, senha) => {
    if (!supabase) throw new Error('Sistema não configurado.');
    const { data, error } = await supabase.auth.signInWithPassword({ email: usuario, password: senha });
    if (error) throw new Error(traduz(error));
    const { data: ok } = await supabase.rpc('sou_admin');
    if (!ok) {
      await supabase.auth.signOut();
      throw new Error('Este usuário não tem acesso ao painel.');
    }
    setSession(data.session);
  }, []);

  const logout = useCallback(() => supabase?.auth.signOut(), []);

  const act = useCallback(
    async (ev, payload) => {
      if (!supabase) throw new Error('Sem conexão');
      const { data, error } = await supabase.rpc(rpcName(ev), { dados: payload || {} });
      if (error) {
        if (/Sessão expirada/.test(error.message)) supabase.auth.signOut();
        throw new Error(traduz(error));
      }
      carregar();
      return { ok: true, ...(data || {}) };
    },
    [carregar],
  );

  return { state, admin, online, login, logout, act };
}

/* ---- planilha de resultados ---- */
export function baixarResultados(R) {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [['Data/Hora', 'Prêmio', 'Ganhador', 'Chapa', 'Base', 'Situação']].concat(
    [...R].sort((a, b) => a.em - b.em).map((r) => [
      new Date(r.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
      r.premio, r.nome, r.chapa, r.base, r.anulado ? 'Anulado' : 'Válido',
    ]),
  );
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'resultados-sorteio-dpl.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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
