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
