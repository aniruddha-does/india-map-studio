/* India Map Studio: multi-select picker for states and districts. */
(function (root) {
  'use strict';

  // LGD state codes. The first six follow the zonal groupings in common use.
  var PRESETS = [
    ['Telugu states (AP + Telangana)', [28, 36]],
    ['South', [28, 36, 29, 32, 33, 34]],
    ['North', [1, 37, 2, 3, 4, 6, 7, 8]],
    ['Central', [9, 5, 23, 22]],
    ['East', [10, 20, 21, 19]],
    ['West', [30, 24, 27, 38]],
    ['North East', [12, 18, 14, 17, 15, 13, 16, 11]],
    ['Himalayan states and UTs', [1, 37, 2, 5, 11, 12]],
    ['Bihar, MP, Rajasthan, UP', [10, 23, 8, 9]],
    ['Coastal states and UTs', [24, 27, 30, 29, 32, 33, 28, 21, 19, 34, 38, 31, 35]]
  ];
  var GROUP_KEY = 'igd-mapmaker-groups';

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function readGroups() { try { return JSON.parse(localStorage.getItem(GROUP_KEY)) || {}; } catch (e) { return {}; } }
  function writeGroups(g) { try { localStorage.setItem(GROUP_KEY, JSON.stringify(g)); } catch (e) { /* storage blocked */ } }

  // opts: { allLabel, noun, presets: bool, onChange(ids), match(text) -> id|null }
  function create(host, opts) {
    var items = [], chosen = [];
    var box = el('details', { 'class': 'pick' });
    var summary = el('summary', { 'class': 'pick-summary' });
    var body = el('div', { 'class': 'pick-body' });
    var search = el('input', { type: 'text', placeholder: 'Search ' + opts.noun, 'aria-label': 'Search ' + opts.noun });
    var tools = el('div', { 'class': 'btn-row' });
    var all = el('button', { type: 'button', 'class': 'btn-plain secondary' }, 'Select all shown');
    var none = el('button', { type: 'button', 'class': 'btn-plain secondary' }, opts.allLabel);
    var list = el('div', { 'class': 'pick-list' });
    var typed = el('input', { type: 'text', placeholder: 'Type a list, e.g. ' + opts.example, 'aria-label': 'Type a list of ' + opts.noun });
    var typedBtn = el('button', { type: 'button', 'class': 'btn-plain secondary' }, 'Use list');
    var note = el('p', { 'class': 'hint' });
    tools.appendChild(all); tools.appendChild(none);
    var preset = null, saveBtn = null, dropBtn = null;
    if (opts.presets) {
      preset = el('select', { 'aria-label': 'Ready-made groups' });
      body.appendChild(preset);
    }
    body.appendChild(search); body.appendChild(tools); body.appendChild(list);
    var typedRow = el('div', { 'class': 'pick-typed' });
    typedRow.appendChild(typed); typedRow.appendChild(typedBtn);
    body.appendChild(typedRow);
    if (opts.presets) {
      var groupRow = el('div', { 'class': 'btn-row' });
      saveBtn = el('button', { type: 'button', 'class': 'btn-plain secondary' }, 'Save as group');
      dropBtn = el('button', { type: 'button', 'class': 'btn-plain secondary' }, 'Delete group');
      groupRow.appendChild(saveBtn); groupRow.appendChild(dropBtn);
      var nameRow = el('div', { 'class': 'pick-typed', hidden: '' });
      var nameIn = el('input', { type: 'text', placeholder: 'Group name', 'aria-label': 'Group name' });
      var nameOk = el('button', { type: 'button', 'class': 'btn-plain' }, 'Save');
      nameRow.appendChild(nameIn); nameRow.appendChild(nameOk);
      body.appendChild(groupRow); body.appendChild(nameRow);
      saveBtn.addEventListener('click', function () {
        if (!chosen.length) { note.textContent = 'Tick some ' + opts.noun + ' first.'; return; }
        nameRow.hidden = false; nameIn.focus();
      });
      nameOk.addEventListener('click', function () {
        var name = nameIn.value.trim();
        if (!name) return;
        var g = readGroups(); g[name] = chosen.slice(); writeGroups(g);
        nameIn.value = ''; nameRow.hidden = true; fillPresets(); preset.value = 'g:' + name;
      });
      dropBtn.addEventListener('click', function () {
        if (preset.value.indexOf('g:') !== 0) { note.textContent = 'Choose one of your saved groups first.'; return; }
        var g = readGroups(); delete g[preset.value.slice(2)]; writeGroups(g); fillPresets();
      });
      preset.addEventListener('change', function () {
        var v = preset.value;
        if (!v) return;
        var ids = v.indexOf('p:') === 0 ? PRESETS[+v.slice(2)][1] : readGroups()[v.slice(2)] || [];
        commit(ids.map(String));
      });
    }
    body.appendChild(note);
    box.appendChild(summary); box.appendChild(body);
    host.appendChild(box);

    function fillPresets() {
      if (!preset) return;
      preset.innerHTML = '';
      preset.appendChild(el('option', { value: '' }, 'Ready-made groups…'));
      PRESETS.forEach(function (p, i) { preset.appendChild(el('option', { value: 'p:' + i }, p[0])); });
      Object.keys(readGroups()).sort().forEach(function (n) { preset.appendChild(el('option', { value: 'g:' + n }, 'My group: ' + n)); });
    }

    function label() {
      if (!chosen.length) return opts.allLabel;
      var names = items.filter(function (i) { return chosen.indexOf(i.id) !== -1; }).map(function (i) { return i.name; });
      return names.length <= 2 ? names.join(' + ') : names.length + ' ' + opts.noun + ' selected';
    }
    function draw() {
      summary.textContent = label();
      var q = search.value.trim().toLowerCase();
      list.innerHTML = '';
      items.forEach(function (it) {
        if (q && (it.name + ' ' + (it.group || '')).toLowerCase().indexOf(q) === -1) return;
        var row = el('label', { 'class': 'check' });
        var cb = el('input', { type: 'checkbox', value: it.id });
        cb.checked = chosen.indexOf(it.id) !== -1;
        row.appendChild(cb);
        row.appendChild(el('span', {}, it.name + (it.group ? ' (' + it.group + ')' : '')));
        list.appendChild(row);
      });
    }
    function clean(ids) {
      var known = {};
      items.forEach(function (i) { known[i.id] = true; });
      return ids.map(String).filter(function (id, i, a) { return known[id] && a.indexOf(id) === i; });
    }
    function commit(ids) {
      chosen = clean(ids);
      note.textContent = '';
      draw();
      opts.onChange(chosen.slice());
    }
    list.addEventListener('change', function () {
      var shown = {};
      var ticked = [];
      list.querySelectorAll('input').forEach(function (cb) { shown[cb.value] = true; if (cb.checked) ticked.push(cb.value); });
      var top = list.scrollTop;
      commit(chosen.filter(function (id) { return !shown[id]; }).concat(ticked));
      list.scrollTop = top;
    });
    search.addEventListener('input', draw);
    all.addEventListener('click', function () {
      var shown = Array.prototype.map.call(list.querySelectorAll('input'), function (cb) { return cb.value; });
      commit(chosen.concat(shown));
    });
    none.addEventListener('click', function () { if (preset) preset.value = ''; commit([]); });
    function useTyped() {
      var found = [], missing = [];
      typed.value.split(/[,;\n+]|\band\b/i).forEach(function (part) {
        var t = part.trim();
        if (!t) return;
        var id = opts.match(t, items);
        if (id) found.push(id); else missing.push(t);
      });
      if (found.length) commit(found);
      note.textContent = missing.length ? 'Not recognised: ' + missing.join(', ') : '';
    }
    typedBtn.addEventListener('click', useTyped);
    typed.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); useTyped(); } });

    fillPresets();
    draw();
    return {
      setItems: function (list_) { items = list_.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }); chosen = clean(chosen); draw(); },
      set: function (ids) { chosen = clean(ids || []); draw(); return chosen.slice(); },
      select: commit,
      get: function () { return chosen.slice(); },
      label: label
    };
  }

  root.IGDPicker = { create: create, PRESETS: PRESETS };
}(window));
