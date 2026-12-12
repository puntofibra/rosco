// EL ROSCO — código común (TV y móvil)
const API = window.ROSCO_API || 'https://script.google.com/macros/s/AKfycby_AYKMB2a_EW7t9hyvB4DMafx-u_ULXhYtWv-nwJ06wiqOZiTxgbftIB4k0a2rTV2mZA/exec';
const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
const dormir = ms => new Promise(r => setTimeout(r, ms));

async function api(o) {
  let ultimo;
  for (let i = 0; i < 3; i++) {
    try {
      const ac = window.AbortController ? new AbortController() : null;
      const to = setTimeout(() => { try { ac && ac.abort(); } catch (x) { } }, 15000);
      const peticion = fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(o), signal: ac ? ac.signal : undefined })
        .then(r => r.json());
      const limite = new Promise((_, rej) => setTimeout(() => rej(new Error('la conexión tarda demasiado')), 16000));
      try { return await Promise.race([peticion, limite]); } finally { clearTimeout(to); }
    } catch (e) { ultimo = e; await dormir(400 * (i + 1)); }
  }
  throw ultimo;
}
function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
function esperarIce(pc, ms) {
  return new Promise(res => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, ms || 2500);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); }
    });
  });
}

/* ---------- Comprobar respuestas ---------- */
function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').trim().replace(/^(el|la|los|las|un|una|unos|unas) /, '').replace(/\s+/g, '');
}
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function esCorrecta(txt, respuestas, facil) {
  const x = norm(txt); if (!x) return false;
  return respuestas.some(r => {
    const y = norm(r); if (x === y) return true;
    const d = lev(x, y);
    if (facil) return (y.length >= 3 && d <= 1) || (y.length >= 6 && d <= 2);
    return (y.length >= 5 && d <= 1) || (y.length >= 9 && d <= 2);
  });
}
// Voz: prueba todas las alternativas que da el reconocimiento y quita muletillas ("es...", "la respuesta es...")
function esCorrectaVoz(lista, respuestas, facil) {
  for (let c of lista) {
    c = String(c || '').toLowerCase().trim().replace(/^(creo que es|creo que|la respuesta es|respuesta|es|son)\s+/, '');
    if (esCorrecta(c, respuestas, facil)) return true;
    const pal = c.split(/\s+/).filter(Boolean);
    if (pal.length > 1 && pal.length <= 3 && pal.some(w => esCorrecta(w, respuestas, facil))) return true;
  }
  return false;
}
function tipoPregunta(letra, resp) {
  const a = resp.toLowerCase().replace(/ñ/g, '#').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/#/g, 'ñ');
  return a.startsWith(letra.toLowerCase()) ? 'EMPIEZA POR' : 'CONTIENE LA';
}

/* ---------- Sonido sintetizado (sin MP3, va en cualquier TV) ---------- */
const Sonido = (() => {
  let ctx = null, master = null;
  function c() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      ctx = new AC(); master = ctx.createGain(); master.gain.value = .9; master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') { try { const pr = ctx.resume(); if (pr && pr.catch) pr.catch(() => { }); } catch (e) { } }
    return ctx;
  }
  const seguro = fn => function () { try { return fn.apply(this, arguments); } catch (e) { } };
  const tono = seguro(function (f, dur, tipo, vol, t0, fFin) {
    const x = c(); if (!x) return;
    const t = x.currentTime + (t0 || 0), o = x.createOscillator(), g = x.createGain();
    o.type = tipo || 'sine'; o.frequency.setValueAtTime(f, t);
    if (fFin) o.frequency.exponentialRampToValueAtTime(fFin, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || .2, t + .012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .05);
  });
  const ruido = seguro(function (dur, vol, f1, f2, t0) {
    const x = c(); if (!x) return;
    const t = x.currentTime + (t0 || 0), n = x.sampleRate * dur, b = x.createBuffer(1, n, x.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = x.createBufferSource(); s.buffer = b;
    const f = x.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(f1, t); f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = x.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * .3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur);
  });
  return {
    desbloquear() { try { c(); } catch (e) { } tono(20, .01, 'sine', .0002); },
    tic() { tono(1500, .04, 'square', .07); },
    tac() { tono(1000, .05, 'square', .09); },
    letra(i) { tono(320 + i * 30, .09, 'triangle', .12); },
    ok() { [523, 659, 784, 1047, 1319].forEach((f, i) => tono(f, .22, 'triangle', .2, i * .06)); tono(2093, .5, 'sine', .06, .3); },
    mal() { tono(180, .5, 'sawtooth', .16, 0, 90); tono(140, .5, 'square', .09, 0, 70); },
    pasa() { ruido(.55, .35, 250, 4000); tono(400, .4, 'sine', .08, 0, 1200); },
    buzz() { tono(988, .1, 'square', .18); tono(1480, .22, 'square', .15, .09); },
    turno() { tono(660, .12, 'triangle', .15); tono(880, .18, 'triangle', .15, .12); },
    alerta() { tono(880, .1, 'square', .12); tono(880, .1, 'square', .12, .18); },
    entra() { tono(600, .08, 'sine', .12); tono(900, .12, 'sine', .12, .07); },
    intro() {
      [392, 523, 659, 784].forEach((f, i) => tono(f, .3, 'sawtooth', .07, i * .12));
      [523, 659, 784, 1047].forEach(f => tono(f, 1.1, 'triangle', .1, .55));
      ruido(1.2, .15, 200, 6000, .4);
    },
    fin() {
      const m = [523, 523, 659, 784, 659, 784, 1047];
      m.forEach((f, i) => tono(f, i === m.length - 1 ? 1.2 : .2, 'triangle', .18, i * .16));
      [262, 330, 392].forEach(f => tono(f, 1.6, 'sawtooth', .05, 1));
    },
  };
})();

/* ---------- Conexión: TV (anfitrión) ---------- */
class SalaTV {
  constructor(h) { this.h = h; this.peers = {}; this.desde = 0; this.salidas = []; this.respuestas = []; this.atendidas = {}; this.vivo = true; }
  async crear() {
    const r = await api({ accion: 'salaCrear' });
    if (!r.ok) throw new Error(r.error);
    this.sala = r.sala; this._bucle(); return this.sala;
  }
  _hayRelay() { return Object.values(this.peers).some(p => p.relay); }
  async _bucle() {
    while (this.vivo) {
      let rapido = false;
      try {
        const lista = this.salidas.splice(0), respuestas = this.respuestas.splice(0);
        const r = await api({ accion: 'tvSondeo', sala: this.sala, desde: this.desde, lista, respuestas });
        if (r.ok) {
          for (const o of r.ofertas || []) {
            if (this.atendidas[o.id] === o.sdp) continue;
            this.atendidas[o.id] = o.sdp; rapido = true;
            this._responder(o.id, o.sdp);
          }
          for (const m of r.msgs || []) { this.desde = Math.max(this.desde, m.n); this._recibir(m.de, m.d, true); }
        }
      } catch (e) { }
      await dormir(rapido || this.respuestas.length ? 250 : (this._hayRelay() ? 450 : 1100));
    }
  }
  async _responder(id, sdp) {
    try {
      const viejo = this.peers[id]; if (viejo && viejo.pc) try { viejo.pc.close(); } catch (e) { }
      const pc = new RTCPeerConnection(RTC_CFG);
      this.peers[id] = { pc, dc: null, relay: false };
      pc.ondatachannel = e => {
        const dc = e.channel; this.peers[id].dc = dc;
        dc.onmessage = ev => { try { this._recibir(id, JSON.parse(ev.data), false); } catch (x) { } };
        dc.onclose = () => { if (this.peers[id] && this.peers[id].dc === dc) this.h.onCaida && this.h.onCaida(id); };
      };
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await esperarIce(pc, 2000);
      this.respuestas.push({ id, sdp: pc.localDescription.sdp });
    } catch (e) { console.warn('rtc', e); }
  }
  _recibir(id, d, porRelay) {
    if (porRelay) {
      const p = this.peers[id];
      if (!p || !p.dc || p.dc.readyState !== 'open') this.peers[id] = Object.assign(p || {}, { relay: true });
    } else if (this.peers[id]) this.peers[id].relay = false;
    this.h.onMsg(id, d);
  }
  enviar(id, d) {
    const p = this.peers[id];
    if (p && p.dc && p.dc.readyState === 'open') { try { p.dc.send(JSON.stringify(d)); return; } catch (e) { } }
    if (d.t === 'estado') this.salidas = this.salidas.filter(x => !(x.to === id && x.d.t === 'estado'));
    this.salidas.push({ to: id, d });
  }
}

/* ---------- Conexión: móvil ---------- */
class SalaMovil {
  constructor(sala, id, h) { this.sala = sala; this.id = id; this.h = h; this.modo = null; this.salidas = []; this.desde = 0; this.intento = 0; }
  async conectar() {
    const yo = ++this.intento;
    this.h.estado('conectando');
    const v = await api({ accion: 'salaVer', sala: this.sala }).catch(() => ({}));
    if (v.ok && !v.existe) { this.h.estado('nosala'); return; }
    if (window.RTCPeerConnection) {
      try { await this._rtc(yo); return; } catch (e) { console.warn('WebRTC no conecta, paso a relé', e); }
    }
    if (yo === this.intento) this._relay();
  }
  async _rtc(yo) {
    const pc = new RTCPeerConnection(RTC_CFG); this.pc = pc;
    const dc = pc.createDataChannel('j', { ordered: true }); this.dc = dc;
    dc.onmessage = e => { try { this.h.onMsg(JSON.parse(e.data)); } catch (x) { } };
    const abierto = new Promise((res, rej) => { dc.onopen = res; setTimeout(() => rej('tiempo'), 14000); });
    await pc.setLocalDescription(await pc.createOffer());
    await esperarIce(pc, 2500);
    const r = await api({ accion: 'ofertaEnviar', sala: this.sala, id: this.id, sdp: pc.localDescription.sdp });
    if (!r.ok) throw r.error;
    let resp = null;
    for (let i = 0; i < 30 && !resp; i++) {
      await dormir(600);
      const x = await api({ accion: 'respuestaVer', sala: this.sala, id: this.id }).catch(() => ({}));
      resp = x.sdp;
    }
    if (!resp) { pc.close(); throw 'sin respuesta'; }
    await pc.setRemoteDescription({ type: 'answer', sdp: resp });
    try { await abierto; } catch (e) { pc.close(); throw e; }
    if (yo !== this.intento) return;
    this.modo = 'rtc'; this.h.estado('ok');
    dc.onclose = () => { if (this.modo === 'rtc' && yo === this.intento) { this.modo = null; setTimeout(() => this.conectar(), 1000); } };
    this.enviar(Object.assign({ t: 'hola' }, this.h.hola ? this.h.hola() : {}));
  }
  async _relay() {
    this.modo = 'relay'; this.h.estado('ok');
    this.enviar(Object.assign({ t: 'hola' }, this.h.hola ? this.h.hola() : {}));
    const yo = this.intento;
    while (this.modo === 'relay' && yo === this.intento) {
      try {
        const r = await api({ accion: 'movSondeo', sala: this.sala, id: this.id, desde: this.desde, lista: this.salidas.splice(0) });
        if (r.ok) for (const m of r.msgs || []) { this.desde = Math.max(this.desde, m.n); this.h.onMsg(m.d); }
        else if (r.error === 'nosala') { this.h.estado('nosala'); return; }
      } catch (e) { }
      await dormir(this.salidas.length ? 60 : 450);
    }
  }
  enviar(d) {
    if (this.modo === 'rtc' && this.dc && this.dc.readyState === 'open') { try { this.dc.send(JSON.stringify(d)); return; } catch (e) { } }
    if (this.modo === 'relay') this.salidas.push(d);
  }
}
