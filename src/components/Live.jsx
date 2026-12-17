import React from 'react';
import Stage from './Stage.jsx';
import { left, valid } from '../store.js';

export function Winners({ state, hideId }) {
  const list = [...state.resultados].filter((r) => r.id !== hideId).sort((a, b) => b.em - a.em);
  if (!list.length) return <p className="empty">Nenhum ganhador ainda. Os sorteados aparecem aqui.</p>;
  return (
    <ul className="winners">
      {list.map((r) => (
        <li key={r.id} className={r.anulado ? 'void' : ''}>
          <span className="av" aria-hidden="true">{initials(r.nome)}</span>
          <div>
            <b>{r.nome}</b>
            <small>{r.premio}{state.config.mostrarChapa && r.base ? ' · ' + r.base : ''}{r.anulado ? ' · anulado' : ''}</small>
          </div>
        </li>
      ))}
    </ul>
  );
}

const initials = (n) => {
  const p = String(n || '').split(' ').filter((w) => w.length > 2);
  return ((p[0]?.[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?';
};

export default function Live({ state, online }) {
  const girando = state?.live?.status === 'girando' ? state.live.resultadoId : null;
  return (
    <section className="wrap live">
      <div><Stage state={state} /></div>
      <aside>
        {state ? (
          <>
            <div className="stats">
              <div><b>{state.participantes.filter((p) => p.ativo !== false).length}</b><span>participantes</span></div>
              <div className="o"><b>{state.premios.reduce((s, p) => s + left(p, state.resultados), 0)}</b><span>prêmios restantes</span></div>
              <div className="g"><b>{valid(state.resultados).filter((r) => r.id !== girando).length}</b><span>sorteados</span></div>
            </div>
            <div className="panel">
              <h2>Ganhadores</h2>
              <Winners state={state} hideId={girando} />
            </div>
          </>
        ) : (
          <p className="muted">{online ? 'Carregando…' : 'Conectando ao sorteio…'}</p>
        )}
      </aside>
    </section>
  );
}
