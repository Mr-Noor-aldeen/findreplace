(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var SAMPLE = [
    'company,city,note',
    'Acme Ltd,London,"invoice Acme 2024"',
    'acme labs,London,paid',
    'Beta GmbH,Berlin,acme partner',
    'Gamma,Lisbon,nothing here'
  ].join('\n');

  var state = { rows: null, output: null, fileName: 'data.csv', result: null };

  function toCSV(rows) {
    return '\uFEFF' + rows.map(function (row) {
      return row.map(function (cell) {
        var s = String(cell == null ? '' : cell);
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n') + '\r\n';
  }

  function load(text, name) {
    var rows = FINDREPLACE.parseCsv(text);
    if (!rows.length) { alert('That file is empty.'); return; }
    state.rows = rows;
    if (name) state.fileName = name;
    buildControls();
    $('workspace').classList.remove('hidden');
    $('result').classList.remove('hidden');
    render();
    $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function buildControls() {
    var head = FINDREPLACE.headerNames(state.rows);
    var select = $('column');
    select.innerHTML = '';
    var all = document.createElement('option');
    all.value = 'all';
    all.textContent = 'Every column';
    select.appendChild(all);
    head.forEach(function (name, index) {
      var option = document.createElement('option');
      option.value = String(index);
      option.textContent = name;
      select.appendChild(option);
    });
    select.value = 'all';
  }

  function render() {
    if (!state.rows) return;
    var find = $('find').value;
    if (find === '') {
      var count = Math.max(0, state.rows.length - 1);
      $('summary').innerHTML = 'Type what to look for. The file has <span class="count">' +
        count + '</span> ' + (count === 1 ? 'row' : 'rows') + '.';
      $('changes').innerHTML = '';
      state.output = null;
      $('download').disabled = true;
      return;
    }

    var columnValue = $('column').value;
    var result = FINDREPLACE.findReplace(state.rows, {
      columns: columnValue === 'all' ? 'all' : [Number(columnValue)],
      find: find,
      replace: $('replace').value,
      matchCase: $('match-case').checked,
      wholeCell: $('whole-cell').checked,
      regex: $('regex').checked,
      ignoreMarks: $('ignore-marks').checked
    });

    state.result = result;

    if (result.error) {
      $('summary').innerHTML = '<span class="warn">' + escapeHtml(result.error) + '</span>';
      $('changes').innerHTML = '';
      state.output = null;
      $('download').disabled = true;
      return;
    }

    if (!result.count) {
      $('summary').textContent = 'No cell contains that, so nothing would change.';
      $('changes').innerHTML = '';
      state.output = null;
      $('download').disabled = true;
      return;
    }

    $('summary').innerHTML = '<span class="count">' + result.count + '</span> change' +
      (result.count === 1 ? '' : 's') + ' in <span class="count">' + result.rowsChanged + '</span> row' +
      (result.rowsChanged === 1 ? '' : 's') + '.';

    var limit = Math.min(result.changes.length, 20);
    var html = '';
    for (var i = 0; i < limit; i++) {
      var change = result.changes[i];
      html += '<tr><td class="mono">' + (change.row + 1) + '</td><td>' + escapeHtml(change.columnName) +
        '</td><td class="mono">' + escapeHtml(change.before) + '</td><td class="mono">' +
        escapeHtml(change.after) + '</td></tr>';
    }
    $('changes').innerHTML = '<tr><th>Row</th><th>Column</th><th>Before</th><th>After</th></tr>' + html;
    $('more').textContent = result.changes.length > limit
      ? 'Showing the first ' + limit + ' of ' + result.changes.length + ' changes. The download has all of them.'
      : '';
    state.output = toCSV(result.rows);
    $('download').disabled = false;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Reads a file as text. UTF-8 first, and only when the bytes are not valid UTF-8 does it
  // fall back: Windows-1256 when the high bytes look Arabic, Windows-1252 otherwise.
  // Reads a file as text. The sniffing lives in core.js so it can be tested: UTF-8
  // first, then the UTF-16 byte order marks Excel writes, then the code-page guess.
  function readFileText(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      var result = FINDREPLACE.decodeBytes(new Uint8Array(reader.result));
      done(result.text, result.encoding);
    };
    reader.readAsArrayBuffer(file);
  }

  function showEncoding(encoding) {
    var note = $('encoding-note');
    if (!note) return;
    if (encoding === 'utf-8') {
      note.textContent = '';
      note.classList.add('hidden');
      return;
    }
    note.textContent = 'Read as ' + encoding + '. If the text looks wrong, save the file as CSV UTF-8 and load it again.';
    note.classList.remove('hidden');
  }

  $('drop').addEventListener('click', function () { $('file').click(); });
  $('drop').addEventListener('dragover', function (e) { e.preventDefault(); $('drop').classList.add('hot'); });
  $('drop').addEventListener('dragleave', function () { $('drop').classList.remove('hot'); });
  $('drop').addEventListener('drop', function (e) {
    e.preventDefault();
    $('drop').classList.remove('hot');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      var file = e.dataTransfer.files[0];
      readFileText(file, function (text, encoding) { showEncoding(encoding); load(text, file.name); });
    }
  });
  $('file').addEventListener('change', function () {
    if (!this.files || !this.files[0]) return;
    var file = this.files[0];
    readFileText(file, function (text, encoding) { showEncoding(encoding); load(text, file.name); });
  });
  $('sample').addEventListener('click', function () {
    // The sample shows the page working: the same company written two ways, made consistent.
    $('find').value = 'acme';
    $('replace').value = 'Acme';
    load(SAMPLE, 'sample-companies.csv');
    render();
  });
  $('paste-toggle').addEventListener('click', function () { $('paste-wrap').classList.toggle('hidden'); });
  $('paste-go').addEventListener('click', function () {
    if (!$('paste').value.trim()) return;
    load($('paste').value, 'pasted.csv');
  });

  ['find', 'replace', 'column', 'match-case', 'whole-cell', 'regex'].forEach(function (id) {
    $(id).addEventListener('input', function () { if (state.rows) render(); });
    $(id).addEventListener('change', function () { if (state.rows) render(); });
  });

  $('download').addEventListener('click', function () {
    if (!state.output) return;
    var blob = new Blob([state.output], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = state.fileName.replace(/\.(csv|txt)$/i, '') + '-replaced.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  });

  $('reset').addEventListener('click', function () {
    state.rows = null;
    state.output = null;
    state.result = null;
    $('workspace').classList.add('hidden');
    $('result').classList.add('hidden');
    $('paste').value = '';
    $('file').value = '';
    $('find').value = '';
    $('replace').value = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
