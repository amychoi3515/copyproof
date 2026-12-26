import { z } from "zod";

const base = {
  label: z.string().trim().min(1).max(120),
  url: z.string().trim().url().max(2048),
};
const selector = z.string().trim().min(1).max(200).optional()
  .describe("Optional CSS selector for a specific visible element; omit to search readable HTML text.");
const text = z.string().trim().min(1).max(1200);
export const checkSchema = z.discriminatedUnion("kind", [
  z.object({...base, kind:z.literal("text"), expected:text, selector }),
  z.object({...base, kind:z.literal("exact_text"), expected:text, selector:selector.unwrap()}),
  z.object({...base, kind:z.literal("link"), expected:z.string().trim().min(1).max(1200),
    linkLabel:z.string().trim().min(1).max(150).optional(), selector}),
  z.object({...base, kind:z.literal("language"), expected:z.string().trim().regex(/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/)}),
]);
export const auditInput = z.object({
  title:z.string().trim().min(1).max(120),
  rendering:z.enum(["html","browser"]).default("html").describe("HTML-only extraction (default) or isolated browser rendering. Browser failures return unable; no silent fallback."),
  checks:z.array(checkSchema).min(1).max(20),
});
export type Check = z.infer<typeof checkSchema>;
export type AuditInput = z.input<typeof auditInput>;
export type Page = {url:string; finalUrl:string; html:string; fetchedAt:string;source?:"html"|"browser"};
export type FetchPage = (url:string) => Promise<Page>;
export const resultSchema = z.object({
  id:z.string(), label:z.string(), url:z.string(), kind:z.enum(["text","exact_text","link","language"]),
  expected:z.string(), observed:z.string().nullable(), status:z.enum(["pass","discrepancy","not_found","unable"]),
  evidence:z.string().nullable(), note:z.string(), finalUrl:z.string().nullable(), fetchedAt:z.string().nullable(),
  source:z.enum(["html","browser"]).nullable(),
});
export const reportSchema = z.object({
  id:z.string(), title:z.string(), mode:z.enum(["live","demo"]), rendering:z.enum(["html","browser"]), createdAt:z.string(),
  summary:z.object({total:z.number().int(),pass:z.number().int(),discrepancy:z.number().int(),not_found:z.number().int(),unable:z.number().int()}),
  results:z.array(resultSchema), limitations:z.array(z.string()), input:auditInput
});
export type Result = z.infer<typeof resultSchema>;
export type Report = z.infer<typeof reportSchema>;
