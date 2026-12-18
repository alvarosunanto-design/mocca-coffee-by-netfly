/* Self-contained QR Code SVG generator (ISO/IEC 18004, Byte Mode, ECL M, Versions 1-10) */
(function (global) {
  'use strict';

  // Version tables for Error Correction Level M:
  // [version, size, totalDataCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCwGroup1, numBlocksGroup2, dataCwGroup2, alignmentCoords]
  const VERSION_TABLE_M = [
    null,
    [1, 21, 16, 10, 1, 16, 0, 0, []],
    [2, 25, 28, 16, 1, 28, 0, 0, [6, 18]],
    [3, 29, 44, 26, 1, 44, 0, 0, [6, 22]],
    [4, 33, 64, 18, 2, 32, 0, 0, [6, 26]],
    [5, 37, 86, 24, 2, 43, 0, 0, [6, 30]],
    [6, 41, 108, 16, 4, 27, 0, 0, [6, 34]],
    [7, 45, 124, 18, 4, 31, 0, 0, [6, 22, 38]],
    [8, 49, 154, 22, 2, 38, 2, 39, [6, 24, 42]],
    [9, 53, 182, 22, 3, 36, 2, 37, [6, 26, 46]],
    [10, 57, 216, 26, 4, 43, 1, 44, [6, 28, 50]]
  ];

  // GF(256) log/exp tables with primitive polynomial 0x11D
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = data.slice();
    for (let i = 0; i < ecCount; i++) res.push(0);
    for (let i = 0; i < data.length; i++) {
      const factor = res[i];
      if (factor !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], factor);
        }
      }
    }
    return res.slice(data.length);
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 128) out.push(c);
      else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
      else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
  }

  function encodeData(bytes) {
    let spec = null;
    for (let v = 1; v < VERSION_TABLE_M.length; v++) {
      const entry = VERSION_TABLE_M[v];
      const charCountBits = v <= 9 ? 8 : 16;
      const neededBits = 4 + charCountBits + bytes.length * 8;
      if (neededBits <= entry[2] * 8) {
        spec = entry;
        break;
      }
    }
    if (!spec) throw new Error('Data terlalu panjang untuk QR Code');

    const [version, size, totalDataCw, ecPerBlock, b1, d1, b2, d2, alignCoords] = spec;
    const bits = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >> i) & 1);
      }
    }

    // Mode indicator: Byte (0100)
    pushBits(0b0100, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = totalDataCw * 8;
    const terminatorLen = Math.min(4, maxBits - bits.length);
    pushBits(0, terminatorLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }

    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (codewords.length < totalDataCw) {
      codewords.push(padBytes[padIdx % 2]);
      padIdx++;
    }

    // Split into blocks & compute ECC
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < b1; i++) {
      const blk = codewords.slice(offset, offset + d1);
      offset += d1;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
    }
    for (let i = 0; i < b2; i++) {
      const blk = codewords.slice(offset, offset + d2);
      offset += d2;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
    }

    const interleaved = [];
    const maxDataLen = Math.max(d1, d2);
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) {
        if (i < blk.length) interleaved.push(blk[i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const ec of ecBlocks) {
        interleaved.push(ec[i]);
      }
    }

    return { version, size, alignCoords, codewords: interleaved };
  }

  function createMatrix(size) {
    const modules = Array.from({ length: size }, () => new Int8Array(size));
    const isFunction = Array.from({ length: size }, () => new Uint8Array(size));
    return { size, modules, isFunction };
  }

  function setFunctionModule(mat, r, c, val) {
    mat.modules[r][c] = val ? 1 : 0;
    mat.isFunction[r][c] = 1;
  }

  function drawFinderPattern(mat, r0, c0) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= mat.size || c < 0 || c >= mat.size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunctionModule(mat, r, c, inOuter && (isBorder || isCenter));
      }
    }
  }

  function drawAlignmentPattern(mat, r0, c0) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        setFunctionModule(mat, r0 + dr, c0 + dc, dist !== 1);
      }
    }
  }

  function drawFunctionPatterns(mat, version, alignCoords) {
    const s = mat.size;
    drawFinderPattern(mat, 0, 0);
    drawFinderPattern(mat, 0, s - 7);
    drawFinderPattern(mat, s - 7, 0);

    // Timing patterns
    for (let i = 8; i < s - 8; i++) {
      setFunctionModule(mat, 6, i, i % 2 === 0);
      setFunctionModule(mat, i, 6, i % 2 === 0);
    }

    // Alignment patterns
    for (let i = 0; i < alignCoords.length; i++) {
      for (let j = 0; j < alignCoords.length; j++) {
        const r = alignCoords[i];
        const c = alignCoords[j];
        const overlapsFinder =
          (i === 0 && j === 0) ||
          (i === 0 && j === alignCoords.length - 1) ||
          (i === alignCoords.length - 1 && j === 0);
        if (!overlapsFinder) drawAlignmentPattern(mat, r, c);
      }
    }

    // Dark module & reserve format info areas
    setFunctionModule(mat, s - 8, 8, 1);
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        setFunctionModule(mat, 8, i, 0);
        setFunctionModule(mat, i, 8, 0);
      }
    }
    for (let i = s - 8; i < s; i++) {
      setFunctionModule(mat, 8, i, 0);
      if (i < s - 7) setFunctionModule(mat, i, 8, 0);
    }
    setFunctionModule(mat, s - 7, 8, 0);
    for (let i = s - 7; i < s; i++) {
      setFunctionModule(mat, i, 8, 0);
    }

    // Version info for v >= 7
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) {
        rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
      }
      const bits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = (bits >> i) & 1;
        const a = s - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunctionModule(mat, a, b, bit);
        setFunctionModule(mat, b, a, bit);
      }
    }
  }

  function placeCodewords(mat, codewords) {
    const s = mat.size;
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = s - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < s; vert++) {
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? s - 1 - vert : vert;
          if (!mat.isFunction[r][c]) {
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            mat.modules[r][c] = bit;
          }
        }
      }
    }
  }

  function applyMask(mat, maskId) {
    const s = mat.size;
    for (let r = 0; r < s; r++) {
      for (let c = 0; c < s; c++) {
        if (mat.isFunction[r][c]) continue;
        let invert = false;
        switch (maskId) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2) + ((r * c) % 3) === 0; break;
          case 6: invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; break;
          case 7: invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; break;
        }
        if (invert) mat.modules[r][c] ^= 1;
      }
    }
  }

  function drawFormatBits(mat, maskId) {
    // ECL M = 00
    const data = (0b00 << 3) | maskId;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const s = mat.size;

    for (let i = 0; i <= 5; i++) setFunctionModule(mat, 8, i, (bits >> i) & 1);
    setFunctionModule(mat, 8, 7, (bits >> 6) & 1);
    setFunctionModule(mat, 8, 8, (bits >> 7) & 1);
    setFunctionModule(mat, 7, 8, (bits >> 8) & 1);
    for (let i = 9; i < 15; i++) setFunctionModule(mat, 14 - i, 8, (bits >> i) & 1);

    for (let i = 0; i < 8; i++) setFunctionModule(mat, s - 1 - i, 8, (bits >> i) & 1);
    for (let i = 8; i < 15; i++) setFunctionModule(mat, 8, s - 15 + i, (bits >> i) & 1);
    setFunctionModule(mat, s - 8, 8, 1);
  }

  function penaltyScore(mat) {
    const s = mat.size;
    let score = 0;

    // Rule 1 & 3 (rows & cols)
    for (let r = 0; r < s; r++) {
      let runColor = mat.modules[r][0];
      let runLen = 1;
      for (let c = 1; c < s; c++) {
        if (mat.modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = mat.modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    for (let c = 0; c < s; c++) {
      let runColor = mat.modules[0][c];
      let runLen = 1;
      for (let r = 1; r < s; r++) {
        if (mat.modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = mat.modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    // Rule 2: 2x2 blocks
    for (let r = 0; r < s - 1; r++) {
      for (let c = 0; c < s - 1; c++) {
        const v = mat.modules[r][c];
        if (v === mat.modules[r][c + 1] && v === mat.modules[r + 1][c] && v === mat.modules[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    // Rule 4: dark ratio
    let dark = 0;
    for (let r = 0; r < s; r++) {
      for (let c = 0; c < s; c++) dark += mat.modules[r][c];
    }
    const percent = (dark * 100) / (s * s);
    const k = Math.floor(Math.abs(percent - 50) / 5);
    score += k * 10;
    return score;
  }

  function generateQrMatrix(text) {
    const bytes = utf8Bytes(String(text || ''));
    const { version, size, alignCoords, codewords } = encodeData(bytes);

    let bestMat = null;
    let bestScore = Infinity;

    for (let mask = 0; mask < 8; mask++) {
      const mat = createMatrix(size);
      drawFunctionPatterns(mat, version, alignCoords);
      placeCodewords(mat, codewords);
      applyMask(mat, mask);
      drawFormatBits(mat, mask);
      const score = penaltyScore(mat);
      if (score < bestScore) {
        bestScore = score;
        bestMat = mat;
      }
    }
    return bestMat;
  }

  function renderQrSvg(text, pixelSize = 200, fg = '#2C1810', bg = '#FFFFFF') {
    const mat = generateQrMatrix(text);
    const s = mat.size;
    const quiet = 3;
    const total = s + quiet * 2;
    let paths = '';
    for (let r = 0; r < s; r++) {
      for (let c = 0; c < s; c++) {
        if (mat.modules[r][c]) {
          paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${paths}" fill="${fg}"/></svg>`;
  }

  global.MoccaQR = {
    generateMatrix: generateQrMatrix,
    renderSvg: renderQrSvg
  };
})(typeof window !== 'undefined' ? window : globalThis);
