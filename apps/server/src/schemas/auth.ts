import { z } from "zod";

export const requestOtpSchema = z.object({
  email: z
    .string()
    .email("Invalid email address")
    .max(255)
    .transform((e) => e.toLowerCase().trim()),
});

export const verifyOtpSchema = z.object({
  email: z
    .string()
    .email("Invalid email address")
    .transform((e) => e.toLowerCase().trim()),
  code: z
    .string()
    .length(6, "Code must be 6 digits")
    .regex(/^\d{6}$/, "Code must be 6 digits"),
});
