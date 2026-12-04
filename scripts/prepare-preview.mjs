import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';

// Convert the original indexed PNG to ordinary 8-bit RGB for preview crawlers.
const src = readFileSync(new URL('../public/social-preview.png', import.meta.url));
let header, palette;
const compressed = [];
for (let pos = 8; pos < src.length;) {
  const len = src.readUInt32BE(pos);
  const tag = src.toString('ascii', pos + 4, pos + 8);
  const data = src.subarray(pos + 8, pos + 8 + len);
  if (tag === 'IHDR') header = Buffer.from(data);
  if (tag === 'PLTE') palette = data;
  if (tag === 'IDAT') compressed.push(data);
  pos += len + 12;
}
if (!header || !palette || header[8] !== 4 || header[9] !== 3 || header[12] !== 0) {
  throw new Error('Unexpected source preview PNG format');
}
const width = header.readUInt32BE(0), height = header.readUInt32BE(4);
const stride = Math.ceil(width / 2);
const input = inflateSync(Buffer.concat(compressed));
if (input.length !== (stride + 1) * height) throw new Error('Invalid preview PNG data');
const out = Buffer.alloc((width * 3 + 1) * height);
let prev = Buffer.alloc(stride);
const paeth = (a,b,c) => {
  const p = a+b-c, x = Math.abs(p-a), y = Math.abs(p-b), z = Math.abs(p-c);
  return x <= y && x <= z ? a : y <= z ? b : c;
};
for (let y = 0; y < height; y++) {
  const offset = y * (stride + 1), filter = input[offset];
  const row = Buffer.alloc(stride);
  for (let x = 0; x < stride; x++) {
    const a = x ? row[x-1] : 0, b = prev[x], c = x ? prev[x-1] : 0;
    const predictor = [0, a, b, Math.floor((a+b)/2), paeth(a,b,c)][filter];
    if (predictor === undefined) throw new Error('Invalid PNG filter');
    row[x] = (input[offset+1+x] + predictor) & 255;
  }
  const start = y * (width*3+1);
  for (let x = 0; x < width; x++) {
    const index = (x % 2 ? row[x>>1] & 15 : row[x>>1] >> 4) * 3;
    palette.copy(out, start+1+x*3, index, index+3);
  }
  prev = row;
}
function chunk(type, data) {
  const payload = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let j=0;j<8;j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const len = Buffer.alloc(4), tail = Buffer.alloc(4);
  len.writeUInt32BE(data.length); tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([len,payload,tail]);
}
header[8] = 8; header[9] = 2;
const result = Buffer.concat([src.subarray(0,8),chunk('IHDR',header),chunk('IDAT',deflateSync(out,{level:9})),chunk('IEND',Buffer.alloc(0))]);
writeFileSync(new URL('../public/messenger-preview-v2.png',import.meta.url),result);
console.log('Social preview RGB PNG:',width,height,result.length,'bytes');
