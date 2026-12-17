import React, { createContext, useCallback, useContext, useRef, useState } from 'react';

const Ctx = createContext(null);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const [dlg, setDlg] = useState(null);
  const t = useRef();
  const show = useCallback((msg) => {
    setToast(msg);
    clearTimeout(t.current);
    t.current = setTimeout(() => setToast(null), 3500);
  }, []);
  const confirm = useCallback(
    (titulo, texto, botao = 'Confirmar') => new Promise((res) => setDlg({ titulo, texto, botao, res })),
    [],
  );
  const close = (v) => { dlg?.res(v); setDlg(null); };
  return (
    <Ctx.Provider value={{ toast: show, confirm }}>
      {children}
      {toast && <div className="toast" role="status">{toast}</div>}
      {dlg && (
        <div className="backdrop" onClick={() => close(false)}>
          <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>{dlg.titulo}</h3>
            <p>{dlg.texto}</p>
            <div className="row end">
              <button className="ghost" onClick={() => close(false)}>Cancelar</button>
              <button className="dark" autoFocus onClick={() => close(true)}>{dlg.botao}</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}
export const useUI = () => useContext(Ctx);

/** Executa uma ação no servidor mostrando erro ou sucesso. */
export function useRun(act) {
  const { toast } = useUI();
  return useCallback(
    async (ev, payload, ok) => {
      try {
        const r = await act(ev, payload);
        if (ok) toast(typeof ok === 'function' ? ok(r) : ok);
        return r;
      } catch (e) {
        toast(e.message);
        return null;
      }
    },
    [act, toast],
  );
}
