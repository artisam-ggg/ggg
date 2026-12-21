import { z } from "zod";
import { pageNumberSchema } from "./pagination";

export const NOTICE_VIEWS = ["failed", "reviewed", "sent", "pending", "skipped"] as const;
export type NoticeView = (typeof NOTICE_VIEWS)[number];
export const noticeListQuerySchema = z.object({
  view: z.enum(NOTICE_VIEWS).catch("failed"),
  page: pageNumberSchema.catch(1),
});

export const noticeActionSchema = z.object({ action: z.enum(["review", "retry", "received"]) });
export type NoticeAction = z.infer<typeof noticeActionSchema>["action"];
