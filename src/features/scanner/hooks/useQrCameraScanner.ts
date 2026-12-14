import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats: string[] }): NativeBarcodeDetector;
}

interface UseQrCameraScannerOptions {
  readonly enabled: boolean;
  readonly paused: boolean;
  readonly onDetect: (rawQr: string) => void;
}

/**
 * Hook React 19 StrictMode-safe para lectura continua de QR desde cámara trasera.
 * - Usa aceleración nativa por GPU (`BarcodeDetector`) en Android Chrome / Safari moderno.
 * - Fallback automático a `jsQR` en navegadores de escritorio.
 * - Anti-rebote inteligente: bloquea 3 seg el MISMO código recién leído para evitar
 *   falsos "QR YA USADO" mientras la persona baja la mano, pero permite leer otro QR
 *   distinto de la fila de inmediato (0 ms de espera entre personas distintas).
 */
export function useQrCameraScanner({
  enabled,
  paused,
  onDetect,
}: UseQrCameraScannerOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastReadRef = useRef<{ value: string; timestamp: number }>({
    value: '',
    timestamp: 0,
  });
  const onDetectRef = useRef(onDetect);
  useEffect(() => {
    onDetectRef.current = onDetect;
  }, [onDetect]);

  // La pausa solo detiene la LECTURA, nunca apaga la cámara (evita parpadeos y re-permisos)
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const [retryKey, setRetryKey] = useState(0);
  const retryCamera = useCallback(() => {
    setRetryKey((k) => k + 1);
  }, []);

  const [internalStatus, setInternalStatus] = useState<
    'idle' | 'starting' | 'active' | 'denied' | 'unsupported'
  >('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const cameraStatus = enabled ? internalStatus : 'idle';

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Dispositivo no soporta cambio de linterna en vivo
    }
  }, [torchOn]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastFrameTime = 0;

    const DetectorClass = (
      window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
    ).BarcodeDetector;
    const nativeDetector = DetectorClass
      ? new DetectorClass({ formats: ['qr_code'] })
      : null;

    async function startCamera() {
      await Promise.resolve();
      if (cancelled) return;

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setInternalStatus('unsupported');
        setCameraError(
          window.isSecureContext
            ? 'Este navegador no permite usar la cámara. Prueba con Chrome o Safari actualizado.'
            : 'La cámara requiere HTTPS. Abre el link que empieza con https:// (no http://).',
        );
        return;
      }

      setInternalStatus('starting');
      setCameraError(null);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track && 'getCapabilities' in track) {
          const caps = track.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(caps.torch));
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          await video.play();
        }

        setInternalStatus('active');

        const scanLoop = async (now: number) => {
          if (cancelled) return;

          if (!pausedRef.current && now - lastFrameTime >= 90) {
            lastFrameTime = now;
            const v = videoRef.current;

            if (v && v.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
              let detectedValue: string | null = null;

              if (nativeDetector) {
                try {
                  const codes = await nativeDetector.detect(v);
                  if (codes[0]?.rawValue) {
                    detectedValue = codes[0].rawValue;
                  }
                } catch {
                  // Fallback a canvas si falla un frame
                }
              }

              if (!detectedValue) {
                let canvas = canvasRef.current;
                if (!canvas) {
                  canvas = document.createElement('canvas');
                  canvasRef.current = canvas;
                }
                const targetW = Math.min(640, v.videoWidth);
                const scale = targetW / v.videoWidth;
                const targetH = Math.floor(v.videoHeight * scale);
                canvas.width = targetW;
                canvas.height = targetH;

                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(v, 0, 0, targetW, targetH);
                  const imageData = ctx.getImageData(0, 0, targetW, targetH);
                  const qr = jsQR(imageData.data, targetW, targetH, {
                    inversionAttempts: 'dontInvert',
                  });
                  if (qr?.data) {
                    detectedValue = qr.data;
                  }
                }
              }

              if (detectedValue) {
                const trimmed = detectedValue.trim();
                const nowMs = Date.now();
                const isSameWithinCooldown =
                  trimmed === lastReadRef.current.value &&
                  nowMs - lastReadRef.current.timestamp < 3200;

                if (trimmed.length > 0 && !isSameWithinCooldown) {
                  lastReadRef.current = { value: trimmed, timestamp: nowMs };
                  onDetectRef.current(trimmed);
                }
              }
            }
          }

          rafId = window.requestAnimationFrame((ts) => {
            void scanLoop(ts);
          });
        };

        rafId = window.requestAnimationFrame((ts) => {
          void scanLoop(ts);
        });
      } catch (err) {
        if (cancelled) return;
        setInternalStatus('denied');
        const name = err instanceof Error ? err.name : '';
        setCameraError(
          name === 'NotAllowedError'
            ? 'Permiso de cámara denegado. Toca el candado de la barra de direcciones → Permisos → Cámara: Permitir, y luego "Reintentar".'
            : name === 'NotReadableError'
              ? 'La cámara está siendo usada por otra app. Ciérrala y toca "Reintentar".'
              : name === 'NotFoundError'
                ? 'No se encontró ninguna cámara en este dispositivo.'
                : `No se pudo acceder a la cámara${err instanceof Error ? `: ${err.message}` : ''}.`,
        );
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setTorchOn(false);
    };
  }, [enabled, retryKey]);

  return {
    videoRef,
    cameraStatus,
    cameraError,
    torchSupported,
    torchOn,
    toggleTorch,
    retryCamera,
  };
}
