/* Find and replace inside a column, with a record of every change it would make. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FINDREPLACE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function parseCsv(text) {
    var source = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var firstLine = source.split(/\r?\n/)[0] || '';
    var delimiter = ',';
    var best = 0;
    [',', ';', '\t'].forEach(function (candidate) {
      var count = firstLine.split(candidate).length - 1;
      if (count > best) { best = count; delimiter = candidate; }
    });

    var rows = [], row = [], field = '', inQuotes = false, i = 0;
    while (i < source.length) {
      var ch = source[i];
      if (inQuotes) {
        if (ch === '"') {
          if (source[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"' && field === '') { inQuotes = true; i++; continue; }
      if (ch === delimiter) { row.push(field); field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += ch; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) {
      return r.length > 1 || (r.length === 1 && String(r[0]).trim() !== '');
    });
  }

  function toCsv(rows) {
    return rows.map(function (row) {
      return row.map(function (cell) {
        var text = cell == null ? '' : String(cell);
        return /[",\n\r]/.test(text) || /^\s|\s$/.test(text)
          ? '"' + text.replace(/"/g, '""') + '"'
          : text;
      }).join(',');
    }).join('\n');
  }

  function headerNames(rows) {
    return (rows && rows[0] ? rows[0] : []).map(function (name, i) {
      return String(name == null || name === '' ? 'column ' + (i + 1) : name);
    });
  }

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Applies one replacement to one cell. Returns the new text, or null when nothing changed.
  // Arabic is written with optional marks, a stretching character and three ways of writing
  // an alef, and a file almost never spells a word the same way twice. Folding lets a search
  // find the word anyway; the map keeps every folded character pointing at the character it
  // came from, so the replacement still lands on the original text and nothing is rewritten.
  function foldArabic(text) {
    var out = [], map = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === '\u0640' || (ch >= '\u064B' && ch <= '\u0652') || ch === '\u0670') continue;
      if (ch === '\u0623' || ch === '\u0625' || ch === '\u0622' || ch === '\u0671') ch = '\u0627';
      else if (ch === '\u0649') ch = '\u064A';
      else if (ch === '\u0629') ch = '\u0647';
      out.push(ch);
      map.push(i);
    }
    return { norm: out.join(''), map: map };
  }

  function replaceInCell(cell, options) {
    var text = cell == null ? '' : String(cell);
    var find = options.find == null ? '' : String(options.find);
    if (find === '') return null;
    var replace = options.replace == null ? '' : String(options.replace);
    var flags = 'g' + (options.matchCase ? '' : 'i');

    if (options.regex) {
      var pattern;
      try {
        pattern = new RegExp(find, flags);
      } catch (err) {
        return { error: 'That pattern is not valid: ' + err.message };
      }
      if (options.wholeCell) pattern = new RegExp('^(?:' + find + ')$', flags);
      var result = text.replace(pattern, replace);
      return result === text ? null : result;
    }

    if (options.ignoreMarks) {
      var foldedNeedle = foldArabic(find).norm;
      if (foldedNeedle === '') return null;
      var hay = foldArabic(text);
      var hayNorm = options.matchCase ? hay.norm : hay.norm.toLowerCase();
      var needle = options.matchCase ? foldedNeedle : foldedNeedle.toLowerCase();
      if (options.wholeCell) {
        return hayNorm === needle ? replace : null;
      }
      var at = hayNorm.indexOf(needle);
      if (at === -1) return null;
      var pieces = [], last = 0;
      while (at !== -1) {
        var from = hay.map[at];
        var to = hay.map[at + needle.length - 1] + 1;
        pieces.push(text.slice(last, from), replace);
        last = to;
        at = hayNorm.indexOf(needle, at + needle.length);
      }
      pieces.push(text.slice(last));
      var rebuilt = pieces.join('');
      return rebuilt === text ? null : rebuilt;
    }

    if (options.wholeCell) {
      var same = options.matchCase ? text === find : text.toLowerCase() === find.toLowerCase();
      return same ? replace : null;
    }

    var haystack = options.matchCase ? text : text.toLowerCase();
    var needle = options.matchCase ? find : find.toLowerCase();
    if (haystack.indexOf(needle) === -1) return null;
    return text.split(new RegExp(escapeRegExp(find), flags)).join(replace);
  }

  // columns: array of indexes, or 'all'. Returns the new rows plus one record per changed cell.
  function findReplace(rows, options) {
    options = options || {};
    var head = headerNames(rows);
    var columns = options.columns === 'all' || options.columns === undefined
      ? head.map(function (name, index) { return index; })
      : options.columns.map(Number);
    var changes = [];
    var out = [rows[0] || []];
    var error = null;

    for (var r = 1; r < rows.length; r++) {
      var source = rows[r];
      var row = source.slice();
      for (var c = 0; c < columns.length; c++) {
        var column = columns[c];
        var before = source[column] == null ? '' : String(source[column]);
        var after = replaceInCell(before, options);
        if (after && after.error) { error = after.error; after = null; }
        if (after === null || after === undefined || after === before) continue;
        changes.push({
          row: r,
          column: column,
          columnName: head[column],
          before: before,
          after: after
        });
        row[column] = after;
      }
      out.push(row);
    }

    if (error) {
      return { rows: rows.slice(), changes: [], count: 0, rowsChanged: 0, error: error };
    }

    var touched = {};
    changes.forEach(function (change) { touched[change.row] = true; });

    return {
      rows: out,
      changes: changes,
      count: changes.length,
      rowsChanged: Object.keys(touched).length,
      error: null
    };
  }

    // Reading the bytes of a file the person dropped in. UTF-8 first, then the two byte order
  // marks that mean UTF-16 - which is what Excel's "Unicode Text" export writes, and the export
  // Arabic speakers reach for because it is the one that keeps Arabic intact. Without this the
  // UTF-16 file falls through to the code-page guess and every character arrives as garbage.
  // Scores a decoding: Arabic letters and ordinary printable text count in its favour,
  // control characters and replacement characters count hard against it.
  function badness(text) {
    var bad = 0, good = 0, n = text.length;
    for (var i = 0; i < n; i++) {
      var c = text.charCodeAt(i);
      if (c === 0 || (c < 0x20 && c !== 9 && c !== 10 && c !== 13) || c === 0xFFFD) { bad++; continue; }
      if (c < 0x7F) { good++; continue; }
      if ((c >= 0x0600 && c <= 0x06FF) || (c >= 0xFB50 && c <= 0xFEFF)) { good += 2; continue; }
      if ((c >= 0x00A0 && c <= 0x024F) || (c >= 0x2000 && c <= 0x206F) || (c >= 0x0600 && c <= 0x065F)) { good++; continue; }
      if (c === 0x20AC || c === 0x2018 || c === 0x2019 || c === 0x201C || c === 0x201D || c === 0x2013 || c === 0x2014) { good++; continue; }
      // Anything else - CJK, Hangul, private use, symbols - is what a single-byte Arabic file
      // turns into when it is read as UTF-16, so it counts against the reading.
      bad += 2;
    }
    return { bad: bad, score: good - bad * 4 };
  }

  function decodeBytes(bytes) {
    var b = bytes || new Uint8Array(0);
    if (!b.length) return { text: '', encoding: 'utf-8' };
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) {
      return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), encoding: 'utf-16le' };
    }
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) {
      return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), encoding: 'utf-16be' };
    }
    // No byte order mark. Excel and several ERP exports write UTF-16 without one, and an
    // Arabic file in that shape is mostly ASCII bytes in the low position plus 0x06 in the
    // high one, so a NUL count alone does not catch it and UTF-8 "succeeds" on the noise.
    // Decode every plausible way and keep the one with the fewest control characters.
    var evenNul = 0, oddNul = 0, pairs = 0;
    for (var i = 0; i + 1 < b.length; i += 2) {
      pairs++;
      if (b[i] === 0) evenNul++;
      if (b[i + 1] === 0) oddNul++;
    }
    if (pairs > 4 && oddNul > pairs * 0.6) return { text: new TextDecoder('utf-16le').decode(b), encoding: 'utf-16le' };
    if (pairs > 4 && evenNul > pairs * 0.6) return { text: new TextDecoder('utf-16be').decode(b), encoding: 'utf-16be' };

    var candidates = [];
    if (pairs > 4 && b.length % 2 === 0) {
      try {
        var le = new TextDecoder('utf-16le').decode(b);
        var sl = badness(le);
        candidates.push({ encoding: 'utf-16le', text: le, bad: sl.bad, score: sl.score });
      } catch (error) { /* ignore */ }
      try {
        var be = new TextDecoder('utf-16be').decode(b);
        var sb = badness(be);
        candidates.push({ encoding: 'utf-16be', text: be, bad: sb.bad, score: sb.score });
      } catch (error) { /* ignore */ }
    }
    var utf8 = null;
    try {
      var u = new TextDecoder('utf-8', { fatal: true }).decode(b);
      var su = badness(u);
      utf8 = { encoding: 'utf-8', text: u, bad: su.bad, score: su.score };
    } catch (error) { /* not UTF-8 */ }
    if (utf8) candidates.push(utf8);

    if (candidates.length) {
      var best = candidates[0];
      for (var k = 1; k < candidates.length; k++) {
        // A UTF-16 reading wins only if it scores strictly better, so ordinary UTF-8 text
        // that happens to be even-length is never pulled into UTF-16 by a tie.
        if (candidates[k].score > best.score) best = candidates[k];
      }
      if (best.bad === 0 || best.encoding === 'utf-8') return { text: best.text, encoding: best.encoding };
      // every reading has control characters: fall through to the legacy single-byte path
    }
    var high = 0, run = 0, longestRun = 0;
    for (var j = 0; j < b.length; j++) {
      if (b[j] < 0x80) { run = 0; continue; }
      high++;
      run++;
      if (run > longestRun) longestRun = run;
    }
    var encoding = high && longestRun >= 2 ? 'windows-1256' : 'windows-1252';
    return { text: new TextDecoder(encoding).decode(b), encoding: encoding };
  }

return {
    parseCsv: parseCsv,
    toCsv: toCsv,
    headerNames: headerNames,
    replaceInCell: replaceInCell,
    findReplace: findReplace,
    decodeBytes: decodeBytes
  };
});
