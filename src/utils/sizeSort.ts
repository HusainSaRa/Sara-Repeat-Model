const APPAREL_ORDER: Record<string, number> = {
  'XXXS': 1,
  '3XS': 1,
  'XXS': 2,
  '2XS': 2,
  'XS': 3,
  'S': 4,
  'M': 5,
  'L': 6,
  'XL': 7,
  'XXL': 8,
  '2XL': 8,
  'XXXL': 9,
  '3XL': 9,
  '4XL': 10,
  'XXXXL': 10,
  '5XL': 11,
  '6XL': 12,
  '7XL': 13,
  '8XL': 14,
  'FREE': 99,
  'FS': 99,
};

/**
 * Sorts sizes naturally so garment sizes (S -> M -> L -> XL -> 2XL -> 3XL)
 * and numeric sizes (1 -> 2 -> 3 -> 4 -> 5, or 54 -> 56 -> 58 -> 60)
 * always appear in logical ascending row order.
 */
export function sortSizes(rawSizes: string[]): string[] {
  const cleaned = Array.from(
    new Set(
      rawSizes
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0)
    )
  );

  return cleaned.sort((a, b) => {
    const aApparel = APPAREL_ORDER[a];
    const bApparel = APPAREL_ORDER[b];
    if (aApparel !== undefined && bApparel !== undefined) {
      return aApparel - bApparel;
    }
    if (aApparel !== undefined) return -1;
    if (bApparel !== undefined) return 1;

    const aNum = Number(a);
    const bNum = Number(b);
    const aIsNum = !Number.isNaN(aNum) && a !== '';
    const bIsNum = !Number.isNaN(bNum) && b !== '';

    if (aIsNum && bIsNum) {
      return aNum - bNum;
    }
    if (aIsNum) return -1;
    if (bIsNum) return 1;

    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export function buildModelImageUrl(modelNumber: string): string {
  const clean = modelNumber.trim().toUpperCase();
  return `https://pos.saraplaza.net/MODELIMAGES/${encodeURIComponent(clean)}.JPG`;
}
