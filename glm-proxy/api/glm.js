/* Vercel 适配器：把 Node 的 req/res 交给平台无关的 glm-core。 */
import glmCore from "../lib/glm-core.cjs";

function queryOf(req) {
  const fromUrl = Object.fromEntries(new URL(req.url || "/", "http://localhost").searchParams);
  return { ...fromUrl, ...(req.query && typeof req.query === "object" ? req.query : {}) };
}

export default async function handler(req, res) {
  const fwd = req.headers["x-forwarded-for"];
  const clientIp = Array.isArray(fwd) ? fwd[0] : String(fwd || "").split(",")[0];

  const result = await glmCore.handleHttp({
    method: req.method,
    headers: req.headers,
    body: req.body,
    query: queryOf(req),
    clientIp,
  });

  for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
  res.status(result.status);
  if (result.body) res.send(result.body);
  else res.end();
}
