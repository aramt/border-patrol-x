#!/usr/bin/env node
"use strict";

// Draws the toolbar icons without any image library. The script checks the
// PNG signature in memory and prints sizes. It does not display the files.

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const p = pixel(x, y, size);
      const i = row + 1 + x * 4;
      raw[i] = p[0];
      raw[i + 1] = p[1];
      raw[i + 2] = p[2];
      raw[i + 3] = p[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const file = Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0))
  ]);
  if (file[0] !== 137 || file.toString("ascii", 1, 4) !== "PNG") {
    throw new Error("PNG signature missing");
  }
  return file;
}

function pixel(x, y, size) {
  const nx = (x + 0.5) / size;
  const ny = (y + 0.5) / size;
  const margin = 0.06;
  const radius = 0.22;
  const dx = Math.max(margin + radius - nx, 0, nx - (1 - margin - radius));
  const dy = Math.max(margin + radius - ny, 0, ny - (1 - margin - radius));
  const inside = dx * dx + dy * dy <= radius * radius;
  if (!inside) return [0, 0, 0, 0];

  const circle = Math.hypot(nx - 0.5, ny - 0.38) <= 0.2;
  const funnel = ny > 0.58 && ny < 0.8 && Math.abs(nx - 0.5) < (0.82 - ny) * 0.85;
  const stem = ny >= 0.76 && ny < 0.9 && Math.abs(nx - 0.5) < 0.045;
  if (circle || funnel || stem) return [29, 155, 240, 255];
  return [15, 20, 25, 255];
}

const dir = path.join(__dirname, "..", "icons");
fs.mkdirSync(dir, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const file = png(size, pixel);
  const target = path.join(dir, "icon" + size + ".png");
  fs.writeFileSync(target, file);
  console.log(path.basename(target), file.length, "bytes");
}
