# Find and replace in a CSV

> Part of a set of small tools for spreadsheet files: https://mr-noor-aldeen.github.io/csv-tools/

Find and replace in a spreadsheet is the operation that quietly ruins a file, because it runs over every cell without telling you what it touched. Rename a company and the same word inside a note field changes too; match case by accident and half the rows are missed.

https://mr-noor-aldeen.github.io/findreplace/

## What it does

- Pick one column, or every column.
- Find text, replace text.
- Match upper and lower case exactly, or ignore it (the default).
- Replace only cells that are exactly the find text, or every occurrence inside a cell.
- Treat the find text as a regular expression, with `$1` for captured groups.
- Every change is listed before you download: row number, column name, what it said, what it will say.
- The header row is never rewritten, and the file you loaded is never modified in place.

## The honest details

Plain text replacement is literal: the find text is escaped, so `.` matches a dot and `$5` stays `$5`. Regular expression mode is the one that treats `$1` as a backreference and `.` as any character. A pattern that does not compile is reported and nothing is applied.

Replacing with an empty string deletes the match and leaves the rest of the cell, so `Acme Ltd` with ` Ltd` replaced by nothing becomes `Acme`.

## Runs offline

One page, two scripts, no dependencies, no network calls. Open `index.html` from disk and it works.

## Checks

```
node test.js
```

Twenty-four checks: replacement inside a cell, case folding on and off, whole-cell mode, every occurrence in one cell, regex with a capture group, an invalid pattern reported and not applied, every-column mode, the before-and-after record, the changed-row count, the header left alone, replacing with nothing, an empty find doing nothing, a literal dollar sign, the input file untouched, short rows, and CSV quoting in and out, plus Arabic matching that ignores the vowel marks, the tatweel and the spelling of alef, ya and ta marbuta when the box is ticked.
