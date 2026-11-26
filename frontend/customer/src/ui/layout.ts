export const PAGE_PADDING = 20;
export const MAX_PAGE_WIDTH = 520;

export function pageWidth(windowWidth: number): number {
  return Math.min(windowWidth, MAX_PAGE_WIDTH);
}

export function contentWidth(windowWidth: number): number {
  return pageWidth(windowWidth) - PAGE_PADDING * 2;
}

export function columnWidth(totalWidth: number, columns: number, gap: number): number {
  return (totalWidth - gap * (columns - 1)) / columns;
}
