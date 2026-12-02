import { z } from "zod";

const SecretSchema = z.string().trim().min(32).max(512);
const OptionalSecretSchema = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().min(8).max(512).optional(),
);

const DatabaseUrlSchema = z.string().trim().refine((value) => {
  try {
    const url = new URL(value);
    return ["postgres:", "postgresql:"].includes(url.protocol) && Boolean(url.hostname) && Boolean(url.username);
  } catch {
    return false;
  }
}, "A PostgreSQL connection URL is required.");

const HttpsUrlSchema = z.string().trim().refine((value) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}, "An HTTPS URL is required.");

const HttpsOriginSchema = z.string().trim().refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value && url.pathname === "/" && !url.search && !url.hash;
  } catch {
    return false;
  }
}, "An exact HTTPS origin is required.");

const AllowedOriginsSchema = z.string().trim().refine((value) => {
  const entries = value.split(",").map((entry) => entry.trim()).filter(Boolean);
  return entries.length > 0 && entries.every((entry) => {
    try {
      const url = new URL(entry);
      return url.protocol === "https:"
        && url.origin === entry
        && url.pathname === "/"
        && !url.search
        && !url.hash
        && !url.username
        && !url.password;
    } catch {
      return false;
    }
  });
}, "One or more comma-separated HTTPS origins are required.");

export const REQUIRED_STAGING_ENVIRONMENT_KEYS = [
  "CHATBOT_DATABASE_URL",
  "CHATBOT_DATABASE_NAME",
  "CHATBOT_DATABASE_INSTANCE_ID",
  "CHATBOT_DATABASE_ENVIRONMENT",
  "CHATBOT_DATABASE_RUNTIME_ROLE",
  "CHATBOT_SERVER_ID",
  "CHATBOT_PUBLIC_BASE_URL",
  "CHATBOT_DEPLOYMENT_ENVIRONMENT",
  "CHATBOT_SERVER_REGION",
  "CHATBOT_INTERNAL_API_SECRET",
  "CHATBOT_OPERATIONS_SECRET",
  "CRON_SECRET",
  "CRM_SYNC_URL",
  "CRM_SYNC_SECRET",
  "CHATBOT_ALLOWED_ORIGINS",
  "CHATBOT_ACTIVE_CHANNELS",
  "CHATBOT_SAFE_MODE",
] as const;

export const StagingEnvironmentSchema = z.object({
  CHATBOT_DATABASE_URL: DatabaseUrlSchema,
  CHATBOT_DATABASE_NAME: z.string().trim().regex(/^[a-z][a-z0-9_-]{2,62}$/),
  CHATBOT_DATABASE_INSTANCE_ID: z.uuid(),
  CHATBOT_DATABASE_ENVIRONMENT: z.enum(["development", "staging", "production"]),
  CHATBOT_DATABASE_RUNTIME_ROLE: z.string().trim().regex(/^[a-z_][a-z0-9_]{2,62}$/),
  CHATBOT_SERVER_ID: z.string().trim().regex(/^[a-z][a-z0-9-]{2,62}$/),
  CHATBOT_PUBLIC_BASE_URL: HttpsOriginSchema,
  CHATBOT_DEPLOYMENT_ENVIRONMENT: z.enum(["development", "staging", "production"]),
  CHATBOT_SERVER_REGION: z.string().trim().regex(/^[a-z0-9-]{2,32}$/),
  CHATBOT_INTERNAL_API_SECRET: SecretSchema,
  CHATBOT_OPERATIONS_SECRET: SecretSchema,
  CRON_SECRET: SecretSchema,
  CRM_SYNC_URL: HttpsUrlSchema,
  CRM_SYNC_SECRET: SecretSchema,
  CHATBOT_ALLOWED_ORIGINS: AllowedOriginsSchema,
  CHATBOT_ACTIVE_CHANNELS: z.literal("website"),
  CHATBOT_SAFE_MODE: z.literal("true"),
  CRM_DATABASE_URL: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.undefined().optional(),
  ),
  VERCEL_REGION: z.string().trim().min(2).max(32).optional(),
  OPENAI_API_KEY: OptionalSecretSchema,
  OPENAI_MODEL: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().min(2).max(190).optional(),
  ),
  OPENAI_VECTOR_STORE_ID: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().min(3).max(190).optional(),
  ),
}).superRefine((environment, context) => {
  const secrets = [
    ["CHATBOT_INTERNAL_API_SECRET", environment.CHATBOT_INTERNAL_API_SECRET],
    ["CHATBOT_OPERATIONS_SECRET", environment.CHATBOT_OPERATIONS_SECRET],
    ["CRON_SECRET", environment.CRON_SECRET],
    ["CRM_SYNC_SECRET", environment.CRM_SYNC_SECRET],
  ] as const;
  for (const [index, [key, value]] of secrets.entries()) {
    if (secrets.some(([, otherValue], otherIndex) => otherIndex !== index && otherValue === value)) {
      context.addIssue({ code: "custom", path: [key], message: `${key} must be unique.` });
    }
  }

  if (Boolean(environment.OPENAI_API_KEY) !== Boolean(environment.OPENAI_MODEL)) {
    context.addIssue({
      code: "custom",
      path: [environment.OPENAI_API_KEY ? "OPENAI_MODEL" : "OPENAI_API_KEY"],
      message: "OPENAI_API_KEY and OPENAI_MODEL must be configured together.",
    });
  }

  try {
    const databaseUrl = new URL(environment.CHATBOT_DATABASE_URL);
    const databaseName = decodeURIComponent(databaseUrl.pathname.replace(/^\//, ""));
    if (databaseName !== environment.CHATBOT_DATABASE_NAME) {
      context.addIssue({
        code: "custom",
        path: ["CHATBOT_DATABASE_NAME"],
        message: "CHATBOT_DATABASE_NAME must match CHATBOT_DATABASE_URL.",
      });
    }
    if (!["require", "verify-full"].includes(databaseUrl.searchParams.get("sslmode") ?? "")) {
      context.addIssue({
        code: "custom",
        path: ["CHATBOT_DATABASE_URL"],
        message: "The Chatbot Database connection must require TLS.",
      });
    }
  } catch {
    // DatabaseUrlSchema reports the URL error without exposing its value.
  }

  if (environment.CHATBOT_DATABASE_ENVIRONMENT !== environment.CHATBOT_DEPLOYMENT_ENVIRONMENT) {
    context.addIssue({
      code: "custom",
      path: ["CHATBOT_DATABASE_ENVIRONMENT"],
      message: "The Chatbot Database and server environments must match.",
    });
  }

  try {
    if (new URL(environment.CRM_SYNC_URL).origin === environment.CHATBOT_PUBLIC_BASE_URL) {
      context.addIssue({
        code: "custom",
        path: ["CRM_SYNC_URL"],
        message: "The CRM receiver must have a distinct origin from the chatbot server.",
      });
    }
  } catch {
    // HttpsUrlSchema reports the URL error.
  }

  if (environment.VERCEL_REGION && environment.VERCEL_REGION !== environment.CHATBOT_SERVER_REGION) {
    context.addIssue({
      code: "custom",
      path: ["CHATBOT_SERVER_REGION"],
      message: "The configured and active server regions must match.",
    });
  }
});

export function validateStagingEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  const parsed = StagingEnvironmentSchema.safeParse(environment);
  if (parsed.success) return { valid: true as const, missingKeys: [], invalidKeys: [] };

  const missingKeys = REQUIRED_STAGING_ENVIRONMENT_KEYS.filter((key) => !(environment[key]?.trim()));
  const invalidKeys = [...new Set(
    parsed.error.issues
      .map((issue) => issue.path[0])
      .filter((key): key is string => typeof key === "string" && !missingKeys.includes(key as typeof missingKeys[number])),
  )].sort();
  return { valid: false as const, missingKeys: [...missingKeys].sort(), invalidKeys };
}
