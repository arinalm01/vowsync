export interface PlayerWindowPlan {
  mountedIndices: number[];
  prebufferIndex: number | null;
  manifestPrefetchIndex: number | null;
}

export function computePlayerWindow(activeIndex: number, total: number): PlayerWindowPlan {
  if (total <= 0) {
    return { mountedIndices: [], prebufferIndex: null, manifestPrefetchIndex: null };
  }

  const clamped = Math.max(0, Math.min(activeIndex, total - 1));
  const mountedIndices: number[] = [];

  for (let i = clamped - 1; i <= clamped + 1; i++) {
    if (i >= 0 && i < total) mountedIndices.push(i);
  }

  const prebufferIndex = clamped + 1 < total ? clamped + 1 : null;
  const manifestPrefetchIndex = clamped + 2 < total ? clamped + 2 : null;

  return { mountedIndices, prebufferIndex, manifestPrefetchIndex };
}
