/**
 * EL ROSCO — servidor de emparejamiento (Apps Script)
 * La TV crea una sala; cada móvil manda su oferta WebRTC y la TV le responde.
 * Si WebRTC falla, los mensajes van por aquí (modo relé).
 * Todo vive en CacheService (6 h). La hoja solo guarda un registro de partidas.
 */
const CACHE = CacheService.getScriptCache();
const TTL = 21600;

function doGet(e) { return salida_(manejar_((e && e.parameter) || {})); }
function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (x) { p = (e && e.parameter) || {}; }
  return salida_(manejar_(p));
}
function salida_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function leer_(k, def) { const v = CACHE.get(k); return v ? JSON.parse(v) : def; }
function poner_(k, v, ttl) { CACHE.put(k, JSON.stringify(v), ttl || TTL); }
function conCandado_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(8000);
  try { return fn(); } finally { l.releaseLock(); }
}
function salaOk_(s) { return !!(s && CACHE.get('s:' + s)); }

/** Añade mensajes a la cola de un destinatario (to = 'tv' o id de móvil) */
function encolar_(sala, to, de, d) {
  const k = 'q:' + sala + ':' + to;
  const q = leer_(k, { n: 0, m: [] });
  q.n++;
  q.m.push({ n: q.n, de: de, d: d });
  if (q.m.length > 60) q.m = q.m.slice(-60);
  poner_(k, q);
}
function cola_(sala, to, desde) {
  const q = leer_('q:' + sala + ':' + to, { n: 0, m: [] });
  return q.m.filter(function (x) { return x.n > (desde || 0); });
}

function manejar_(p) {
  try {
    const sala = String(p.sala || '').toUpperCase();
    switch (p.accion) {
      case 'ping':
        return { ok: true, t: Date.now() };

      case 'salaCrear': {
        const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        let cod = '';
        for (let i = 0; i < 30; i++) {
          cod = '';
          for (let j = 0; j < 4; j++) cod += L[Math.floor(Math.random() * L.length)];
          if (!CACHE.get('s:' + cod)) break;
        }
        poner_('s:' + cod, { t: Date.now() });
        registrar_(cod);
        return { ok: true, sala: cod };
      }

      case 'salaVer':
        return { ok: true, existe: salaOk_(sala) };

      case 'ofertaEnviar': {
        if (!salaOk_(sala)) return { ok: false, error: 'nosala' };
        conCandado_(function () {
          const idx = leer_('oi:' + sala, []);
          if (idx.indexOf(p.id) < 0) idx.push(p.id);
          poner_('oi:' + sala, idx);
          poner_('o:' + sala + ':' + p.id, p.sdp, 600);
          CACHE.remove('r:' + sala + ':' + p.id);
        });
        return { ok: true };
      }

      case 'respuestaVer':
        return { ok: true, sdp: leer_('r:' + sala + ':' + p.id, null) };

      // La TV: recoge ofertas nuevas, entrega respuestas, recoge relé y envía relé, todo en una llamada
      case 'tvSondeo': {
        if (!salaOk_(sala)) return { ok: false, error: 'nosala' };
        return conCandado_(function () {
          (p.respuestas || []).forEach(function (r) {
            poner_('r:' + sala + ':' + r.id, r.sdp, 600);
          });
          let idx = leer_('oi:' + sala, []);
          const resp = (p.respuestas || []).map(function (r) { return r.id; });
          idx = idx.filter(function (id) { return resp.indexOf(id) < 0; });
          poner_('oi:' + sala, idx);
          const ofertas = [];
          idx.forEach(function (id) {
            const sdp = leer_('o:' + sala + ':' + id, null);
            if (sdp) ofertas.push({ id: id, sdp: sdp });
          });
          (p.lista || []).forEach(function (x) { encolar_(sala, x.to, 'tv', x.d); });
          poner_('s:' + sala, { t: Date.now() });
          return { ok: true, ofertas: ofertas, msgs: cola_(sala, 'tv', p.desde) };
        });
      }

      // Un móvil en modo relé: envía a la TV y recoge lo suyo
      case 'movSondeo': {
        if (!salaOk_(sala)) return { ok: false, error: 'nosala' };
        return conCandado_(function () {
          (p.lista || []).forEach(function (d) { encolar_(sala, 'tv', p.id, d); });
          return { ok: true, msgs: cola_(sala, p.id, p.desde) };
        });
      }
    }
    return { ok: false, error: 'accion' };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

function registrar_(cod) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return;
    let h = ss.getSheetByName('Partidas');
    if (!h) { h = ss.insertSheet('Partidas'); h.appendRow(['Fecha', 'Sala']); }
    h.appendRow([new Date(), cod]);
  } catch (e) {}
}
