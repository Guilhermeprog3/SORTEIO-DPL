import React, { useEffect, useState } from 'react';
import { useSorteio } from './store.js';
import Logo from './components/Logo.jsx';
import Live from './components/Live.jsx';
import Login from './components/Login.jsx';
import Admin from './components/Admin.jsx';
import { ToastProvider } from './components/ui.jsx';

const useHash = () => {
  const [h, setH] = useState(location.hash);
  useEffect(() => {
    const f = () => setH(location.hash);
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h;
};

export default function App() {
  const s = useSorteio();
  const hash = useHash();
  const isAdminRoute = hash.startsWith('#/admin');
  const titulo = s.state?.config?.titulo || 'Sorteio DPL Construções';

  useEffect(() => { document.title = titulo; }, [titulo]);

  return (
    <ToastProvider>
      <header className="top">
        <div className="wrap top-in">
          <a href="#/" className="brand" aria-label="Ir para o telão"><Logo /></a>
          <div className="ev">{titulo}</div>
          <nav className="seg">
            <a href="#/" aria-current={!isAdminRoute ? 'page' : undefined}>Ao vivo</a>
            <a href="#/admin" aria-current={isAdminRoute ? 'page' : undefined}>Painel</a>
          </nav>
          <span className={'status ' + (s.online ? 'on' : 'off')} role="status">
            <i className="dot" />{s.online ? 'Conectado' : 'Reconectando…'}
          </span>
          {s.admin && isAdminRoute && <button className="ghost sm" onClick={s.logout}>Sair</button>}
        </div>
      </header>
      <main>
        {!isAdminRoute && <Live state={s.state} online={s.online} />}
        {isAdminRoute && !s.admin && <Login onLogin={s.login} />}
        {isAdminRoute && s.admin && s.state && <Admin s={s} />}
      </main>
    </ToastProvider>
  );
}
