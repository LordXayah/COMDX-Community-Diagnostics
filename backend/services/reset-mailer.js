import nodemailer from "nodemailer";

export function createResetMailer(env = process.env) {
  const { APP_BASE_URL, SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = env;
  const port = Number(env.SMTP_PORT || 465);
  if (!APP_BASE_URL || !SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM || ![465, 587].includes(port)) return null;

  let baseUrl;
  try {
    baseUrl = new URL(APP_BASE_URL);
  } catch {
    return null;
  }
  const localHttp = baseUrl.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(baseUrl.hostname) && env.NODE_ENV !== "production";
  if ((baseUrl.protocol !== "https:" && !localHttp) || baseUrl.username || baseUrl.password ||
      baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) return null;

  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
  return {
    async sendReset(to, token) {
      const link = new URL("/reset-password.html", baseUrl);
      link.hash = `token=${token}`;
      await transport.sendMail({
        from: SMTP_FROM,
        to,
        subject: "COMDX password reset",
        text: `If you requested a COMDX password reset, open this link within 15 minutes:\n\n${link.href}\n\nIf you did not request this, ignore this email. Your password will not change.`
      });
    }
  };
}
