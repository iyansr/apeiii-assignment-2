import { z } from "zod";

const Env = z.object({
  ANTHROPIC_API_KEY: z
    .string({ error: "ANTHROPIC_API_KEY is required" })
    .min(1, "ANTHROPIC_API_KEY is required"),
  ANTHROPIC_MODEL: z.string().min(1).default("claude-sonnet-5"),
  ANTHROPIC_BASE_URL: z.url().optional(),
  ANVIA_LENS_SERVICE_NAME: z.string().min(1).default("assignment-2-order-support"),
  // "safe" (default) exports spans/tokens/latency only; "full" also exports prompt and
  // response bodies (redacted). Use "full" only for local debugging.
  ANVIA_LENS_CAPTURE_MODE: z.enum(["safe", "full"]).default("safe"),
});

const parsed = Env.safeParse(Bun.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  for (const issue of parsed.error.issues) {
    console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
