export function parseWaIdentifier(raw) {
  let cleaned = String(raw || '').trim();
  if (!cleaned) return null;

  const waLinkMatch = cleaned.match(/(?:wa\.me\/|phone=)([+\d\s\-().]+)/i);
  if (waLinkMatch && waLinkMatch[1]) {
    cleaned = waLinkMatch[1].trim();
  }

  if (cleaned.endsWith('@g.us')) {
    return cleaned;
  }

  if (cleaned.endsWith('@c.us') || cleaned.endsWith('@s.whatsapp.net')) {
    cleaned = cleaned.replace(/@(c\.us|s\.whatsapp\.net)$/i, '');
  }

  let digits = cleaned.replace(/[^\d]/g, '');
  if (!digits) return null;

  if (digits.startsWith('0062')) {
    digits = `62${digits.slice(4)}`;
  } else if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }

  if (digits.startsWith('620')) {
    digits = `62${digits.slice(3)}`;
  } else if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8') && digits.length >= 9 && digits.length <= 13) {
    digits = `62${digits}`;
  }

  if (digits.length < 8 || digits.length > 16) return null;
  return digits;
}

export function detectWaNumbers(rawInput) {
  const parts = String(rawInput || '')
    .split(/[,;\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    const num = parseWaIdentifier(part);
    if (num && !seen.has(num)) {
      seen.add(num);
      out.push(num);
    }
  }
  return out;
}
