import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NOTICE_AUDIENCE } from "./lifecycle-notices";

const ROOT = resolve(process.cwd(), "../..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "generated") return [];
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("lifecycle notices (#438)", () => {
  it("are written only by the confirmed-event path, never by optimistic web routes", () => {
    const writers = [
      ...sources(join(ROOT, "apps/web/src")),
      ...sources(join(ROOT, "apps/subscriber/src")),
    ]
      .filter((file) =>
        /lifecycleNotice\.(create|createMany|upsert)|enqueueLifecycleNotices\(/.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => relative(ROOT, file).replaceAll("\\", "/"))
      .sort();
    expect(writers).toEqual([
      "apps/subscriber/src/reconcile.ts",
      "apps/web/src/server/services/lifecycle-notices.ts",
    ]);
  });

  it("defines an audience for every on-chain event type", () => {
    expect(Object.keys(NOTICE_AUDIENCE).sort()).toEqual([
      "CANCELLED",
      "FINALIZED",
      "PRIZE_FUNDED",
      "REFUND_CLAIMED",
      "REGISTERED",
      "SPONSOR_REFUNDED",
    ]);
  });
});
