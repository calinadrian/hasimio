/* Tizen 4 startup guard. Plain ES5, no external dependencies. Keep a visible
 * startup screen until the React tree has mounted. Never sends error data. */
(function () {
  'use strict';
  var overlay = document.getElementById('hasimio-startup');
  var status = document.getElementById('startup-status');
  var detail = document.getElementById('startup-detail');
  var root = document.getElementById('root');
  var mounted = false, failed = false, check = 0;
  function fail(message, line) {
    if (mounted || failed) return;
    failed = true;
    clearInterval(check);
    status.textContent = 'Could not start Hasimio on this TV.';
    detail.textContent = String(message || 'Unknown startup error').slice(0, 350) + (line ? ' (line ' + line + ')' : '');
  }
  window.addEventListener('error', function (event) {
    if (event.target && event.target.tagName === 'SCRIPT') fail('The app script could not be loaded.');
    else if (event.message) fail(event.message, event.lineno);
  }, true);
  window.addEventListener('unhandledrejection', function (event) {
    if (event.reason) fail(event.reason.message || event.reason);
  });
  function loadApp() {
    status.textContent = 'Loading app interface…';
    var style = document.createElement('link');
    style.rel = 'stylesheet'; style.href = 'hasimio.css'; document.head.appendChild(style);
    var script = document.createElement('script');
    script.src = 'hasimio.js'; script.async = false;
    script.onerror = function () { fail('The app script could not be loaded.'); };
    document.body.appendChild(script);
    check = setInterval(function () {
      if (!failed && root && root.firstElementChild) {
        mounted = true; clearInterval(check); overlay.parentNode.removeChild(overlay);
      }
    }, 250);
    setTimeout(function () { if (!mounted && !failed) fail('The app interface did not initialize.'); }, 25000);
  }
  /* Give the old Web Runtime a chance to paint before parsing the app bundle. */
  setTimeout(loadApp, 1800);
})();
