import React from 'react';
import { parseWaIdentifier } from '../lib/phone';

/**
 * Displays live normalized WhatsApp number detection feedback below an input.
 */
export default function WaNumberHint({ value, multiple = false, emptyHint = '' }) {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    if (!emptyHint) return null;
    return (
      <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
        {emptyHint}
      </div>
    );
  }

  const tokens = multiple
    ? trimmed.split(/[,;\n|]+/).map((part) => part.trim()).filter(Boolean)
    : [trimmed];

  const detected = [];
  const seen = new Set();
  const invalid = [];

  for (const token of tokens) {
    const normalized = parseWaIdentifier(token);
    if (normalized) {
      if (!seen.has(normalized)) {
        seen.add(normalized);
        detected.push(normalized);
      }
    } else {
      invalid.push(token);
    }
  }

  if (detected.length > 0 && invalid.length === 0) {
    return (
      <div style={{ fontSize: 11.5, color: '#047857', marginTop: 4, lineHeight: 1.4 }}>
        ✓ Terdeteksi{multiple && detected.length > 1 ? ` (${detected.length})` : ''}:{' '}
        <span className="mono">{detected.join(', ')}</span>
      </div>
    );
  }

  if (detected.length > 0 && invalid.length > 0) {
    return (
      <div style={{ fontSize: 11.5, color: '#b45309', marginTop: 4, lineHeight: 1.4 }}>
        ✓ Terdeteksi: <span className="mono">{detected.join(', ')}</span> · Format belum valid:{' '}
        <span className="mono">{invalid.join(', ')}</span>
      </div>
    );
  }

  return (
    <div style={{ fontSize: 11.5, color: '#dc2626', marginTop: 4, lineHeight: 1.4 }}>
      Format nomor WA belum valid. Contoh: 62822..., +62 822..., 0822-..., 0822 82...
    </div>
  );
}
