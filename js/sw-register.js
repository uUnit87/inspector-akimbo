// Classic (non-module) script, runs before the app.
// 1) registers the service worker (offline + update);
// 2) the service worker adds COOP/COEP headers, which GitHub Pages can't set.
//    Those headers enable multithreading (SharedArrayBuffer) for Whisper.
//    On the very first visit the page isn't controlled yet, so we reload once.
(function () {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
    if (!self.crossOriginIsolated && !sessionStorage.getItem('coi-reloaded')) {
      var reloadWhenReady = function () {
        sessionStorage.setItem('coi-reloaded', '1');
        location.reload();
      };
      if (navigator.serviceWorker.controller) reloadWhenReady();
      else navigator.serviceWorker.addEventListener('controllerchange', reloadWhenReady);
    }
    reg.update().catch(function () {}); // no network: keep the installed version
  }).catch(function (e) { console.error('SW register failed', e); });
})();
