import { z } from "zod";
import { Asset, Role, TournamentStatus } from "@/generated/prisma/enums";
import { pageNumberSchema } from "./pagination";
import { calendarDateSchema, isDateRangeOrdered } from "./date-range";

export const adminListQuerySchema = z.object({
  page: pageNumberSchema.optional(),
  cursor: z.string().optional(),
  take: z.coerce.number().int().min(1).max(100).default(20),
});
export type AdminListQueryInput = z.infer<typeof adminListQuerySchema>;

export const adminOverviewQuerySchema = z.object({
  walletsPage: pageNumberSchema.default(1),
  usersPage: pageNumberSchema.default(1),
});

export const adminTournamentDetailQuerySchema = z.object({
  participantsPage: pageNumberSchema.default(1),
  payoutsPage: pageNumberSchema.default(1),
});
export type AdminTournamentDetailQuery = z.infer<typeof adminTournamentDetailQuerySchema>;

export const adminUserListQuerySchema = adminListQuerySchema
  .extend({
    startDate: calendarDateSchema.optional(),
    endDate: calendarDateSchema.optional(),
    search: z.string().trim().max(100).optional(),
    role: z.preprocess((value) => (value === "" ? undefined : value), z.enum(Role).optional()),
  })
  .refine(isDateRangeOrdered, {
    message: "Start date must be on or before end date.",
    path: ["endDate"],
  });
export type AdminUserListQueryInput = z.infer<typeof adminUserListQuerySchema>;

export const adminTournamentListQuerySchema = adminListQuerySchema
  .extend({
    startDate: calendarDateSchema.optional(),
    endDate: calendarDateSchema.optional(),
    search: z.string().trim().max(120).optional(),
    status: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.enum(TournamentStatus).optional(),
    ),
    asset: z.preprocess((value) => (value === "" ? undefined : value), z.enum(Asset).optional()),
  })
  .refine(isDateRangeOrdered, {
    message: "Start date must be on or before end date.",
    path: ["endDate"],
  });
export type AdminTournamentListQueryInput = z.infer<typeof adminTournamentListQuerySchema>;

export const adminUpdateUserSchema = z
  .object({
    role: z.enum(Role).optional(),
    resetPassword: z.boolean().optional(),
  })
  .refine((v) => v.role !== undefined || v.resetPassword === true, {
    message: "Must provide role or resetPassword",
    path: ["root"],
  });
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;

export const adminUpdateTournamentSchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    gameTitle: z.string().min(1).max(120).optional(),
    status: z.literal("CANCELLED").optional(),
  })
  .refine((v) => v.name !== undefined || v.gameTitle !== undefined || v.status !== undefined, {
    message: "Must provide at least one field to update",
    path: ["root"],
  });
export type AdminUpdateTournamentInput = z.infer<typeof adminUpdateTournamentSchema>;
