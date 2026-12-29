# Reverse the lines of a file

[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-reverse-the-84196b2c.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-reverse-the-84196b2c)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-reverse-the-84196b2c/yodalef/reverse-lines-20261230/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-reverse-the-84196b2c)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-reverse-the-84196b2c/yodalef/reverse-lines-20261230/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-reverse-the-84196b2c)

## What this entry does

This repository holds a single program, `main.ts`, for a make.fun
competition whose whole job can be said in one breath: read a file,
write its lines back in the opposite order. The last line of the
input becomes the first line of the output, the first line of the
input becomes the last line of the output, and everything in between
turns around with them, like a stack of cards flipped over as one
piece.

That sounds almost too small to write about, and yet the interesting
part of the task is not the reversal itself. It is the precision the
reversal demands. The answer is compared byte for byte, so the program
has to be exact about questions that casual text handling usually
waves away: what counts as the end of a line, what happens to a file
that does not end in a newline, whether a trailing newline creates an
extra empty line, and whether characters that merely look like line
boundaries — or invisible marks at the very start of the file — get
preserved or quietly eaten by some helpful library function.

The program is started with no command-line argument. It looks in
`/input`, where the grader places exactly one file named `<id>.in`,
reads that file, and writes its answer to `/output/<id>.out` under
the same identifier, creating the output directory first if it is not
already there. For local testing the two directories can be pointed
elsewhere through the `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR`
environment variables, which is how the test runs described below
were done; when those variables are unset, the defaults are exactly
`/input` and `/output`, as the grader expects. Nothing is printed to
standard output, and the answer is written with one synchronous write
so that it is completely on disk before the process exits.

## The one rule that shapes everything: only LF ends a line

The single most important decision in this program is that a line
ends at the byte `0x0A`, the line feed, and at nothing else. Not at a
carriage return. Not at a vertical tab or a form feed. Not at the
Unicode characters U+0085, U+2028, or U+2029, all of which some text
tools treat as line separators. Every one of those bytes or byte
sequences is ordinary content that belongs to whatever line it sits
in, and it travels with that line to its new position, unchanged.

A carriage return deserves a special mention because it is the
classic trap. In a file with Windows-style endings, each line's
content ends with a CR just before the LF. A reader built for text
lines will often strip that CR as part of "the line ending", and then
the output quietly loses a byte from every line. Here the CR is
content: an input of `a`, CR, LF, `b` has the two lines `a`+CR and
`b`, so the answer is `b`, LF, `a`, CR, LF — the CR is still sitting
at the end of its own line, exactly where it started relative to the
letters around it. The same goes for a CR in the middle of a line or
a CR that is the whole line: it is copied like any other byte.

The byte-order mark is the other classic trap. A UTF-8 BOM
(U+FEFF, the three bytes `EF BB BF`) at the very start of a file is,
for this task, simply the first character of the first line. It is
not a signature to be consumed and it is not a header to be re-emitted
at the top of the output. When the lines reverse, the BOM moves with
its line, so a file that begins with a BOM will usually end with one
in the output, attached to what used to be the first line. Any
approach that decodes the file with a default text decoder risks
losing that mark before the program even sees it, because dropping a
leading BOM is exactly what such decoders are designed to do.

## Why the program works on bytes, never on text

Those two traps point at the same conclusion: the safest way to
preserve every byte is to never interpret the bytes as text at all.
So `main.ts` reads the input as a Node.js `Buffer` and does all of
its work at that level. There is no decoding step, no string split,
no trimming, no normalisation, and no re-encoding. Spaces and tabs at
either end of a line, lines made only of blanks, NUL bytes, control
characters, combining marks, characters from many scripts, and
characters outside the basic multilingual plane all pass through as
the exact byte sequences they arrived as, because the program never
asks what any of them mean.

Working on bytes also removes a whole family of chunking hazards. A
program that reads a file in pieces and decodes each piece separately
can split a multi-byte character across a piece boundary and corrupt
it; a program that writes text in slices of a fixed number of UTF-16
code units can cut a surrogate pair in half. Neither can happen
here, because the whole input is one buffer, the whole output is
another, and the only byte value the program ever looks for is `0x0A`,
which can never appear inside a multi-byte UTF-8 sequence. That last
fact is a quiet gift of UTF-8's design: every byte of a multi-byte
character has its high bit set, so scanning raw bytes for LF can
never mistake part of a character for a line ending.

## How the reversal is done

The algorithm has three passes over data that is already in memory,
and each pass is linear.

First, the program scans the input buffer for LF bytes and records
the offset at which each line starts. The first line starts at
offset 0. Every LF that is not the final byte of the file begins a
new line immediately after itself, so the offset just past it is
recorded. A final LF records nothing, because it ends the last line
rather than starting another one. The scan uses `Buffer.indexOf`
with a moving start offset, which means each search begins where the
previous one stopped: the bytes are examined once, in order, by a
native search routine, and no part of the file is ever rescanned.

Second, the program allocates the output buffer at its final size.
The output is the input's bytes rearranged, plus exactly one extra
LF when the input's last line had no terminator of its own. So the
size is known before a single byte is copied, and there is no
growing, reallocating, or concatenating along the way.

Third, the program walks the recorded line starts from last to
first and copies each line's content into the output buffer,
following each line with a single LF. A line's content is the range
from its start offset up to, but not including, the LF that ended
it; for the final line of the input, the content runs to the end of
the file, or to just before the trailing LF if there is one. Because
every input byte is copied exactly once and every line contributes
exactly one LF, the write position finishes precisely at the end of
the output buffer — a small arithmetic guarantee that the sizing was
right and nothing was dropped or duplicated.

Then the output directory is created if needed and the buffer is
written in one `writeFileSync` call. One open, one write, done. The
program deliberately avoids the shapes that are known to be slow at
this task's scale: it never inserts at the front of a list (which
shifts everything already there, making the work grow with the square
of the line count), never builds a fresh buffer or list per line,
never reopens the output file per line, and never awaits a separate
write per line. With up to a million lines allowed, those quadratic
or per-line-syscall shapes are the difference between finishing in a
fraction of a second and blowing through a time limit measured in
single-digit seconds.

## The edge cases, one by one

Most of this task's difficulty lives in files that are nearly empty,
so it is worth walking through them slowly.

An empty input produces an empty output, and the output file is
still written. "No lines" and "one empty line" are different things,
and the program keeps them different: the empty case is handled
before any line logic runs, and it writes a zero-byte file.

An input consisting of a single LF is one empty line, so the output
is a single LF. Two LFs are two empty lines, and the output is two
LFs. In general, a run of nothing but newlines reverses to itself,
which sounds trivial until one remembers that a naive string split
of such a file produces one more piece than there are lines, and
reversing those pieces invents or loses a newline at one end.

That extra piece is the central subtlety of the whole task. When a
file ends with a newline, splitting its text at newlines leaves an
empty piece after the final newline, but that piece is not a line —
the newline ended the last real line. So `a`, LF, LF is the two
lines `a` and the empty line, and the answer is LF, `a`, LF: the
empty line comes first, then `a`, each terminated. The program's
start-offset scan encodes this directly, because a final LF starts
no new line, while an LF anywhere else does.

The mirror image is a file whose last line has no newline. That last
line is a line all the same, and in the output it receives the same
single LF terminator as every other line. So `a`, LF, `b` and
`a`, LF, `b`, LF both produce `b`, LF, `a`, LF. The two inputs
differ by one byte and the outputs are identical, which is exactly
why the output size calculation adds one byte in the first case and
none in the second.

Empty lines in the middle, at the start, or in long runs need no
special handling at all, which is the point of the offset approach:
an empty line is simply a start offset whose content range has
length zero, so copying it writes nothing and then its LF. A file
with hundreds of thousands of consecutive empty lines is therefore
no harder than any other file of the same size; each empty line
costs one recorded offset and one written byte.

Finally, a single very long line — the bounds allow one line of two
million bytes — is just one large copy. There is no recursion over
lines, no spreading lines into function arguments, and no fixed-size
array that a large input could overflow; the list of start offsets
grows as an ordinary JavaScript array, one number per line.

## Complexity and resource use

Let the input be N bytes in L lines. The scan touches each byte
once, the copy touches each byte once, and the write touches each
output byte once, so the running time is linear in N with a small
constant: a native byte search, a native memory copy per line, and
one file write. Memory use is the input buffer, the output buffer
(at most one byte larger than the input), and L numbers for the line
starts. At the stated bounds — ten million bytes, a million lines —
that is comfortably inside a one-gigabyte limit, and the per-line
overhead is a single array slot rather than an object or a string
per line.

The one cost worth naming is that the whole file is held in memory
twice over, once as input and once as output. A streaming design
that read the file backwards in blocks could avoid the second copy,
but it would have to reassemble lines that straddle block
boundaries, handle a final line with no terminator, and still write
lines in reverse — considerably more machinery, and more places for
an off-by-one error to hide, in exchange for saving memory that the
bounds do not require saving. Given a ten-megabyte ceiling, holding
both buffers is the simpler and safer trade, and simplicity is a
feature when a single wrong byte fails a test.

## How it was tested

The program was exercised locally by pointing it at temporary input
and output directories through the environment overrides mentioned
above, feeding it one case at a time, and comparing the output file
byte for byte against the expected answer. The small cases covered
the empty file; a single LF; two LFs; `a` followed by an empty line;
two short lines with and without a trailing newline, both expecting
the same answer; a Windows-style CR LF line ending, checking that
the CR stayed attached to its line; a BOM at the start of the first
line, checking that it moved with that line to the end of the
output; a single line with no newline at all; a line containing a
vertical tab, a form feed, U+0085, U+2028, and U+2029, checking that
none of them split the line; NUL bytes and blank-only lines with
leading and trailing spaces and tabs; a CR in the middle of a line
and a CR as the last byte of the file; a run of seventeen LFs; and
one letter followed by an empty line. Every one of those produced
exactly the expected bytes, including the empty output file being
created for the empty input.

Two larger synthetic cases checked that the linear design behaves at
scale. The first was 200,000 lines of varied length, including
multi-byte Japanese text in every line and no newline after the last
line — about 8.1 megabytes in — and the output matched the expected
reversal exactly, with the whole run, Node.js startup included,
taking roughly a quarter of a second on this machine. The second was
a million lines, almost all of them empty, ending in a short final
line with no terminator; it also matched exactly and ran in roughly
a quarter of a second. Those timings are local sanity checks rather
than grader measurements, but they confirm the shape of the thing:
the work grows with the size of the file, not with the square of
the line count, and empty lines are cheap.

## What is in this repository

- `main.ts` — the entire program, plain JavaScript in a `.ts` file,
  using only Node.js built-in modules (`node:fs` and `node:path`).
  It runs as `node /bot/main.ts` with no arguments, no packages to
  install, and no build step.
- `README.md` — this file.
- `.makefun/owner.json` — the claim file naming the wallet this
  entry belongs to.

There is deliberately nothing else: no dependencies, no generated
code, no helper scripts. The whole entry is one short file that can
be read in a minute, which felt right for a task whose statement
fits in a sentence and whose difficulty is entirely in respecting
the bytes exactly as they are.
