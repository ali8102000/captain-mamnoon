import { describe, expect, it, mock } from "bun:test";
import { mergeRequestSnapshot, runRequestLoader } from "./request-loader-safety.ts";

describe("runRequestLoader", () => {
  it("runs the loader and always finishes on success", async () => {
    const task = mock(async () => undefined);
    const onError = mock((_error) => undefined);
    const onFinally = mock(() => undefined);
    await runRequestLoader(task, onError, onFinally);
    expect(task).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(onFinally).toHaveBeenCalledTimes(1);
  });

  it("contains asynchronous failures and always finishes", async () => {
    const failure = new Error("temporary Supabase network failure");
    const task = mock(async () => { throw failure; });
    const onError = mock((_error) => undefined);
    const onFinally = mock(() => undefined);
    await runRequestLoader(task, onError, onFinally);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(onFinally).toHaveBeenCalledTimes(1);
  });
});

describe("mergeRequestSnapshot", () => {
  it("ignores stale searching and pending snapshots after acceptance", () => {
    const accepted = { id: "r1", status: "accepted", provider_id: "provider-1", price: 12000 };
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "searching", provider_id: null, price: 0 })).toBe(accepted);
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "pending", provider_id: null })).toBe(accepted);
  });

  it("does not mix snapshots when the route changes to another request", () => {
    const current = { id: "r1", status: "accepted", provider_id: "provider-1" };
    const next = { id: "r2", status: "searching", provider_id: null };
    expect(mergeRequestSnapshot(current, next)).toBe(next);
  });

  it("keeps in-progress and terminal states against stale earlier snapshots", () => {
    const active = { id: "r1", status: "in_progress", provider_id: "provider-1" };
    const completed = { id: "r2", status: "completed" };
    expect(mergeRequestSnapshot(active, { id: "r1", status: "accepted" })).toBe(active);
    expect(mergeRequestSnapshot(completed, { id: "r2", status: "searching" })).toBe(completed);
  });

  it("allows forward transitions and preserves assigned provider when omitted", () => {
    const accepted = { id: "r1", status: "accepted", provider_id: "provider-1" };
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "accepted", provider_id: null })?.provider_id).toBe("provider-1");
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "in_progress" })?.status).toBe("in_progress");
    expect(mergeRequestSnapshot(accepted, { id: "r1", status: "completed" })?.status).toBe("completed");
  });

  it("does not replace an existing request with an empty response", () => {
    const current = { id: "r1", status: "accepted" };
    expect(mergeRequestSnapshot(current, null)).toBe(current);
  });
});
