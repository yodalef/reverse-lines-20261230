// Reverse the lines of a file, byte for byte.
//
// Only the byte 0x0A (LF) ends a line.  Everything else -- CR, a UTF-8
// byte-order mark, vertical tab, form feed, NUL, the UTF-8 encodings of
// U+0085 / U+2028 / U+2029, spaces, tabs, combining marks, astral
// characters -- is ordinary line content and is copied through untouched.
//
// That is why this program never decodes the input as text.  Decoding
// would put a normalising layer between the input bytes and the output
// bytes: a decoder may drop a leading BOM, a string split may treat
// other characters as line boundaries, and re-encoding could change
// bytes that were never meant to be interpreted.  Working on the raw
// Buffer sidesteps every one of those hazards, and it is also fast:
// finding LF bytes with Buffer.indexOf is a native scan, and copying
// each line once into a single pre-sized output Buffer is linear work.

const fs = require("node:fs");
const path = require("node:path");

// The grader mounts the case at /input and /output.  The environment
// overrides exist only so the same program can be exercised against
// temporary directories during local testing; when they are unset the
// defaults are exactly the grader's directories.
const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// /input holds exactly one file, named <id>.in.  Pick it by suffix so
// that a stray non-input entry could never be mistaken for the case,
// and sort so the choice is deterministic if the unexpected happens.
const entries = fs.readdirSync(inputDir).sort();
let inputName = null;
for (const name of entries) {
  if (name.endsWith(".in")) {
    inputName = name;
    break;
  }
}
if (inputName === null) {
  // No *.in file: fall back to the sole entry rather than failing, and
  // only give up when there is nothing to read at all.
  if (entries.length === 0) {
    throw new Error("no input file found in " + inputDir);
  }
  inputName = entries[0];
}
const id = inputName.endsWith(".in")
  ? inputName.slice(0, inputName.length - 3)
  : inputName;

const data = fs.readFileSync(path.join(inputDir, inputName));
const length = data.length;

let output;
if (length === 0) {
  // An empty input is an empty output, but the file must still exist.
  output = Buffer.alloc(0);
} else {
  // Collect the offset at which each line starts.  The first line
  // starts at 0.  Every LF that is not the final byte starts another
  // line right after it; a final LF merely ends the last line and does
  // not begin an extra empty one.  Buffer.indexOf with a start offset
  // keeps this a single forward scan over the bytes, so a million
  // lines cost a million native searches over disjoint ranges, never
  // a rescan.
  const starts = [0];
  let searchFrom = 0;
  for (;;) {
    const lf = data.indexOf(10, searchFrom);
    if (lf === -1) break;
    if (lf + 1 < length) starts.push(lf + 1);
    searchFrom = lf + 1;
  }

  // The output is the input rearranged, plus one LF when the input's
  // last line had no terminator of its own.  Every line is written
  // followed by exactly one LF, including the last one written.
  const endsWithLf = data[length - 1] === 10;
  // allocUnsafe is safe here: the loop below overwrites every byte of
  // this buffer, either with copied line content or with an LF.
  output = Buffer.allocUnsafe(length + (endsWithLf ? 0 : 1));

  // Copy the lines back to front into the one output buffer.  For a
  // line that is not the last in the input, its content ends just
  // before the LF that precedes the next line's start.  For the final
  // input line, the content ends at the end of the file, or just
  // before the trailing LF when there is one.  Each byte is copied
  // exactly once and each line contributes exactly one LF, so the
  // write position lands precisely on the end of the buffer.
  let pos = 0;
  for (let i = starts.length - 1; i >= 0; i--) {
    const start = starts[i];
    let end;
    if (i + 1 < starts.length) {
      end = starts[i + 1] - 1;
    } else {
      end = endsWithLf ? length - 1 : length;
    }
    if (end > start) {
      data.copy(output, pos, start, end);
      pos += end - start;
    }
    output[pos] = 10;
    pos += 1;
  }
}

// Make sure the destination directory exists, then write the whole
// answer in one synchronous call so it is fully on disk before the
// program exits.
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, id + ".out"), output);
