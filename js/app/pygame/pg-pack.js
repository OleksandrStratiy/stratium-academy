window.App = window.App || {};

/**
 * pg-pack.js — «Забрати гру»: робить файл, який запускається на комп’ютері.
 * Без картинок і звуків це один main.py, з ними — zip із потрібними файлами.
 * Тут само живуть звуки гри: їх рахує формула, тож окремих файлів на сайті немає.
 */
window.App.pgPack = (function () {
  "use strict";

  const RATE = 22050;
  const tone = (len, freq, vol = .35) => { const n = Math.round(len * RATE), out = new Float32Array(n); let ph = 0; for (let i = 0; i < n; i++) { const t = i / n; ph += freq(t) / RATE; out[i] = Math.sign(Math.sin(ph * 2 * Math.PI)) * vol * (1 - t); } return out; };
  const join = (...a) => { const out = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let k = 0; a.forEach((x) => { out.set(x, k); k += x.length; }); return out; };
  const WAVES = {
    coin: () => join(tone(.07, () => 988), tone(.22, () => 1319)),
    jump: () => tone(.2, (t) => 260 + t * 420),
    win: () => join(...[523, 659, 784].map((f) => tone(.1, () => f)), tone(.32, () => 1047)),
    boom: () => { const n = Math.round(.5 * RATE), out = new Float32Array(n); let v = 0, r = 1; for (let i = 0; i < n; i++) { if (i % 7 === 0) { r = (r * 16807) % 2147483647; v = r / 1073741824 - 1; } out[i] = v * .5 * (1 - i / n) ** 2; } return out; }
  };
  let audio = null; const cache = {};
  function sound(name, volume = 1) {
    try {
      audio = audio || new AudioContext(); const data = cache[name] = cache[name] || WAVES[name](), buf = audio.createBuffer(1, data.length, RATE), src = audio.createBufferSource(), gain = audio.createGain();
      buf.copyToChannel(data, 0); src.buffer = buf; gain.gain.value = volume * .5; src.connect(gain).connect(audio.destination); src.start();
    } catch { /* без звуку теж можна грати */ }
  }
  function wav(name) {
    const d = WAVES[name](), b = new DataView(new ArrayBuffer(44 + d.length * 2)), put = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
    put(0, "RIFF"); b.setUint32(4, 36 + d.length * 2, true); put(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true); b.setUint32(28, RATE * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); put(36, "data"); b.setUint32(40, d.length * 2, true);
    d.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    return new Uint8Array(b.buffer);
  }

  // ---------- zip без стискання ----------
  const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (d) => { let c = ~0; for (const x of d) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), body = [], dir = []; let at = 0;
    for (const [name, data] of files) {
      const n = enc.encode(name), head = (sig, extra) => { const v = new DataView(new ArrayBuffer(extra)); v.setUint32(0, sig, true); return v; }, sum = crc(data);
      const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, 0, true); v.setUint16(o + 8, 0x5a21, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, n.length, true); };
      const a = head(0x04034b50, 30); common(a, 4); const c = head(0x02014b50, 46); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, at, true);
      body.push(a, n, data); dir.push(c, n); at += 30 + n.length + data.length;
    }
    const size = dir.reduce((s, x) => s + x.byteLength, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
    return new Blob([...body, ...dir, end], { type: "application/zip" });
  }

  /**
   * Код для комп’ютера: малюнок без циклу там одразу закрився б, тож просимо вікно почекати
   * @param {string} code
   * @param {boolean} [zipped] поруч лежать картинки й звуки
   */
  function forPc(code, zipped = false) {
    const text = String(code).replace(/\s+$/, "") + "\n", loop = /^\s*while\b/m.test(text);
    const steps = [zipped && "Розпакуй увесь архів: картинки й звуки мають лежати поруч із цим файлом.", "Один раз встанови pygame. У Thonny: Tools → Manage packages → pygame-ce.\n#    В інших редакторах — команда  pip install pygame-ce", "Відкрий цей файл і натисни F5."].filter(Boolean);
    return `# Як запустити на комп’ютері:\n${steps.map((s, i) => `# ${i + 1}. ${s}`).join("\n")}\n\n` + text
      + (loop ? "" : "\n# Вікно чекає, доки його закриють хрестиком\nwhile pygame.event.wait().type != pygame.QUIT:\n    pass\npygame.quit()\n");
  }

  /** @returns {Promise<{name:string, blob:Blob}>} */
  async function pack(code, title = "гра") {
    const used = (list, ext) => list.filter((n) => new RegExp(`["']${n}\\.${ext}["']`).test(code)), pics = used(window.App.pg.SPRITES, "png"), waves = used(window.App.pg.SOUNDS, "wav");
    const base = title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "_") || "гра", zipped = pics.length + waves.length > 0, py = forPc(code, zipped);
    if (!zipped) return { name: `${base}.py`, blob: new Blob([py], { type: "text/x-python" }) };
    const files = [["main.py", new TextEncoder().encode(py)]];
    for (const p of pics) files.push([`${p}.png`, new Uint8Array(await (await fetch(`img/pygame/${p}.png`)).arrayBuffer())]);
    waves.forEach((w) => files.push([`${w}.wav`, wav(w)]));
    return { name: `${base}.zip`, blob: zip(files) };
  }

  function download(name, blob) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  return { sound, pack, download, forPc, wav, zip };
})();
