/* India Map Studio: desktop glue. Runs after maps.js and does not change its behaviour. */
(function () {
  'use strict';

  // --- toast (also used by the main process after a file is saved) ---------------------------
  var toastEl = null, toastTimer = null;
  window.__studioToast = function (message) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'studio-toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3000);
  };

  // --- drop a data or project file anywhere on the window -----------------------------------
  // Without this, a file dropped outside the upload box would make the window try to open it.
  var fileInput = document.getElementById('fileInput');
  var dropZone = document.getElementById('fileDrop');
  function hasFiles(e) {
    return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') !== -1;
  }
  window.addEventListener('dragover', function (e) {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (dropZone && dropZone.contains(e.target)) return;   // the page already handles drops on its own box
    var files = e.dataTransfer.files;
    if (!files || !files.length || !fileInput) return;
    fileInput.files = files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
  });
})();
