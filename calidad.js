// EL ROSCO — calidad gráfica automática.
// En PC y móviles potentes se ve con todos los efectos. En teles o equipos que van justos
// se activa el «modo ligero» (sin desenfoques, brillos animados ni giros, y menos confeti).
// Modo: 'auto' (por defecto), 'ligero' o 'pro'. Se guarda en este aparato.
(function () {
  var KEY = 'rosco_calidad', KEY_AUTO = 'rosco_auto_ligero';
  function leer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function guardar(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } }
  var html = document.documentElement;
  var modo = leer(KEY) || 'auto';
  var ua = navigator.userAgent || '';
  var esTV = /Tizen|Web0S|webOS|SMART-TV|SmartTV|SmartHub|HbbTV|NetCast|BRAVIA|VIDAA|Hisense|AFT[A-Z]|CrKey|Android TV|GoogleTV|Opera TV|Roku|PhilipsTV|Viera/i.test(ua);
  var poca = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) || (navigator.deviceMemory && navigator.deviceMemory <= 2);
  var autoLigero = esTV || poca || leer(KEY_AUTO) === '1';

  function ligero() { return modo === 'ligero' || (modo === 'auto' && autoLigero); }
  function aplicar() {
    html.classList.toggle('ligero', ligero());
    try { window.dispatchEvent(new Event('calidad')); } catch (e) { }
  }
  aplicar();

  // Vigila la fluidez: si en modo auto va a menos de ~38 fps dos veces seguidas, pasa a ligero
  var cuadros = 0, inicio = 0, malas = 0;
  function cuenta(t) {
    if (!inicio) inicio = t;
    cuadros++;
    if (t - inicio >= 2000) {
      var fps = cuadros * 1000 / (t - inicio);
      cuadros = 0; inicio = t;
      if (document.visibilityState !== 'hidden' && modo === 'auto' && !autoLigero) {
        malas = fps < 38 ? malas + 1 : 0;
        if (malas >= 2) { autoLigero = true; guardar(KEY_AUTO, '1'); aplicar(); }
      }
    }
    requestAnimationFrame(cuenta);
  }
  if (window.requestAnimationFrame) setTimeout(function () { requestAnimationFrame(cuenta); }, 1200);

  window.CALIDAD = {
    ligero: ligero,
    modo: function () { return modo; },
    // auto → ligero → pro → auto
    ciclar: function () {
      modo = modo === 'auto' ? 'ligero' : modo === 'ligero' ? 'pro' : 'auto';
      if (modo === 'auto') { guardar(KEY, null); guardar(KEY_AUTO, null); autoLigero = esTV || poca; malas = 0; }
      else guardar(KEY, modo);
      aplicar();
      return modo;
    },
    texto: function () {
      return modo === 'pro' ? '✨ Efectos al máximo' : modo === 'ligero' ? '⚡ Modo ligero' : (ligero() ? '🅰 Automático (ligero)' : '🅰 Automático (efectos completos)');
    }
  };
})();
