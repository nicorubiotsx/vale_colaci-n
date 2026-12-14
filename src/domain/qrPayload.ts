/**
 * Codificador y decodificador determinista de QRs para el Casino.
 * Soporta:
 * 1. Formato nativo compacto de alta velocidad: `CV1|<TOKEN>` (ej: `CV1|OVP-MAN-001`)
 * 2. QR trasero de Cédula de Identidad Chilena (Registro Civil URL con parámetro `RUN=...`)
 * 3. RUT directo o token legado en texto plano.
 */

export type DecodedQrLookup =
  | { readonly kind: 'TOKEN'; readonly token: string }
  | { readonly kind: 'RUT'; readonly rut: string }
  | { readonly kind: 'INVALID'; readonly raw: string };

export function normalizeChileanRut(input: string): string {
  const cleaned = input
    .trim()
    .toUpperCase()
    .replace(/\./g, '')
    .replace(/\s+/g, '');

  if (cleaned.includes('-')) {
    const [body, dv] = cleaned.split('-');
    if (body && dv && /^\d{6,9}$/.test(body) && /^[\dK]$/.test(dv)) {
      return `${Number(body)}-${dv}`;
    }
  }

  if (/^\d{7,9}[\dK]$/.test(cleaned)) {
    const body = cleaned.slice(0, -1);
    const dv = cleaned.slice(-1);
    return `${Number(body)}-${dv}`;
  }

  return cleaned;
}

export function isValidChileanRutFormat(input: string): boolean {
  return /^\d{6,9}-[\dK]$/.test(normalizeChileanRut(input));
}

export function encodePassQrPayload(qrToken: string): string {
  return `CV1|${qrToken.trim().toUpperCase()}`;
}

export function decodeScannedQrString(rawInput: string): DecodedQrLookup {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { kind: 'INVALID', raw: rawInput };
  }

  // 1. Formato nativo compacto CeroVales: CV1|OVP-MAN-001
  if (trimmed.toUpperCase().startsWith('CV1|')) {
    const token = trimmed.slice(4).trim().toUpperCase();
    if (token.length >= 3) {
      return { kind: 'TOKEN', token };
    }
  }

  // 2. URL de Cédula de Identidad Chilena (Registro Civil SIDIV):
  // https://portal.sidiv.registrocivil.cl/docstatus?RUN=12345678-9&type=CEDULA&serial=...
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const url = new URL(trimmed);
      const runParam =
        url.searchParams.get('RUN') ??
        url.searchParams.get('run') ??
        url.searchParams.get('rut');
      if (runParam) {
        const normalized = normalizeChileanRut(runParam);
        if (isValidChileanRutFormat(normalized)) {
          return { kind: 'RUT', rut: normalized };
        }
      }
    } catch {
      // Continuar a evaluación de texto directo
    }
  }

  // 3. RUT directo en código QR/barras de credencial existente
  const maybeRut = normalizeChileanRut(trimmed);
  if (isValidChileanRutFormat(maybeRut)) {
    return { kind: 'RUT', rut: maybeRut };
  }

  // 4. Token alfanumérico directo (ej. OVP-MAN-001)
  if (/^[A-Z0-9_-]{3,40}$/i.test(trimmed)) {
    return { kind: 'TOKEN', token: trimmed.toUpperCase() };
  }

  return { kind: 'INVALID', raw: trimmed };
}
