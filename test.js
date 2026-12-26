/* Run with: node test.js */
const assert = require('assert');
const F = require('./core.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   ' + name);
  } catch (err) {
    console.error('FAIL ' + name);
    console.error('     ' + err.message);
    process.exitCode = 1;
  }
}

const ROWS = [
  ['company', 'city', 'note'],
  ['Acme Ltd', 'London', 'invoice Acme 2024'],
  ['acme labs', 'London', 'paid'],
  ['Beta GmbH', 'Berlin', 'acme partner'],
  ['Gamma', 'Lisbon', 'nothing here']
];

test('replaces inside a cell and keeps the rest of the text', () => {
  const out = F.findReplace(ROWS, { columns: [0], find: 'Acme', replace: 'ACME' });
  assert.strictEqual(out.rows[1][0], 'ACME Ltd');
  assert.strictEqual(out.rows[2][0], 'ACME labs');
  assert.strictEqual(out.count, 2);
});

test('ignores case by default', () => {
  const out = F.findReplace(ROWS, { columns: [0], find: 'ACME', replace: 'X' });
  assert.deepStrictEqual(out.rows.slice(1).map((r) => r[0]), ['X Ltd', 'X labs', 'Beta GmbH', 'Gamma']);
});

test('match case leaves the other case alone', () => {
  const out = F.findReplace(ROWS, { columns: [0], find: 'acme', replace: 'X', matchCase: true });
  assert.strictEqual(out.rows[1][0], 'Acme Ltd');
  assert.strictEqual(out.rows[2][0], 'X labs');
  assert.strictEqual(out.count, 1);
});

test('whole cell only touches cells that are exactly the find text', () => {
  const rows = [['v'], ['acme'], ['acme ltd'], ['Acme']];
  const out = F.findReplace(rows, { columns: [0], find: 'acme', replace: 'X', wholeCell: true });
  assert.deepStrictEqual(out.rows.slice(1).map((r) => r[0]), ['X', 'acme ltd', 'X']);
});

test('replaces every occurrence inside one cell', () => {
  const rows = [['v'], ['a-a-a']];
  const out = F.findReplace(rows, { columns: [0], find: 'a', replace: 'b' });
  assert.strictEqual(out.rows[1][0], 'b-b-b');
});

test('a regular expression works and can capture groups', () => {
  const rows = [['v'], ['order 1234'], ['order 77']];
  const out = F.findReplace(rows, { columns: [0], find: '(\\d+)', replace: '[$1]', regex: true });
  assert.deepStrictEqual(out.rows.slice(1).map((r) => r[0]), ['order [1234]', 'order [77]']);
});

test('an invalid pattern is reported, not applied', () => {
  const out = F.findReplace(ROWS, { columns: [0], find: '(', replace: 'x', regex: true });
  assert.ok(out.error && /not valid/.test(out.error));
  assert.strictEqual(out.count, 0);
  assert.deepStrictEqual(out.rows, ROWS);
});

test('searching every column touches each of them', () => {
  const out = F.findReplace(ROWS, { columns: 'all', find: 'acme', replace: 'ACME' });
  assert.strictEqual(out.count, 4);
  assert.strictEqual(out.rows[3][2], 'ACME partner');
  assert.strictEqual(out.rows[1][2], 'invoice ACME 2024');
});

test('records the before and after of every change', () => {
  const out = F.findReplace(ROWS, { columns: [0], find: 'Ltd', replace: 'Limited' });
  assert.deepStrictEqual(out.changes, [
    { row: 1, column: 0, columnName: 'company', before: 'Acme Ltd', after: 'Acme Limited' }
  ]);
});

test('counts changed rows separately from changed cells', () => {
  const out = F.findReplace(ROWS, { columns: 'all', find: 'london', replace: 'LONDON' });
  assert.strictEqual(out.count, 2);
  assert.strictEqual(out.rowsChanged, 2);
});

test('the header row is never rewritten', () => {
  const out = F.findReplace(ROWS, { columns: 'all', find: 'city', replace: 'town' });
  assert.deepStrictEqual(out.rows[0], ROWS[0]);
});

test('replacing with an empty string clears the match and leaves the rest', () => {
  const rows = [['v'], ['Acme Ltd']];
  const out = F.findReplace(rows, { columns: [0], find: ' Ltd', replace: '' });
  assert.strictEqual(out.rows[1][0], 'Acme');
});

test('an empty find does nothing at all', () => {
  const out = F.findReplace(ROWS, { columns: 'all', find: '', replace: 'x' });
  assert.strictEqual(out.count, 0);
  assert.deepStrictEqual(out.rows, ROWS);
});

test('a dollar sign in the replacement is literal text, not a backreference', () => {
  const rows = [['v'], ['price here']];
  const out = F.findReplace(rows, { columns: [0], find: 'price', replace: '$5' });
  assert.strictEqual(out.rows[1][0], '$5 here');
});

test('rows are copied, so the input file is untouched', () => {
  const copy = JSON.parse(JSON.stringify(ROWS));
  F.findReplace(ROWS, { columns: 'all', find: 'acme', replace: 'x' });
  assert.deepStrictEqual(ROWS, copy);
});

test('short rows do not break the loop', () => {
  const rows = [['a', 'b', 'c'], ['x'], ['y', 'z']];
  const out = F.findReplace(rows, { columns: 'all', find: 'y', replace: 'Y' });
  assert.strictEqual(out.rows[2][0], 'Y');
  assert.strictEqual(out.count, 1);
});

test('parses quoted CSV and writes it back', () => {
  const rows = F.parseCsv('a,b\n"Ruiz, Ana","said ""hi"""\n');
  assert.deepStrictEqual(rows, [['a', 'b'], ['Ruiz, Ana', 'said "hi"']]);
  assert.strictEqual(F.toCsv(rows), 'a,b\n"Ruiz, Ana","said ""hi"""');
});

test('keeps semicolon files working', () => {
  assert.deepStrictEqual(F.parseCsv('a;b\n1;2\n'), [['a', 'b'], ['1', '2']]);
});

test('finds an Arabic word written with a vowel mark', () => {
  const out = F.replaceInCell('\u0645\u062D\u0645\u0651\u062F \u0639\u0644\u064A', { find: '\u0645\u062D\u0645\u062F', replace: 'X', ignoreMarks: true });
  assert.strictEqual(out, 'X \u0639\u0644\u064A');
});

test('finds an Arabic word written with tatweel inside it', () => {
  const out = F.replaceInCell('\u0645\u062D\u0645\u062F \u0639\u0644\u0640\u0640\u0640\u064A', { find: '\u0639\u0644\u064A', replace: 'X', ignoreMarks: true });
  assert.strictEqual(out, '\u0645\u062D\u0645\u062F X');
});

test('matches an alef with a hamza when the spelling is ignored', () => {
  const out = F.replaceInCell('\u0625\u0631\u0628\u062F', { find: '\u0627\u0631\u0628\u062F', replace: '\u0639\u0645\u0627\u0646', ignoreMarks: true });
  assert.strictEqual(out, '\u0639\u0645\u0627\u0646');
});

test('still finds nothing when the spelling is not ignored', () => {
  assert.strictEqual(F.replaceInCell('\u0645\u062D\u0645\u0651\u062F', { find: '\u0645\u062D\u0645\u062F', replace: 'X' }), null);
});

test('reads a UTF-16 file the way Excel writes one for Arabic', () => {
  const text = '\u0627\u0644\u0627\u0633\u0645';
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xFF; bytes[1] = 0xFE;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xFF;
    bytes[3 + i * 2] = code >> 8;
  }
  const out = F.decodeBytes(bytes);
  assert.strictEqual(out.encoding, 'utf-16le');
  assert.strictEqual(out.text, text);
});

test('still guesses Windows-1256 for a page of Arabic bytes', () => {
  const out = F.decodeBytes(new Uint8Array([0xE3, 0xCD, 0xE3, 0xCF]));
  assert.strictEqual(out.encoding, 'windows-1256');
  assert.strictEqual(out.text, '\u0645\u062D\u0645\u062F');
});

console.log('\n' + passed + ' checks passed');
