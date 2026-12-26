// On Render every request passes through Cloudflare, so req.ip can be a proxy address that many visitors
// share. Cloudflare sets this header itself and overwrites anything the visitor sends.
export function clientIp(req) {
  return (process.env.RENDER === "true" && req.get("cf-connecting-ip")) || req.ip;
}
