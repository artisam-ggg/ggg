import { beforeEach, describe, expect, it, vi } from "vitest";

const posthog = vi.hoisted(() => ({ init: vi.fn() }));

vi.mock("posthog-js", () => ({ default: posthog }));

describe("PostHog initialization", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("masks text and element attributes in session replays", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");

    await import("../instrumentation-client");

    expect(posthog.init).toHaveBeenCalledWith(
      "phc_test",
      expect.objectContaining({
        mask_all_text: true,
        mask_all_element_attributes: true,
        session_recording: expect.objectContaining({
          maskAllElementAttributes: true,
          maskTextSelector: "*",
          blockSelector:
            "[data-admin-private], [data-email-verification-private], [data-wallet-private]",
        }),
      }),
    );
  });

  it("does not initialize PostHog without a project token", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "");

    await import("../instrumentation-client");

    expect(posthog.init).not.toHaveBeenCalled();
  });

  it("drops admin activity and strips private referrers from public events", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
    await import("../instrumentation-client");
    const config = posthog.init.mock.calls[0]?.[1];
    expect(
      config.before_send({
        properties: { $current_url: "https://ggg.quest/admin/activity?search=private" },
      }),
    ).toBeNull();
    const event = {
      properties: {
        $current_url: "https://ggg.quest/tournaments",
        $referrer: "https://ggg.quest/admin/activity?search=private",
      },
    };
    expect(config.before_send(event).properties).not.toHaveProperty("$referrer");
  });

  it("disables replay and capture on an initial admin page load", async () => {
    window.history.replaceState({}, "", "/admin/activity");
    try {
      vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
      await import("../instrumentation-client");
      const config = posthog.init.mock.calls[0]?.[1];
      expect(config.disable_session_recording).toBe(true);
      expect(config.before_send({ properties: {} })).toBeNull();
    } finally {
      window.history.replaceState({}, "", "/");
    }
  });
});
