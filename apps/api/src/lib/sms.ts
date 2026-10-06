import type { Config } from "./config";

/**
 * Sends the sign-in code. With no SMS provider configured outside production, the
 * code is printed to the server log so development needs no account anywhere.
 */
export async function sendSms(config: Config, to: string, body: string) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } =
    config;
  if (!sid || !token || !from) {
    if (config.NODE_ENV === "production") {
      throw new Error("SMS provider is not configured");
    }
    console.log(`\n📱 SMS to ${to}: ${body}\n`);
    return;
  }
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    },
  );
  if (!res.ok) {
    throw new Error(`SMS send failed (${res.status}): ${await res.text()}`);
  }
}
