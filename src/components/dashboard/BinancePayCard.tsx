'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Heart, Maximize2, X } from 'lucide-react';

interface BinancePayCardProps {
  qrImageSrc?: string;
  payLabel?: string;
}

export function BinancePayCard({
  qrImageSrc = '/images/binance-pay-qr.jpeg',
  payLabel = 'SCrypto_JC',
}: BinancePayCardProps) {
  const [copied, setCopied] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomOpen]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payLabel);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable in some browsers
    }
  };

  return (
    <>
      <section
        aria-label="Apoya Vocaverso con Binance Pay"
        className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-5"
      >
        <div className="space-y-2.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-text)]">
            <Heart className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
            <span>Apoyo voluntario</span>
          </div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Apoya el desarrollo de Vocaverso con Binance Pay
          </h2>
          <p className="text-sm text-[var(--text-muted)] max-w-xl leading-relaxed">
            Vocaverso es gratuito. Si te ayuda a aprender idiomas cada día, puedes
            hacer un aporte voluntario del monto que quieras escaneando el código QR
            desde la app de Binance.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {payLabel && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
                <span>Usuario:</span>
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  {payLabel}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label={`Copiar usuario de Binance Pay ${payLabel}`}
                  className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:opacity-80 font-medium transition-opacity"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-default)] hover:border-[#F97316] text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ampliar QR</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          aria-label="Ampliar código QR de Binance Pay"
          className="group shrink-0 self-start sm:self-center rounded-xl bg-white p-2 border border-[var(--border-default)] hover:border-[#F97316] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrImageSrc}
            alt={`Código QR de Binance Pay para apoyar a Vocaverso (${payLabel})`}
            className="w-32 h-32 sm:w-36 sm:h-36 object-contain rounded-lg"
          />
        </button>
      </section>

      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Código QR de Binance Pay"
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-[var(--shadow-modal)] max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  Binance Pay
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Escanea desde la app de Binance · {payLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Cerrar código QR"
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-white rounded-xl p-3 border border-[var(--border-default)] flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrImageSrc}
                alt={`Código QR ampliado de Binance Pay (${payLabel})`}
                className="w-full max-w-[300px] h-auto object-contain rounded-lg"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--text-muted)]">
                Aporte voluntario · monto libre
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-medium transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copiar {payLabel}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
