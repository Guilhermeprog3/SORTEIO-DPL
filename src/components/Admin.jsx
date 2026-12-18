import React, { useMemo, useState, useEffect } from 'react';
import Stage from './Stage.jsx';
import { useRun, useUI } from './ui.jsx';
import { baixarResultados, eligible, left, norm, sortedPrizes, valid } from '../store.js';
import { lerParticipantes, lerPremios, lerListaColada } from '../planilha.js';

const TABS = [
  ['sorteio', 'Sorteio'],
  ['participantes', 'Participantes'],
  ['premios', 'Prêmios'],
  ['resultados', 'Resultados'],
  ['config', 'Configurações'],
];

export default function Admin({ s }) {
  const [tab, setTab] = useState('sorteio');
  return (
    <section className="wrap admin">
      <div className="admin-head">
        <div>
          <span className="eyebrow">Painel administrativo</span>
          <h1>{TABS.find(([k]) => k === tab)[1]}</h1>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'sorteio' && <Sorteio s={s} />}
      {tab === 'participantes' && <Participantes s={s} />}
      {tab === 'premios' && <Premios s={s} />}
      {tab === 'resultados' && <Resultados s={s} />}
      {tab === 'config' && <Config s={s} />}
    </section>
  );
}

/* ---------------- Sorteio ---------------- */
function Sorteio({ s }) {
  const st = s.state;
  const run = useRun(s.act);
  const { confirm } = useUI();
  const prizes = sortedPrizes(st.premios);
  const [sel, setSel] = useState('');
  const girando = st.live?.status === 'girando';

  useEffect(() => {
    const cur = prizes.find((p) => p.id === sel);
    if (!cur || !left(cur, st.resultados)) {
      const nx = prizes.find((p) => left(p, st.resultados) > 0) || prizes[0];
      if (nx && nx.id !== sel) setSel(nx.id);
    }
  }, [st.premios, st.resultados]); // eslint-disable-line react-hooks/exhaustive-deps

  const pz = prizes.find((p) => p.id === sel);
  const el = pz ? eligible(st, pz).length : 0;
  const rest = pz ? left(pz, st.resultados) : 0;
  const last = valid(st.resultados).sort((a, b) => b.em - a.em)[0];
  const link = `${location.origin}/`;

  const anular = async () => {
    if (!last) return;
    const ok = await confirm(
      'Anular o último sorteio?',
      `${last.nome} — ${last.premio}. O prêmio volta a ficar disponível e a pessoa sai do sorteio (ausente). Dá para incluí-la de novo na aba Participantes.`,
      'Anular',
    );
    if (ok) run('anular', { id: last.id, ausente: true }, 'Sorteio anulado. Pode sortear de novo.');
  };

  return (
    <div className="grid2">
      <div>
        <div className="card">
          <h2>Sortear agora</h2>
          <p className="muted">O resultado aparece ao mesmo tempo em todas as telas com o link aberto.</p>
          <label htmlFor="pz">Prêmio</label>
          <select id="pz" value={sel} onChange={(e) => setSel(e.target.value)}>
            {!prizes.length && <option value="">Cadastre um prêmio primeiro</option>}
            {prizes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome} — {left(p, st.resultados)} de {+p.qtd || 1} restante(s){p.base ? ' · só ' + p.base : ''}
              </option>
            ))}
          </select>
          <p className="muted small">
            {pz ? (rest ? `${el} pessoa(s) concorrendo a este prêmio.` : 'Todas as unidades deste prêmio já foram sorteadas.') : ''}
          </p>
          <button className="big" disabled={!pz || !rest || !el || girando} onClick={() => run('sortear', { premioId: sel })}>
            {girando ? 'SORTEANDO…' : 'SORTEAR'}
          </button>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="ghost" disabled={!last || girando} onClick={anular}>Anular último (ausente)</button>
            <button className="ghost" disabled={girando} onClick={() => run('limparTelao')}>Limpar telão</button>
          </div>
        </div>
        <div className="card">
          <h2>Link para acompanhar</h2>
          <p className="muted">Quem abrir este link vê só o telão, sem precisar de login.</p>
          <div className="row">
            <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link do telão" />
            <CopyBtn text={link} />
          </div>
        </div>
      </div>
      <Stage state={st} />
    </div>
  );
}

function CopyBtn({ text, label = 'Copiar' }) {
  const { toast } = useUI();
  return (
    <button
      className="primary"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); toast('Copiado.'); } catch { toast('Selecione o texto e copie.'); }
      }}
    >
      {label}
    </button>
  );
}

/* ---------------- Participantes ---------------- */
function Participantes({ s }) {
  const st = s.state;
  const run = useRun(s.act);
  const { confirm } = useUI();
  const [q, setQ] = useState('');
  const [bf, setBf] = useState('');
  const [shown, setShown] = useState(200);
  const [prev, setPrev] = useState(null);
  const [modo, setModo] = useState('add');
  const [msg, setMsg] = useState('');
  const [novo, setNovo] = useState({ nome: '', chapa: '', base: '' });

  const bases = useMemo(() => [...new Set(st.participantes.map((p) => p.base).filter(Boolean))].sort(), [st.participantes]);
  const won = useMemo(() => new Set(valid(st.resultados).map((r) => r.participanteId)), [st.resultados]);
  const rows = useMemo(() => {
    const nq = norm(q);
    return st.participantes
      .filter((p) => (!bf || p.base === bf) && (!nq || norm([p.nome, p.chapa, p.funcao, p.base, p.setor].join(' ')).includes(nq)))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [st.participantes, q, bf]);

  const onFile = async (e) => {
    const f = e.target.files[0];
    setPrev(null);
    if (!f) return;
    setMsg('Lendo…');
    try {
      const r = await lerParticipantes(f);
      setPrev(r);
      setMsg(r.lista.length
        ? `${r.lista.length} participantes encontrados (${r.resumo}).${r.repetidos ? ` ${r.repetidos} repetido(s) removido(s).` : ''}`
        : 'Não achei uma coluna "Nome" em nenhuma aba.');
    } catch (err) {
      setMsg('Não consegui ler o arquivo: ' + err.message);
    }
    e.target.value = '';
  };
  const importar = async () => {
    if (modo === 'replace' && !(await confirm('Substituir lista?', `Os ${st.participantes.length} participantes atuais serão trocados pelos ${prev.lista.length} da planilha.`, 'Substituir'))) return;
    const r = await run('participante:import', { lista: prev.lista, modo }, (r) => `${r.importados} participante(s) importado(s).`);
    if (r) { setPrev(null); setMsg(''); }
  };
  const add = async (e) => {
    e.preventDefault();
    if (!novo.nome.trim()) return;
    const r = await run('participante:add', novo, `${novo.nome.toUpperCase()} adicionado.`);
    if (r) setNovo({ nome: '', chapa: '', base: novo.base });
  };

  return (
    <>
      <div className="card">
        <h2>Importar participantes</h2>
        <p className="muted">Planilha .xls, .xlsx ou .csv. Todas as abas são lidas: a coluna <b>Nome</b> é obrigatória e Chapa, Função e Setor são opcionais. O nome da aba vira a base.</p>
        <div className="row">
          <div><label htmlFor="pf">Arquivo</label><input id="pf" type="file" accept=".xls,.xlsx,.csv,.ods" onChange={onFile} /></div>
          <div>
            <label htmlFor="pm">Ao importar</label>
            <select id="pm" value={modo} onChange={(e) => setModo(e.target.value)}>
              <option value="add">Adicionar à lista atual (ignora repetidos)</option>
              <option value="replace">Substituir toda a lista</option>
            </select>
          </div>
        </div>
        {msg && <p className="muted small">{msg}</p>}
        <button className="primary" disabled={!prev?.lista.length} onClick={importar}>Importar</button>
      </div>

      <form className="card" onSubmit={add}>
        <h2>Adicionar um participante</h2>
        <div className="row">
          <div className="grow2"><label htmlFor="nn">Nome</label><input id="nn" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></div>
          <div><label htmlFor="nc">Chapa</label><input id="nc" value={novo.chapa} onChange={(e) => setNovo({ ...novo, chapa: e.target.value })} /></div>
          <div><label htmlFor="nb">Base</label><input id="nb" list="bases" value={novo.base} onChange={(e) => setNovo({ ...novo, base: e.target.value })} /></div>
          <button className="primary" type="submit">Adicionar</button>
        </div>
        <datalist id="bases">{bases.map((b) => <option key={b} value={b} />)}</datalist>
      </form>

      <div className="card">
        <div className="row">
          <div className="grow2"><label htmlFor="ps">Buscar</label><input id="ps" placeholder="Nome, chapa, função ou base" value={q} onChange={(e) => { setQ(e.target.value); setShown(200); }} /></div>
          <div>
            <label htmlFor="pb">Base</label>
            <select id="pb" value={bf} onChange={(e) => { setBf(e.target.value); setShown(200); }}>
              <option value="">Todas</option>
              {bases.map((b) => <option key={b}>{b}</option>)}
            </select>
          </div>
        </div>
        <p className="muted small">
          {rows.length} de {st.participantes.length} participantes · {st.participantes.filter((p) => p.ativo === false).length} fora do sorteio
        </p>
        <div className="scroll">
          <table>
            <thead><tr><th>Nome</th><th>Chapa</th><th>Base</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {rows.slice(0, shown).map((p) => (
                <tr key={p.id} className={p.ativo === false ? 'off' : ''}>
                  <td>{p.nome}<br /><small className="muted">{p.funcao}</small></td>
                  <td>{p.chapa}</td>
                  <td>{p.base}</td>
                  <td>
                    {won.has(p.id) ? <span className="pill o">Ganhou</span> : p.ativo === false ? <span className="pill g">Fora</span> : <span className="pill">Concorrendo</span>}
                  </td>
                  <td className="act">
                    <button className="ghost sm" onClick={() => run('participante:toggle', { id: p.id })}>{p.ativo === false ? 'Incluir' : 'Tirar'}</button>
                    <button
                      className="danger sm"
                      aria-label={'Apagar ' + p.nome}
                      onClick={async () => { if (await confirm('Apagar participante?', p.nome, 'Apagar')) run('participante:remove', { id: p.id }); }}
                    >✕</button>
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="muted">Nenhum participante.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          {rows.length > shown && <button className="ghost" onClick={() => setShown(shown + 300)}>Mostrar mais</button>}
          <button
            className="danger"
            disabled={!st.participantes.length}
            onClick={async () => { if (await confirm('Apagar todos os participantes?', `Isso remove os ${st.participantes.length} participantes. Os resultados já sorteados continuam salvos.`, 'Apagar todos')) run('participante:clear', {}, 'Lista apagada.'); }}
          >Apagar todos</button>
        </div>
      </div>
    </>
  );
}

/* ---------------- Prêmios ---------------- */
function Premios({ s }) {
  const st = s.state;
  const run = useRun(s.act);
  const { confirm, toast } = useUI();
  const [novo, setNovo] = useState({ nome: '', qtd: 1, base: '' });
  const [cola, setCola] = useState('');
  const bases = useMemo(() => [...new Set(st.participantes.map((p) => p.base).filter(Boolean))].sort(), [st.participantes]);
  const l = sortedPrizes(st.premios);

  const add = async (e) => {
    e.preventDefault();
    if (!novo.nome.trim()) return;
    if (await run('premio:import', { lista: [novo] }, 'Prêmio adicionado.')) setNovo({ nome: '', qtd: 1, base: '' });
  };
  const onFile = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const lista = await lerPremios(f);
      if (!lista.length) toast('Nenhum prêmio encontrado na planilha.');
      else run('premio:import', { lista }, (r) => `${r.importados} prêmio(s) importado(s).`);
    } catch (err) {
      toast('Não consegui ler o arquivo: ' + err.message);
    }
    e.target.value = '';
  };
  const importarCola = async () => {
    const lista = lerListaColada(cola);
    if (!lista.length) return toast('Nada para importar.');
    if (await run('premio:import', { lista }, (r) => `${r.importados} prêmio(s) importado(s).`)) setCola('');
  };

  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Cadastrar prêmio</h2>
        <div className="row">
          <div className="grow2"><label htmlFor="pn">Prêmio</label><input id="pn" placeholder="Ex.: Liquidificador" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></div>
          <div className="narrow"><label htmlFor="pq">Quantidade</label><input id="pq" type="number" min="1" value={novo.qtd} onChange={(e) => setNovo({ ...novo, qtd: e.target.value })} /></div>
          <div>
            <label htmlFor="pbs">Só para a base</label>
            <select id="pbs" value={novo.base} onChange={(e) => setNovo({ ...novo, base: e.target.value })}>
              <option value="">Todas as bases</option>
              {bases.map((b) => <option key={b}>{b}</option>)}
            </select>
          </div>
          <button className="primary" type="submit">Adicionar</button>
        </div>
      </form>

      <div className="card">
        <h2>Importar prêmios</h2>
        <p className="muted">Planilha com a coluna <b>Prêmio</b> (ou Nome) e, se quiser, <b>Quantidade</b>. Ou cole um por linha, como “Furadeira; 2”.</p>
        <label htmlFor="pff">Arquivo</label>
        <input id="pff" type="file" accept=".xls,.xlsx,.csv,.ods" onChange={onFile} />
        <label htmlFor="pc" style={{ marginTop: 12 }}>Colar lista</label>
        <textarea id="pc" rows={3} placeholder={'Liquidificador; 1\nFuradeira; 1'} value={cola} onChange={(e) => setCola(e.target.value)} />
        <button className="primary" style={{ marginTop: 12 }} onClick={importarCola}>Importar lista</button>
      </div>

      <div className="card">
        <h2>Prêmios cadastrados</h2>
        <p className="muted">Clique em <b>Editar</b> para mudar nome, quantidade ou base. A ordem define a sequência sugerida no sorteio.</p>
        <div className="scroll">
          <table>
            <thead><tr><th>#</th><th>Prêmio</th><th>Qtd.</th><th>Sorteados</th><th>Base</th><th /></tr></thead>
            <tbody>
              {l.map((p, i) => (
                <PremioRow key={p.id} p={p} i={i} total={l.length} st={st} bases={bases} run={run} confirm={confirm} />
              ))}
              {!l.length && <tr><td colSpan={6} className="muted">Nenhum prêmio.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function PremioRow({ p, i, total, st, bases, run, confirm }) {
  const [ed, setEd] = useState(null);
  const usados = (+p.qtd || 1) - left(p, st.resultados);
  const salvar = async (e) => {
    e?.preventDefault();
    if (!ed.nome.trim()) return;
    if (await run('premio:update', { id: p.id, nome: ed.nome, qtd: ed.qtd, base: ed.base }, 'Prêmio atualizado.')) setEd(null);
  };
  const key = (e) => { if (e.key === 'Enter') salvar(e); if (e.key === 'Escape') setEd(null); };

  if (ed) {
    return (
      <tr className="editing">
        <td>{i + 1}</td>
        <td><input value={ed.nome} autoFocus aria-label="Nome do prêmio" onKeyDown={key} onChange={(e) => setEd({ ...ed, nome: e.target.value })} /></td>
        <td><input type="number" min={Math.max(1, usados)} className="qty" aria-label="Quantidade" value={ed.qtd} onKeyDown={key} onChange={(e) => setEd({ ...ed, qtd: e.target.value })} /></td>
        <td>{usados}</td>
        <td>
          <select value={ed.base} aria-label="Base" onChange={(e) => setEd({ ...ed, base: e.target.value })}>
            <option value="">Todas</option>
            {[...new Set([...bases, p.base].filter(Boolean))].map((b) => <option key={b}>{b}</option>)}
          </select>
        </td>
        <td className="act">
          <button className="primary sm" onClick={salvar} disabled={!ed.nome.trim()}>Salvar</button>
          <button className="ghost sm" onClick={() => setEd(null)}>Cancelar</button>
        </td>
      </tr>
    );
  }
  return (
    <tr>
      <td><span className="num">{i + 1}</span></td>
      <td><b>{p.nome}</b></td>
      <td>{+p.qtd || 1}</td>
      <td>{usados}</td>
      <td>{p.base ? <span className="pill">{p.base}</span> : <span className="pill g">Todas</span>}</td>
      <td className="act">
        <button className="ghost sm" onClick={() => setEd({ nome: p.nome, qtd: +p.qtd || 1, base: p.base || '' })}>Editar</button>
        <button className="ghost sm" disabled={!i} aria-label="Subir" onClick={() => run('premio:move', { id: p.id, dir: -1 })}>↑</button>
        <button className="ghost sm" disabled={i === total - 1} aria-label="Descer" onClick={() => run('premio:move', { id: p.id, dir: 1 })}>↓</button>
        <button className="danger sm" aria-label={'Apagar ' + p.nome} onClick={async () => { if (await confirm('Apagar prêmio?', p.nome, 'Apagar')) run('premio:remove', { id: p.id }); }}>✕</button>
      </td>
    </tr>
  );
}

/* ---------------- Resultados ---------------- */
function Resultados({ s }) {
  const st = s.state;
  const run = useRun(s.act);
  const { confirm } = useUI();
  const l = [...st.resultados].sort((a, b) => a.em - b.em);
  return (
    <div className="card">
      <h2>Resultados</h2>
      <p className="muted">Sorteios anulados ficam riscados e não contam para o prêmio.</p>
      <div className="row" style={{ marginBottom: 12 }}>
        <button className="primary" disabled={!l.length} onClick={() => baixarResultados(st.resultados)}>Baixar planilha (.csv)</button>
        <button
          className="danger"
          disabled={!l.length}
          onClick={async () => { if (await confirm('Zerar todos os resultados?', 'Todos os ganhadores serão apagados e os prêmios voltam a ficar disponíveis. Não dá para desfazer.', 'Zerar')) run('zerarResultados', {}, 'Resultados zerados.'); }}
        >Zerar resultados</button>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>Hora</th><th>Prêmio</th><th>Ganhador</th><th>Chapa</th><th>Base</th><th /></tr></thead>
          <tbody>
            {l.map((r) => (
              <tr key={r.id} className={r.anulado ? 'off' : ''}>
                <td>{new Date(r.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</td>
                <td>{r.premio}</td>
                <td><b>{r.nome}</b>{r.anulado && <> <span className="pill g">Anulado</span></>}</td>
                <td>{r.chapa}</td>
                <td>{r.base}</td>
                <td className="act">
                  {!r.anulado && (
                    <button
                      className="ghost sm"
                      onClick={async () => { if (await confirm('Anular este sorteio?', `${r.nome} — ${r.premio}. O prêmio volta a ficar disponível e a pessoa sai do sorteio.`, 'Anular')) run('anular', { id: r.id, ausente: true }, 'Sorteio anulado.'); }}
                    >Anular</button>
                  )}
                </td>
              </tr>
            ))}
            {!l.length && <tr><td colSpan={6} className="muted">Nenhum sorteio ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- Configurações ---------------- */
function Config({ s }) {
  const run = useRun(s.act);
  const { confirm } = useUI();
  const [c, setC] = useState(s.state.config);
  useEffect(() => setC(s.state.config), [s.state.config]);
  return (
    <>
      <form className="card" onSubmit={(e) => { e.preventDefault(); run('config:save', c, 'Configurações salvas.'); }}>
        <h2>Configurações do sorteio</h2>
        <label htmlFor="ct">Nome do evento</label>
        <input id="ct" value={c.titulo} onChange={(e) => setC({ ...c, titulo: e.target.value })} />
        <label className="switch"><input type="checkbox" checked={c.naoRepetir !== false} onChange={(e) => setC({ ...c, naoRepetir: e.target.checked })} /> Não sortear o mesmo nome duas vezes</label>
        <label className="switch"><input type="checkbox" checked={c.mostrarChapa !== false} onChange={(e) => setC({ ...c, mostrarChapa: e.target.checked })} /> Mostrar chapa e base no telão</label>
        <div className="narrow" style={{ marginTop: 8 }}>
          <label htmlFor="cd">Tempo de suspense (segundos)</label>
          <input id="cd" type="number" min="2" max="20" value={c.duracao} onChange={(e) => setC({ ...c, duracao: e.target.value })} />
        </div>
        <button className="primary" type="submit" style={{ marginTop: 16 }}>Salvar</button>
      </form>
      <div className="card">
        <h2>Restaurar padrão</h2>
        <p className="muted">Volta para a lista original de 23 colaboradores e os 3 prêmios (Liquidificador, Furadeira e R$ 100,00), e apaga todos os resultados.</p>
        <button
          className="danger"
          onClick={async () => { if (await confirm('Restaurar o padrão?', 'Participantes, prêmios, resultados e configurações voltam ao original. Não dá para desfazer.', 'Restaurar')) run('restaurarPadrao', {}, 'Dados padrão restaurados.'); }}
        >Restaurar dados padrão</button>
      </div>
    </>
  );
}
