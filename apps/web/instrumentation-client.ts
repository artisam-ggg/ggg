import posthog from "posthog-js";

const projectToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;

if (projectToken) {
  const isAdminUrl = (value: unknown): boolean => {
    if (typeof value !== "string") return false;
    try {
      const path = new URL(value, window.location.origin).pathname;
      return path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/admin/");
    } catch {
      return false;
    }
  };
  posthog.init(projectToken, {
    api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com",
    defaults: "2026-05-30",
    opt_out_capturing_by_default: true,
    disable_session_recording: isAdminUrl(window.location.href),
    autocapture: { url_ignorelist: [/\/admin(?:\/|\?|$)/] },
    before_send: (event) => {
      if (!event || isAdminUrl(window.location.href) || isAdminUrl(event.properties.$current_url))
        return null;
      // Avoid sending a private search query via a referrer after leaving the admin area.
      for (const key of ["$referrer", "$initial_referrer"]) {
        if (isAdminUrl(event.properties[key])) delete event.properties[key];
      }
      return event;
    },
    mask_all_text: true,
    mask_all_element_attributes: true,
    session_recording: {
      maskAllElementAttributes: true,
      maskTextSelector: "*",
      blockSelector:
        "[data-admin-private], [data-email-verification-private], [data-wallet-private]",
    },
  });
}
