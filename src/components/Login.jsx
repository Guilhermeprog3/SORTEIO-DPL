import React, { useState } from 'react';
import Logo from './Logo.jsx';

export default function Login({ onLogin }) {
  const [usuario, setU] = useState('');
  const [senha, setS] = useState('');
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErro('');
    try {
      await onLogin(usuario.trim(), senha);
    } catch (err) {
      setErro(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wrap login-page">
      <div className="login-shell">
        <aside className="login-hero">
          <span className="eyebrow">Painel administrativo</span>
          <h1>Sorteio ao vivo DPL Construções</h1>
          <p>Gerencie participantes e prêmios e conduza o sorteio. Todas as telas acompanham ao mesmo tempo.</p>
          <ul>
            <li>Sorteio seguro feito no servidor</li>
            <li>Telão em tempo real para todos</li>
            <li>Resultados prontos para o Excel</li>
          </ul>
        </aside>
        <form className="login-form" onSubmit={submit}>
          <Logo height={46} />
          <h2>Entrar</h2>
          <p className="muted">Use seu e-mail corporativo. Para só assistir, abra a aba <a href="#/">Ao vivo</a>.</p>
          <label htmlFor="u">E-mail</label>
          <input
            id="u" type="email" inputMode="email" autoComplete="username" placeholder="nome@dpl.srv.br"
            value={usuario} onChange={(e) => setU(e.target.value)} required autoFocus
          />
          <label htmlFor="pw">Senha</label>
          <div className="pw">
            <input
              id="pw" type={ver ? 'text' : 'password'} autoComplete="current-password"
              value={senha} onChange={(e) => setS(e.target.value)} required
            />
            <button type="button" className="pw-toggle" onClick={() => setVer(!ver)} aria-pressed={ver}>
              {ver ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <button type="submit" className="primary full lg" disabled={busy}>{busy ? 'Entrando…' : 'Entrar no painel'}</button>
        </form>
      </div>
    </div>
  );
}
