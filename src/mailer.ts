export type MailDeliveryMode = "brevo" | "resend" | "demo";

export type MailConfig = {
  mode: MailDeliveryMode;
  apiKey: string | null;
  fromEmail: string;
  fromName: string;
};

export type MailDeliveryResult = {
  delivered: boolean;
  provider: MailDeliveryMode;
  error?: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function getMailConfig(env: NodeJS.ProcessEnv = process.env): MailConfig {
  const fromName = env.TWIGGY_MAIL_FROM_NAME?.trim() || "Twiggy Genie";
  const configuredFrom = env.TWIGGY_MAIL_FROM?.trim() || "";
  const brevoKey = env.BREVO_API_KEY?.trim() || "";
  if (brevoKey) {
    return {
      mode: "brevo",
      apiKey: brevoKey,
      fromEmail: configuredFrom,
      fromName
    };
  }
  const resendKey = env.RESEND_API_KEY?.trim() || "";
  if (resendKey) {
    return {
      mode: "resend",
      apiKey: resendKey,
      fromEmail: configuredFrom || "onboarding@resend.dev",
      fromName
    };
  }
  return {
    mode: "demo",
    apiKey: null,
    fromEmail: configuredFrom,
    fromName
  };
}

export function buildPasswordResetEmail(input: {
  name: string;
  code: string;
  expiresInMinutes: number;
}): { subject: string; text: string; html: string } {
  const safeName = escapeHtml(input.name?.trim() || "there");
  const plainName = input.name?.trim() || "there";
  const subject = `${input.code} is your Twiggy Genie password reset code`;
  const text = [
    `Hi ${plainName},`,
    "",
    `Your Twiggy Genie password reset code is: ${input.code}`,
    "",
    `This code expires in ${input.expiresInMinutes} minutes and can only be used once.`,
    "If you didn't request a password reset, you can safely ignore this email."
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f5f6f1;font-family:Arial,Helvetica,sans-serif;color:#1e2f26;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e1e6dc;border-radius:14px;padding:28px;">
      <div style="font-size:18px;font-weight:700;color:#1f442a;margin-bottom:16px;">twiggy <span style="font-size:11px;letter-spacing:1.4px;color:#5d7b58;font-weight:600;">GENIE</span></div>
      <h1 style="margin:0 0 8px;font-size:20px;color:#1e2f26;">Reset your password</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#4f6055;">Hi ${safeName}, use this verification code to finish resetting your Twiggy Genie password:</p>
      <div style="background:#f3f9ee;border:1px solid #d7e5cf;border-radius:10px;padding:16px;text-align:center;margin-bottom:20px;">
        <span style="font-family:'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#1f442a;">${escapeHtml(input.code)}</span>
      </div>
      <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4f6055;">This code expires in <strong>${input.expiresInMinutes} minutes</strong> and can only be used once.</p>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#7a887e;">If you didn't request this, you can safely ignore this email — your password will stay unchanged.</p>
    </div>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendPasswordResetEmail(
  input: { to: string; name: string; code: string; expiresInMinutes: number },
  options: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {}
): Promise<MailDeliveryResult> {
  const config = getMailConfig(options.env);
  if (config.mode === "demo" || !config.apiKey) {
    return { delivered: false, provider: "demo" };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const emailContent = buildPasswordResetEmail({
    name: input.name,
    code: input.code,
    expiresInMinutes: input.expiresInMinutes
  });

  try {
    if (config.mode === "brevo") {
      if (!config.fromEmail) {
        return {
          delivered: false,
          provider: "brevo",
          error: "TWIGGY_MAIL_FROM is required when using BREVO_API_KEY"
        };
      }
      const response = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": config.apiKey
        },
        body: JSON.stringify({
          sender: { name: config.fromName, email: config.fromEmail },
          to: [{ email: input.to, name: input.name || "Twiggy customer" }],
          subject: emailContent.subject,
          textContent: emailContent.text,
          htmlContent: emailContent.html
        }),
        signal: AbortSignal.timeout(10_000)
      });
      if (!response.ok) {
        const body = await response.text().catch(() => "");
        return {
          delivered: false,
          provider: "brevo",
          error: `Brevo rejected the email (${response.status}): ${body.slice(0, 180)}`
        };
      }
      return { delivered: true, provider: "brevo" };
    }

    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        from: `${config.fromName} <${config.fromEmail}>`,
        to: [input.to],
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html
      }),
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      return {
        delivered: false,
        provider: "resend",
        error: `Resend rejected the email (${response.status}): ${body.slice(0, 180)}`
      };
    }
    return { delivered: true, provider: "resend" };
  } catch (error) {
    return {
      delivered: false,
      provider: config.mode,
      error: error instanceof Error ? error.message : "Email request failed"
    };
  }
}
