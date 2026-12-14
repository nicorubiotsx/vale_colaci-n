import JSZip from 'jszip';
import QRCode from 'qrcode';
import { encodePassQrPayload } from '../../../domain/qrPayload';
import type { Area, Category, QrPass } from '../../../domain/schemas';

export async function generateQrDataUrl(qrToken: string): Promise<string> {
  return QRCode.toDataURL(encodePassQrPayload(qrToken), {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 340,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

async function drawWhatsappPassCardCanvas(
  pass: QrPass,
  category: Category,
  area: Area,
): Promise<HTMLCanvasElement | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 780;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Fondo blanco redondeado
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 600, 780);

  // Franja superior con color de la Categoría
  ctx.fillStyle = category.color;
  ctx.fillRect(0, 0, 600, 150);

  // Texto Categoría
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PASE PERMANENTE CASINO · CERO VALES', 300, 48);

  ctx.font = '900 32px system-ui, -apple-system, sans-serif';
  ctx.fillText(category.name.toUpperCase(), 300, 95);

  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`ÁREA: ${area.name.toUpperCase()}`, 300, 132);

  // Imagen QR centrada de alto contraste
  const qrDataUrl = await QRCode.toDataURL(encodePassQrPayload(pass.qrToken), {
    errorCorrectionLevel: 'H',
    margin: 2,
    width: 380,
  });

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('No se pudo renderizar QR'));
    img.src = qrDataUrl;
  });

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(95, 185, 410, 410);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(95, 185, 410, 410);
  ctx.drawImage(img, 110, 200, 380, 380);

  // Nombre trabajador / Pase
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(pass.label, 300, 650);

  if (pass.rut) {
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`RUT: ${pass.rut} (Compatible con Cédula)`, 300, 686);
  }

  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`CÓDIGO: ${pass.qrToken} · USO PERSONAL DIARIO`, 300, 735);

  return canvas;
}

/**
 * Genera el PNG en memoria (Blob) de una tarjeta WhatsApp (600x780 px).
 */
export async function renderWhatsappPassCardBlob(
  pass: QrPass,
  category: Category,
  area: Area,
): Promise<Blob | null> {
  const canvas = await drawWhatsappPassCardCanvas(pass, category, area);
  if (!canvas) return null;
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Genera una tarjeta PNG lista para enviar por WhatsApp al trabajador (600x780 px).
 */
export async function downloadWhatsappPassCardPng(
  pass: QrPass,
  category: Category,
  area: Area,
): Promise<void> {
  const canvas = await drawWhatsappPassCardCanvas(pass, category, area);
  if (!canvas) return;

  const link = document.createElement('a');
  link.download = `Pase_QR_${pass.qrToken}_${sanitizeFileSegment(pass.label)}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

/**
 * Empaqueta múltiples tarjetas PNG WhatsApp en un archivo ZIP descargable.
 */
export async function downloadPassesZip(
  entries: Array<{ pass: QrPass; category: Category; area: Area }>,
  zipFileName = 'Tarjetas_QR_WhatsApp.zip',
): Promise<number> {
  if (entries.length === 0) return 0;
  const zip = new JSZip();
  let count = 0;

  for (const entry of entries) {
    const blob = await renderWhatsappPassCardBlob(
      entry.pass,
      entry.category,
      entry.area,
    );
    if (!blob) continue;
    const catFolder = sanitizeFileSegment(entry.category.name) || 'General';
    const areaFolder = sanitizeFileSegment(entry.area.name) || 'Area';
    const fileName = `Pase_QR_${entry.pass.qrToken}_${sanitizeFileSegment(entry.pass.label) || 'Trabajador'}.png`;
    zip.file(`${catFolder}/${areaFolder}/${fileName}`, blob);
    count += 1;
  }

  if (count === 0) return 0;

  const content = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = zipFileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return count;
}
