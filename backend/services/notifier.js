// Outgoing email. The sender is null when email has not been configured.
import nodemailer from "nodemailer";

const TIMEOUT = 15000;

async function post(url, options) {
  const response = await fetch(url, { method: "POST", signal: AbortSignal.timeout(TIMEOUT), ...options });
  if (!response.ok) throw new Error(`Message provider answered ${response.status}.`);
  return response;
}

// Brevo sends over HTTPS, which works on hosts that block SMTP ports (Render's free plan does).
// SMTP is used when no Brevo key is set.
export function createEmailSender(env = process.env) {
  const { BREVO_API_KEY, SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = env;
  if (!SMTP_FROM) return null;
  if (BREVO_API_KEY) {
    const [, name, address] = /^\s*(?:"?([^"<]*?)"?\s*<)?([^<>\s]+)>?\s*$/.exec(SMTP_FROM) || [];
    if (!address) return null;
    return async ({ to, subject, text }) => {
      await post("https://api.brevo.com/v3/smtp/email", {
        headers: { "api-key": BREVO_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ sender: { email: address, name: name || "COMDX" }, to: [{ email: to }], subject, textContent: text })
      });
    };
  }
  const port = Number(env.SMTP_PORT || 465);
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || ![465, 587].includes(port)) return null;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: TIMEOUT
  });
  return async ({ to, subject, text }) => {
    await transport.sendMail({ from: SMTP_FROM, to, subject, text });
  };
}

