import { describe, expect, it, vi } from "vitest";
import { warmShaders } from "./warmShaders";

describe("warmShaders", () => {
  it("compiles the scene with the camera", async () => {
    const compileAsync = vi.fn(() => Promise.resolve());
    await warmShaders({ compileAsync }, "scene", "camera");
    expect(compileAsync).toHaveBeenCalledWith("scene", "camera");
  });
  it("never throws: a failed warm-up just means compiling on first use", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(warmShaders({ compileAsync: () => Promise.reject(new Error("lost context")) }, 1, 2)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
  it("is a no-op on renderers without compileAsync", async () => {
    await expect(warmShaders({}, 1, 2)).resolves.toBeUndefined();
  });
});
