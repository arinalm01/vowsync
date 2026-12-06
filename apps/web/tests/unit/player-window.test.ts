import { describe, it, expect } from "vitest";
import { computePlayerWindow } from "@/lib/domain/player-window";

describe("computePlayerWindow", () => {
  it("keeps [N-1, N, N+1] mounted and targets N+1 prebuffer + N+2 manifest", () => {
    expect(computePlayerWindow(0, 5)).toEqual({
      mountedIndices: [0, 1],
      prebufferIndex: 1,
      manifestPrefetchIndex: 2,
    });
    expect(computePlayerWindow(2, 5)).toEqual({
      mountedIndices: [1, 2, 3],
      prebufferIndex: 3,
      manifestPrefetchIndex: 4,
    });
    expect(computePlayerWindow(4, 5)).toEqual({
      mountedIndices: [3, 4],
      prebufferIndex: null,
      manifestPrefetchIndex: null,
    });
  });

  it("handles empty playlist safely", () => {
    expect(computePlayerWindow(0, 0)).toEqual({
      mountedIndices: [],
      prebufferIndex: null,
      manifestPrefetchIndex: null,
    });
  });
});
