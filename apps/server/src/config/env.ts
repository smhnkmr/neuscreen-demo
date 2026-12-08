const isProduction = process.env.NODE_ENV === "production";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optionalEnv(name: string, fallback = ""): string {
  return process.env[name] || fallback;
}

function requireInProd(name: string, fallback = ""): string {
  if (isProduction) return requireEnv(name);
  return optionalEnv(name, fallback);
}

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProduction,
  databaseUrl: requireEnv("DATABASE_URL"),
  r2: {
    accountId: requireInProd("R2_ACCOUNT_ID"),
    accessKeyId: requireInProd("R2_ACCESS_KEY_ID"),
    secretAccessKey: requireInProd("R2_SECRET_ACCESS_KEY"),
    bucketName: requireInProd("R2_BUCKET_NAME", "neuscreen-dev"),
    publicUrl: requireInProd("R2_PUBLIC_URL"),
  },
  appUrl: optionalEnv("APP_URL", "http://localhost:3000"),
  allowedOrigins: optionalEnv("ALLOWED_ORIGINS"),
  resendApiKey: requireEnv("RESEND_API_KEY"),
  jwtSecret: requireEnv("JWT_SECRET"),
  otpFromEmail: optionalEnv("OTP_FROM_EMAIL", "noreply@yourdomain.com"),
  deepgramApiKey: optionalEnv("DEEPGRAM_API_KEY"),
  anthropicApiKey: optionalEnv("ANTHROPIC_API_KEY"),
  sentryDsn: optionalEnv("SENTRY_DSN"),
  adminApiKey: requireInProd("ADMIN_API_KEY"),
  extensionId: optionalEnv("EXTENSION_ID"),
};
