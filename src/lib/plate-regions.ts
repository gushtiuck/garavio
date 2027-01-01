export type Region = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Inclinação em radianos; positiva quando o lado direito está mais baixo. */
  angle: number;
};

/** Do mais exigente para o mais tolerante: cobre sol, sombra e carros brancos. */
const LIGHT_LEVELS = [205, 175, 145, 115, 85];

function overlap(a: Region, b: Region) {
  const width =
    Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const height =
    Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  if (width <= 0 || height <= 0) return 0;
  const shared = width * height;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

/**
 * Zonas da fotografia com ar de matrícula: claras, sem cor e com a proporção de
 * uma chapa. Recebe píxeis RGB e devolve as mais prováveis primeiro.
 */
export function findPlateRegions(
  pixels: Uint8Array,
  width: number,
  height: number,
  limit = 8,
): Region[] {
  const found: { region: Region; score: number }[] = [];
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);

  for (const level of LIGHT_LEVELS) {
    const isPlateColor = (index: number) => {
      const r = pixels[index * 3] ?? 0;
      const g = pixels[index * 3 + 1] ?? 0;
      const b = pixels[index * 3 + 2] ?? 0;
      const max = Math.max(r, g, b);
      return max >= level && max - Math.min(r, g, b) <= max * 0.22;
    };

    visited.fill(0);
    for (let start = 0; start < visited.length; start += 1) {
      if (visited[start] || !isPlateColor(start)) continue;
      let size = 0;
      let area = 0;
      let minX = width;
      let maxX = 0;
      let minY = height;
      let maxY = 0;
      let sumX = 0;
      let sumY = 0;
      let sumXX = 0;
      let sumYY = 0;
      let sumXY = 0;
      visited[start] = 1;
      stack[size++] = start;
      while (size > 0) {
        const index = stack[--size]!;
        const x = index % width;
        const y = (index - x) / width;
        area += 1;
        sumX += x;
        sumY += y;
        sumXX += x * x;
        sumYY += y * y;
        sumXY += x * y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        for (const next of [
          x > 0 ? index - 1 : -1,
          x < width - 1 ? index + 1 : -1,
          index - width,
          index + width,
        ]) {
          if (
            next >= 0 &&
            next < visited.length &&
            !visited[next] &&
            isPlateColor(next)
          ) {
            visited[next] = 1;
            stack[size++] = next;
          }
        }
      }

      const boxWidth = maxX - minX + 1;
      const boxHeight = maxY - minY + 1;
      const ratio = boxWidth / boxHeight;
      const fill = area / (boxWidth * boxHeight);
      if (
        boxWidth < width * 0.05 ||
        boxHeight < 8 ||
        ratio < 2 ||
        ratio > 7.5 ||
        fill < 0.4 ||
        fill > 0.95
      ) {
        continue;
      }
      // Uma chapa portuguesa tem 4,7 de proporção e cerca de 70% de branco.
      const score =
        1 -
        Math.abs(ratio - 4.3) / 6 -
        Math.abs(fill - 0.7) +
        Math.min(boxWidth / width, 0.3);
      const angle =
        Math.atan2(
          2 * (sumXY - (sumX * sumY) / area),
          sumXX - (sumX * sumX) / area - (sumYY - (sumY * sumY) / area),
        ) / 2;
      found.push({
        region: {
          left: minX,
          top: minY,
          width: boxWidth,
          height: boxHeight,
          angle,
        },
        score,
      });
    }
  }

  found.sort((left, right) => right.score - left.score);
  const regions: Region[] = [];
  for (const { region } of found) {
    if (regions.length >= limit) break;
    if (regions.every((item) => overlap(item, region) < 0.75)) {
      regions.push(region);
    }
  }
  return regions;
}

/**
 * Deixa só os carateres de um recorte em tons de cinzento, a preto sobre branco.
 * Moldura, parafusos e sujidade são mais baixos do que as letras ou tocam a margem.
 */
export function keepGlyphs(gray: Uint8Array, width: number, height: number) {
  const total = width * height;
  const histogram = new Array<number>(256).fill(0);
  let sum = 0;
  for (let index = 0; index < total; index += 1) {
    histogram[gray[index]!] += 1;
    sum += gray[index]!;
  }
  // Limiar de Otsu: o corte que melhor separa o claro do escuro.
  let dark = 0;
  let darkSum = 0;
  let best = -1;
  let cut = 127;
  for (let level = 0; level < 256; level += 1) {
    dark += histogram[level]!;
    darkSum += level * histogram[level]!;
    if (dark === 0 || dark === total) continue;
    const gap = darkSum / dark - (sum - darkSum) / (total - dark);
    const spread = dark * (total - dark) * gap * gap;
    if (spread > best) {
      best = spread;
      cut = level;
    }
  }

  const output = new Uint8Array(total).fill(255);
  const visited = new Uint8Array(total);
  let glyphs = 0;
  for (let start = 0; start < total; start += 1) {
    if (visited[start] || gray[start]! > cut) continue;
    const part = [start];
    visited[start] = 1;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    for (let at = 0; at < part.length; at += 1) {
      const index = part[at]!;
      const x = index % width;
      const y = (index - x) / width;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (const next of [
        x > 0 ? index - 1 : -1,
        x < width - 1 ? index + 1 : -1,
        index - width,
        index + width,
      ]) {
        if (next >= 0 && next < total && !visited[next] && gray[next]! <= cut) {
          visited[next] = 1;
          part.push(next);
        }
      }
    }
    const tall = maxY - minY + 1;
    const wide = maxX - minX + 1;
    const edge = minX === 0 || maxX === width - 1 || (minY === 0 && maxY === height - 1);
    if (tall < height * 0.45 || wide > height * 2 || edge) continue;
    glyphs += 1;
    for (const index of part) output[index] = 0;
  }
  return { pixels: output, glyphs };
}

type Glyph = { left: number; right: number; top: number; bottom: number };

/** Sinais escuros em relação ao que os rodeia, com tamanho de letra. */
function findGlyphs(gray: Uint8Array, width: number, height: number, radius: number) {
  const row = width + 1;
  const sums = new Float64Array(row * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let line = 0;
    for (let x = 0; x < width; x += 1) {
      line += gray[y * width + x]!;
      sums[(y + 1) * row + x + 1] = sums[y * row + x + 1]! + line;
    }
  }
  const dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const mean =
        (sums[y1 * row + x1]! - sums[y0 * row + x1]! - sums[y1 * row + x0]! + sums[y0 * row + x0]!) /
        ((x1 - x0) * (y1 - y0));
      if (gray[y * width + x]! < mean * 0.85 - 2) dark[y * width + x] = 1;
    }
  }

  const glyphs: Glyph[] = [];
  const stack: number[] = [];
  for (let start = 0; start < dark.length; start += 1) {
    if (!dark[start]) continue;
    const glyph = { left: width, right: 0, top: height, bottom: 0 };
    dark[start] = 0;
    stack.push(start);
    while (stack.length > 0) {
      const index = stack.pop()!;
      const x = index % width;
      const y = (index - x) / width;
      if (x < glyph.left) glyph.left = x;
      if (x > glyph.right) glyph.right = x;
      if (y < glyph.top) glyph.top = y;
      if (y > glyph.bottom) glyph.bottom = y;
      for (const next of [
        x > 0 ? index - 1 : -1,
        x < width - 1 ? index + 1 : -1,
        index - width,
        index + width,
      ]) {
        if (next >= 0 && next < dark.length && dark[next]) {
          dark[next] = 0;
          stack.push(next);
        }
      }
    }
    const tall = glyph.bottom - glyph.top + 1;
    const wide = glyph.right - glyph.left + 1;
    if (tall >= 8 && tall < height * 0.4 && wide <= tall * 1.7 && wide >= tall * 0.08) {
      glyphs.push(glyph);
    }
  }
  return glyphs.sort((a, b) => a.left - b.left);
}

/**
 * Filas de carateres da mesma altura e alinhados, as maiores primeiro. Não depende
 * da luz nem da moldura, por isso apanha chapas à sombra, sujas ou desfocadas.
 */
export function findPlateRows(
  gray: Uint8Array,
  width: number,
  height: number,
  limit = 6,
): Region[] {
  const found: { region: Region; score: number }[] = [];
  for (const radius of [8, 16, 32]) {
    const glyphs = findGlyphs(gray, width, height, radius);
    const used = new Set<Glyph>();
    for (const [index, first] of glyphs.entries()) {
      if (used.has(first)) continue;
      const row = [first];
      for (let next = index + 1; next < glyphs.length; next += 1) {
        const last = row[row.length - 1]!;
        const glyph = glyphs[next]!;
        const size = last.bottom - last.top + 1;
        const tall = glyph.bottom - glyph.top + 1;
        const gap = glyph.left - last.right;
        if (gap > size * 1.1) break;
        if (
          gap >= -size * 0.15 &&
          tall > size * 0.75 &&
          tall < size * 1.33 &&
          Math.abs(glyph.top + glyph.bottom - last.top - last.bottom) < size * 0.7
        ) {
          row.push(glyph);
        }
      }
      if (row.length < 4 || row.length > 9) continue;

      const centers = row.map((item) => ({
        x: (item.left + item.right) / 2,
        y: (item.top + item.bottom) / 2,
      }));
      const meanX = centers.reduce((sum, item) => sum + item.x, 0) / row.length;
      const meanY = centers.reduce((sum, item) => sum + item.y, 0) / row.length;
      const slope =
        centers.reduce((sum, item) => sum + (item.x - meanX) * (item.y - meanY), 0) /
        centers.reduce((sum, item) => sum + (item.x - meanX) ** 2, 0);
      const sizes = row.map((item) => item.bottom - item.top + 1).sort((a, b) => a - b);
      const size = sizes[Math.floor(sizes.length / 2)]!;
      const error = Math.max(
        ...centers.map((item) => Math.abs(item.y - meanY - slope * (item.x - meanX))),
      );
      const ratio = (row[row.length - 1]!.right - first.left + 1) / size;
      if (error > size * 0.2 || Math.abs(slope) > 0.5 || ratio < 2.5 || ratio > 8) continue;

      for (const glyph of row) used.add(glyph);
      // Com menos de seis, uma letra da ponta pode estar colada à moldura: não a cortar.
      const margin = size * (row.length < 6 ? 1.1 : 0.4);
      const left = Math.max(0, first.left - margin);
      const right = Math.min(width, row[row.length - 1]!.right + margin);
      const boxHeight = size * 1.35 + (right - left) * Math.abs(slope);
      const middle = meanY + slope * ((left + right) / 2 - meanX);
      const top = Math.max(0, middle - boxHeight / 2);
      found.push({
        region: {
          left,
          top,
          width: right - left,
          height: Math.min(height - top, boxHeight),
          angle: Math.atan(slope),
        },
        score: size / (1 + Math.abs(row.length - 6) * 0.3 + (error / size) * 3),
      });
    }
  }
  found.sort((left, right) => right.score - left.score);
  const regions: Region[] = [];
  for (const { region } of found) {
    if (regions.length >= limit) break;
    if (regions.every((item) => overlap(item, region) < 0.75)) regions.push(region);
  }
  return regions;
}
