import { expo } from "@better-auth/expo";
import {
  accounts,
  sessions,
  users,
  verifications,
  type Db,
} from "@lakay/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { phoneNumber } from "better-auth/plugins";
import type { Config } from "./config";
import { sendSms } from "./sms";

/** Haitian mobile numbers: +509 followed by 8 digits. */
export const HAITI_PHONE = /^\+509\d{8}$/;

export function createAuth(db: Db, config: Config) {
  return betterAuth({
    baseURL: config.APP_URL,
    secret: config.AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    trustedOrigins: [
      "lakay://",
      ...(config.NODE_ENV === "production" ? [] : ["exp://"]),
    ],
    session: {
      expiresIn: 60 * 60 * 24 * 90,
      updateAge: 60 * 60 * 24,
    },
    user: {
      additionalFields: {
        communityId: { type: "string", required: false, input: false },
        locale: { type: "string", required: false, defaultValue: "ht", input: false },
        role: { type: "string", required: false, defaultValue: "user", input: false },
        banned: { type: "boolean", required: false, defaultValue: false, input: false },
      },
    },
    plugins: [
      expo(),
      phoneNumber({
        otpLength: 6,
        expiresIn: 300,
        allowedAttempts: 5,
        phoneNumberValidator: (value) => HAITI_PHONE.test(value),
        sendOTP: async ({ phoneNumber, code }) => {
          await sendSms(config, phoneNumber, `Lakay: kòd ou se ${code}`);
        },
        signUpOnVerification: {
          // better-auth needs an email; phone-only accounts get a placeholder.
          getTempEmail: (phone) => `${phone.replace(/\D/g, "")}@phone.lakay.app`,
          getTempName: () => "",
        },
      }),
    ],
    rateLimit: { enabled: true, window: 60, max: 30 },
  });
}

export type Auth = ReturnType<typeof createAuth>;
