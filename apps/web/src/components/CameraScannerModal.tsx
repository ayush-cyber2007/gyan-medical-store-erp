import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/library';
import Tesseract from 'tesseract.js';
import { Camera, CheckCircle2, Mic, ScanLine, Upload, X } from 'lucide-react';
import {
  parseMedicinePackageOcr,
  parseSupplierInvoiceOcr,
  type ParsedInvoiceOcr,
  type ParsedMedicineOcr,
} from '../lib/ocrParser';

export type ScannerMode = 'BARCODE' | 'PACKAGE_OCR' | 'INVOICE_OCR';

interface CameraScannerModalProps {
  initialMode?: ScannerMode;
  onBarcodeDetected?: (code: string, spokenQty?: number) => void;
  onPackageOcrResult?: (parsed: ParsedMedicineOcr) => void;
  onInvoiceOcrResult?: (parsed: ParsedInvoiceOcr) => void;
  onClose: () => void;
}

export const CameraScannerModal: React.FC<CameraScannerModalProps> = ({
  initialMode = 'BARCODE',
  onBarcodeDetected,
  onPackageOcrResult,
  onInvoiceOcrResult,
  onClose,
}) => {
  const [mode, setMode] = useState<ScannerMode>(initialMode);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [lastDetected, setLastDetected] = useState('');
  const [spokenQty, setSpokenQty] = useState<number>(1);
  const [listeningQty, setListeningQty] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      setCameraError('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera API is unavailable on this browser/origin. You can upload an image or type a barcode below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        if (mode === 'BARCODE' && videoRef.current) {
          const reader = new BrowserMultiFormatReader();
          readerRef.current = reader;
          const scanLoop = async () => {
            while (active && videoRef.current) {
              try {
                const result = await reader.decodeFromVideoElement(videoRef.current);
                if (result && active) {
                  const text = result.getText();
                  setLastDetected(text);
                  if ('speechSynthesis' in window) {
                    window.speechSynthesis.speak(
                      new SpeechSynthesisUtterance(`Scanned ${text}`),
                    );
                  }
                  onBarcodeDetected?.(text, spokenQty);
                  break;
                }
              } catch {
                await new Promise((r) => setTimeout(r, 250));
              }
            }
          };
          scanLoop();
        }
      } catch (err) {
        setCameraError(
          `Camera permission denied or unavailable (${(err as Error).message}). Use image upload or manual barcode entry below.`,
        );
      }
    };

    startCamera();

    return () => {
      active = false;
      readerRef.current?.reset();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [mode]);

  const runOcrOnSource = async (source: HTMLCanvasElement | File) => {
    setOcrLoading(true);
    setOcrProgress(0);
    try {
      const result = await Tesseract.recognize(source, 'eng', {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setOcrProgress(Math.round(m.progress * 100));
          }
        },
      });
      const text = result.data.text || '';
      if (mode === 'INVOICE_OCR') {
        onInvoiceOcrResult?.(parseSupplierInvoiceOcr(text));
      } else {
        onPackageOcrResult?.(parseMedicinePackageOcr(text));
      }
    } catch (err) {
      setCameraError(`OCR failed: ${(err as Error).message}`);
    } finally {
      setOcrLoading(false);
    }
  };

  const handleCaptureOcr = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const v = videoRef.current;
    const c = canvasRef.current;
    c.width = v.videoWidth || 640;
    c.height = v.videoHeight || 480;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    runOcrOnSource(c);
  };

  const handleVoiceQty = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    const rec = new SpeechRec();
    rec.lang = 'hi-IN';
    setListeningQty(true);
    rec.onresult = (e: any) => {
      const t = (e.results?.[0]?.[0]?.transcript || '').toLowerCase();
      const num = t.match(/\d+/)?.[0];
      if (num) setSpokenQty(Math.max(1, Number(num)));
      else if (t.includes('do') || t.includes('two')) setSpokenQty(2);
      else if (t.includes('teen') || t.includes('three')) setSpokenQty(3);
      else if (t.includes('paanch') || t.includes('five')) setSpokenQty(5);
      setListeningQty(false);
    };
    rec.onerror = () => setListeningQty(false);
    rec.onend = () => setListeningQty(false);
    rec.start();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3">
      <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2 font-extrabold text-base">
            <Camera className="w-5 h-5 text-teal-600" /> Universal AI Camera Scanner
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'BARCODE', label: 'Barcode / QR' },
              { id: 'PACKAGE_OCR', label: 'Medicine Box / Strip OCR' },
              { id: 'INVOICE_OCR', label: 'Supplier Invoice OCR' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id as ScannerMode)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  mode === m.id
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white dark:bg-slate-900 border-slate-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {cameraError ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              {cameraError}
            </div>
          ) : (
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center">
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
              <div className="absolute inset-x-8 top-1/2 h-0.5 bg-emerald-400/80 animate-pulse" />
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />

          {lastDetected && (
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> Detected: {lastDetected}
            </div>
          )}

          {ocrLoading && (
            <div className="p-2.5 rounded-xl bg-teal-50 text-teal-800 text-xs font-bold">
              Running local OCR... {ocrProgress}%
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {mode !== 'BARCODE' && !cameraError && (
              <button
                type="button"
                disabled={ocrLoading}
                onClick={handleCaptureOcr}
                className="flex-1 py-2.5 rounded-xl bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ScanLine className="w-4 h-4" /> Capture &amp; Extract Text
              </button>
            )}

            {mode !== 'BARCODE' && (
              <label className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold cursor-pointer flex items-center gap-1.5">
                <Upload className="w-4 h-4" /> Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) runOcrOnSource(f);
                  }}
                />
              </label>
            )}

            {mode === 'BARCODE' && (
              <button
                type="button"
                onClick={handleVoiceQty}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                  listeningQty ? 'bg-red-600 text-white' : 'bg-indigo-50 text-indigo-700'
                }`}
              >
                <Mic className="w-4 h-4" /> Voice Qty: {spokenQty}
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                onBarcodeDetected?.(manualCode.trim(), spokenQty);
                setManualCode('');
              }
            }}
            className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-700"
          >
            <input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="USB scanner / manual barcode or GMS-CARD code..."
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold">
              Submit
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
