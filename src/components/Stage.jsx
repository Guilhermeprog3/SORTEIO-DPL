// Palco do sorteio: gira os nomes e revela o ganhador, igual em todas as telas.
import React, { useEffect, useRef, useState } from 'react';
import { left, rnd, sortedPrizes } from '../store.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Stage({ state }) {
  const [spin, setSpin] = useState(null); // {nome mostrado}
  const [doneSeq, setDoneSeq] = useState(null);
  const lastSeq = useRef(null);
  const box = useRef(null);
  const canvas = useRef(null);
  const raf = useRef(0);
  const live = state?.live;
  const cfg = state?.config || {};

  useEffect(() => {
    if (!live) return;
    if (lastSeq.current === null) {
      // primeira carga: só anima se o sorteio acabou de começar
      lastSeq.current = live.seq;
      if (live.status !== 'girando') return;
    } else if (live.seq === lastSeq.current) return;
    lastSeq.current = live.seq;
    if (live.status !== 'girando') return;

    const age = Math.max(0, (state.agora || Date.now()) - live.seq);
    const total = live.duracao || 6000;
    if (age > total + 5000) { setDoneSeq(live.seq); return; }
    const ms = Math.max(1500, total - Math.min(age, total - 1500));
    const pool = state.participantes.filter((p) => p.ativo !== false).map((p) => p.nome);
    if (!pool.length) pool.push(live.nome);

    cancelAnimationFrame(raf.current);
    const t0 = performance.now();
    let next = 0;
    const red = reduced();
    const tick = (now) => {
      const k = (now - t0) / ms;
      if (k >= 1) {
        setSpin(null);
        setDoneSeq(live.seq);
        if (!red) confetti(canvas.current);
        return;
      }
      if (now >= next) {
        setSpin({ nome: pool[rnd(pool.length)] });
        next = now + (red ? 400 : 40 + Math.pow(k, 2.4) * 420);
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [live?.seq, live?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  if (!state) {
    return (
      <div className="stage" ref={box}>
        <span className="tag">Conectando…</span>
        <div className="prize">Sorteio DPL</div>
        <div className="namebox"><div className="name">Aguarde</div></div>
      </div>
    );
  }

  const res = live?.resultadoId ? state.resultados.find((r) => r.id === live.resultadoId) : null;
  const sub = (r) => (cfg.mostrarChapa ? [r.chapa && 'Chapa ' + r.chapa, r.base].filter(Boolean).join(' · ') : '');
  const ativos = state.participantes.filter((p) => p.ativo !== false).length;
  const prox = sortedPrizes(state.premios).find((p) => left(p, state.resultados) > 0);

  let cls = 'stage', tag, prize, name, info = '', msg;
  if (spin || (live?.status === 'girando' && doneSeq !== live.seq)) {
    cls += ' spin';
    tag = 'Sorteando…';
    prize = live.premio;
    name = spin?.nome || '…';
    msg = 'Boa sorte!';
  } else if ((live?.status === 'revelado' || live?.status === 'girando') && live.resultadoId) {
    const r = res || live;
    const anul = !!res?.anulado;
    cls += anul ? '' : ' won';
    tag = anul ? 'Anulado' : 'Ganhador!';
    prize = live.premio;
    name = r.nome;
    info = sub(r);
    msg = anul ? 'Este sorteio foi anulado. Aguarde o próximo.' : 'Parabéns!';
  } else {
    tag = 'Aguardando';
    prize = prox ? 'Próximo: ' + prox.nome : state.premios.length ? 'Sorteio encerrado' : 'Sorteio DPL';
    name = prox || !state.premios.length ? 'Prepare-se!' : 'Obrigado a todos!';
    msg = `${ativos} participantes concorrendo`;
  }

  const fullscreen = () => {
    const el = box.current;
    if (document.fullscreenElement) document.exitFullscreen();
    else el?.requestFullscreen?.().catch(() => {});
  };

  return (
    <div className={cls} ref={box}>
      <canvas ref={canvas} className="confetti" />
      <button className="fs" onClick={fullscreen}>Tela cheia</button>
      <span className="tag">{tag}</span>
      <div className="prize">{prize}</div>
      <div className="namebox">
        <div className="name">{name}</div>
        <div className="sub">{info}</div>
      </div>
      <div className="msg">{msg}</div>
    </div>
  );
}

function confetti(c) {
  if (!c) return;
  const x = c.getContext('2d');
  const W = (c.width = c.clientWidth), H = (c.height = c.clientHeight);
  const cols = ['#f7941d', '#1e8db5', '#ffc36b', '#6cc6e8', '#14212b'];
  const ps = Array.from({ length: 170 }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.45,
    vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4,
    s: 5 + Math.random() * 7, c: cols[rnd(cols.length)], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
  }));
  const t0 = performance.now();
  const f = (now) => {
    x.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore();
    }
    if (now - t0 < 4200) requestAnimationFrame(f);
    else x.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(f);
}
