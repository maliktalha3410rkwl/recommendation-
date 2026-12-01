function stripControlChars(str) {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    // Keep tab (9), newline (10), carriage return (13), and printable chars >= 32 (excluding DEL 127)
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      out += str[i];
    }
  }
  return out;
}

/**
 * Strip dangerous HTML tags / script blocks and control characters from string inputs.
 */
export function sanitizeString(value, maxLen = 2000) {
  if (typeof value !== 'string') return value;
  return stripControlChars(
    value
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<\/?[^>]+(>|$)/g, '')
  )
    .trim()
    .slice(0, maxLen);
}

export function sanitizeValue(value, depth = 0) {
  if (depth > 8) return value;
  if (typeof value === 'string') return sanitizeString(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'password' || k === 'confirmPassword' || k === 'currentPassword' || k === 'newPassword') {
        out[k] = typeof v === 'string' ? stripControlChars(v).slice(0, 256) : v;
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function sanitizeBodyMiddleware(req, _res, next) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req.body = sanitizeValue(req.body);
  }
  return next();
}
