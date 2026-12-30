/**
 * lib/core/sha1.js — SHA-1 of a string's UTF-8 bytes, as hex.
 *
 * Segments without an id are named by a short hash of their content. The names
 * have to match HolonBridge's, which is why it is SHA-1. It protects nothing.
 * The browser's own SHA-1 is asynchronous and only there on secure pages.
 */
export function sha1(text) {
  const bytes = new TextEncoder().encode(text);
  const size = ((bytes.length + 8) >> 6) + 1 << 6;
  const data = new DataView(new ArrayBuffer(size));
  bytes.forEach((b, i) => data.setUint8(i, b));
  data.setUint8(bytes.length, 0x80);
  data.setUint32(size - 8, Math.floor(bytes.length / 2 ** 29));
  data.setUint32(size - 4, bytes.length << 3);

  const rotate = (n, by) => (n << by) | (n >>> (32 - by));
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const w = new Int32Array(80);
  for (let at = 0; at < size; at += 64) {
    for (let i = 0; i < 80; i++) {
      w[i] = i < 16 ? data.getInt32(at + i * 4) : rotate(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999]
        : i < 40 ? [b ^ c ^ d, 0x6ed9eba1]
        : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc]
        : [b ^ c ^ d, 0xca62c1d6];
      const next = (rotate(a, 5) + f + e + k + w[i]) | 0;
      [a, b, c, d, e] = [next, a, rotate(b, 30), c, d];
    }
    [a, b, c, d, e].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
}
