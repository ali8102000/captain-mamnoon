import { describe, expect, it, vi } from "vitest";
import { runRequestLoader } from "../../expo-app/src/lib/request-loader-safety";

describe("runRequestLoader", () => {
  it("runs the loader and always finishes on success", async () => {
    const task = vi.fn().mockResolvedValue(undefined);
    const onError = vi.fn();
    const onFinally = vi.fn();

    await expect(runRequestLoader(task, onError, onFinally)).resolves.toBeUndefined();

    expect(task).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
    expect(onFinally).toHaveBeenCalledOnce();
  });

  it("contains asynchronous failures and always finishes", async () => {
    const failure = new Error("temporary Supabase network failure");
    const task = vi.fn().mockRejectedValue(failure);
    const onError = vi.fn();
    const onFinally = vi.fn();

    await expect(runRequestLoader(task, onError, onFinally)).resolves.toBeUndefined();

    expect(onError).toHaveBeenCalledWith(failure);
    expect(onFinally).toHaveBeenCalledOnce();
  });
});