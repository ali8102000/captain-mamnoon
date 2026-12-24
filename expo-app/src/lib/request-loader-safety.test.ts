import { describe, expect, it, mock } from "bun:test";
import { runRequestLoader } from "./request-loader-safety";

describe("runRequestLoader", () => {
  it("runs the loader and always finishes on success", async () => {
    const task = mock(async () => undefined);
    const onError = mock((_error: unknown) => undefined);
    const onFinally = mock(() => undefined);

    await runRequestLoader(task, onError, onFinally);

    expect(task).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(onFinally).toHaveBeenCalledTimes(1);
  });

  it("contains asynchronous failures and always finishes", async () => {
    const failure = new Error("temporary Supabase network failure");
    const task = mock(async () => { throw failure; });
    const onError = mock((_error: unknown) => undefined);
    const onFinally = mock(() => undefined);

    await runRequestLoader(task, onError, onFinally);

    expect(onError).toHaveBeenCalledWith(failure);
    expect(onFinally).toHaveBeenCalledTimes(1);
  });
});
