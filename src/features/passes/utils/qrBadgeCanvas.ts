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

/**
 * Genera una tarjeta PNG lista para enviar por WhatsApp al trabajador (600x780 px).
 */
export async function downloadWhatsappPassCardPng(
  pass: QrPass,
  category: Category,
  area: Area,
): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 780;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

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

  const link = document.createElement('a');
  link.download = `Pase_QR_${pass.qrToken}_${pass.label.replace(/\s+/g, '_')}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
