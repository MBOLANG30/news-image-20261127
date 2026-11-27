// news-image-20261127: copies the bundled front-page image to /output/entry.png.
//
// The image sums up the world's news of Friday 27 November 2026:
// Middle East escalation, the EU summit's Ukraine-loan deadlock, the
// Thanksgiving nor'easter, the Bangkok refinery blaze, Kim's nuclear vow
// and the DR Congo Ebola outbreak, plus a footer ticker (chess, Cairo,
// Israel). No network, no randomness: the same bytes every run.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 1048576;
const MAX_DIMENSION = 1024;

function fail(message) {
  throw new Error(`news-image-20261127: ${message}`);
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

// Read width/height from a PNG IHDR chunk or a JPEG SOF segment.
// Returns null when the format is neither.
function dimensions(bytes) {
  // PNG: 8-byte signature, then IHDR with width/height as big-endian u32.
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a &&
    bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52
  ) {
    return { format: 'PNG', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  // JPEG: SOI marker, then segments until a Start Of Frame marker.
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) fail('corrupt JPEG: expected segment marker');
      const marker = bytes[offset + 1];
      if (marker === 0xd9) break; // EOI before any frame: not a whole image
      const length = bytes.readUInt16BE(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length) fail('corrupt JPEG: bad segment length');
      // SOF0..SOF15 except DHT (0xC4), JPG (0xC8) and DAC (0xCC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { format: 'JPEG', width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
      }
      offset += 2 + length;
    }
    return null;
  }
  return null;
}

const source = new URL('./entry.png', import.meta.url);
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const target = join(outDir, 'entry.png');

if (!existsSync(source)) fail('bundled entry.png is missing');
const bytes = readFileSync(source);
if (bytes.length === 0) fail('bundled entry.png is empty');
if (bytes.length > MAX_BYTES) fail(`bundled entry.png is ${bytes.length} bytes, over the 1 MiB gate`);

const info = dimensions(bytes);
if (info === null) fail('bundled entry.png is neither a whole PNG nor a whole JPEG');
if (info.format === 'JPEG') {
  // A whole JPEG runs through to its end marker; refuse a truncated file.
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
    fail('bundled entry.png is a truncated JPEG: no EOI marker at the end');
  }
}
if (info.format === 'PNG') {
  // A whole PNG ends with its IEND chunk (12 bytes: length 0, "IEND", CRC).
  if (
    bytes.length < 12 ||
    bytes[bytes.length - 12] !== 0x00 || bytes[bytes.length - 11] !== 0x00 ||
    bytes[bytes.length - 10] !== 0x00 || bytes[bytes.length - 9] !== 0x00 ||
    bytes[bytes.length - 8] !== 0x49 || bytes[bytes.length - 7] !== 0x45 ||
    bytes[bytes.length - 6] !== 0x4e || bytes[bytes.length - 5] !== 0x44
  ) {
    fail('bundled entry.png is a truncated PNG: no IEND chunk at the end');
  }
}
if (info.width === 0 || info.height === 0) fail('bundled entry.png has a zero dimension');
if (info.width > MAX_DIMENSION || info.height > MAX_DIMENSION) {
  fail(`bundled entry.png is ${info.width}x${info.height}, over the 1024x1024 gate`);
}

// Create the output folder if needed; never delete it or its contents.
mkdirSync(outDir, { recursive: true });
writeFileSync(target, bytes);

// Verify the copy: same size, same bytes, same hash as the bundled image.
const written = readFileSync(target);
if (written.length !== bytes.length) fail('written entry.png has the wrong size');
if (!written.equals(bytes)) fail('written entry.png differs from the bundled image');
if (sha256(written) !== sha256(bytes)) fail('written entry.png hash mismatch');
if (statSync(target).size !== bytes.length) fail('written entry.png stat size mismatch');

console.log(`news-image-20261127: wrote ${target} (${info.format} ${info.width}x${info.height}, ${bytes.length} bytes, sha256 ${sha256(bytes)})`);
