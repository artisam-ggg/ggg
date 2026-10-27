import { afterEach, expect, it, vi } from "vitest";
import { fetchWithTimeout } from "./fetch-with-timeout";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function abortableFetch() {
  return vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      }),
  );
}

it("times out a stalled request and allows a successful retry", async () => {
  vi.useFakeTimers();
  const fetchMock = abortableFetch();
  vi.stubGlobal("fetch", fetchMock);
  const pending = fetchWithTimeout("/join", {}, 100);
  const rejected = expect(pending).rejects.toThrow(/timed out.*try joining again/i);
  await vi.advanceTimersByTimeAsync(101);
  await rejected;
  fetchMock.mockResolvedValueOnce(Response.json({ ok: true }));
  expect((await fetchWithTimeout("/join")).ok).toBe(true);
});

it("preserves caller cancellation instead of reporting a timeout", async () => {
  const caller = new AbortController();
  vi.stubGlobal("fetch", abortableFetch());
  const pending = fetchWithTimeout("/status", { signal: caller.signal });
  caller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
});
