const crypto = require('crypto');

const SECRET = process.env.SECRET || 'ganti-rahasia-ini';
const ADMIN_KEY = process.env.ADMIN_KEY || 'admin123';

function signToken(userId) {
  const idStr = String(userId);
  const sig = crypto.createHmac('sha256', SECRET).update(idStr).digest('hex');
  return `${idStr}.${sig}`;
}

function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token) {
    const [idPart] = token.split('.');
    if (idPart && signToken(idPart) === token) {
      req.uid = Number(idPart);
    }
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.uid) {
    return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (req.headers['x-admin-key'] !== ADMIN_KEY) {
    return res.status(403).json({ error: 'Kunci admin salah.' });
  }
  next();
}

module.exports = { signToken, optionalAuth, requireAuth, requireAdmin };
