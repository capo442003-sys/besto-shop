/** Limite les tentatives de connexion par IP (mémoire locale). */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 25;
const store = new Map();

/**
 * IP réelle du client : req.ip tient compte du proxy de confiance (« trust proxy »)
 * et ne peut pas être falsifiée via un en-tête X-Forwarded-For envoyé par le client.
 */
function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function loginRateLimit(req, res, next) {
  const ip = clientIp(req);
  const now = Date.now();
  let entry = store.get(ip);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    store.set(ip, entry);
  }
  entry.count += 1;
  if (entry.count > MAX_ATTEMPTS) {
    return res.status(429).json({
      message: 'Trop de tentatives de connexion. Réessayez dans quelques minutes.',
    });
  }
  next();
}

/** Réinitialise le compteur après une connexion réussie. */
export function clearLoginAttempts(req) {
  store.delete(clientIp(req));
}
