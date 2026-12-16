import React, { useState } from 'react';
import { Printer, Share2, X } from 'lucide-react';
import { formatINR } from '../lib/api';

export interface InvoicePrintModalProps {
  sale: Record<string, any>;
  items: Record<string, any>[];
  payments: Record<string, any>[];
  storeSettings: Record<string, any> | null;
  googleSettings: Record<string, any> | null;
  onClose: () => void;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  sale,
  items,
  payments,
  storeSettings,
  googleSettings,
  onClose,
}) => {
  const [format, setFormat] = useState<'A4' | '80MM' | '58MM'>(
    (storeSettings?.defaultPrintFormat as 'A4' | '80MM' | '58MM') || '80MM',
  );

  const store = (sale.storeSnapshot && Object.keys(sale.storeSnapshot).length > 0
    ? sale.storeSnapshot
    : storeSettings) || {};

  const widthClass =
    format === '58MM' ? 'max-w-[260px] text-[11px]' : format === '80MM' ? 'max-w-[340px] text-xs' : 'max-w-[780px] text-sm';

  const handleWhatsAppShare = () => {
    const phone = (sale.customerPhone || '').replace(/\D/g, '');
    const prefix = phone.length === 10 ? `91${phone}` : phone;
    const reviewUrl = googleSettings?.reviewUrl ? `\n\nReview us on Google: ${googleSettings.reviewUrl}` : '';
    const msg =
      `*${store.businessName || 'GYAN MEDICAL STORE'}*\n` +
      `${store.shopNumber || 'Shop No. 51'}, ${store.locality || 'Gurudwara Road'}, ${store.city || 'Nanakmatta'}, ${store.state || 'Uttarakhand'}\n\n` +
      `Invoice: *${sale.invoiceNumber}*\n` +
      `Date: ${new Date(sale.createdAt).toLocaleString('en-IN')}\n` +
      `Customer: ${sale.customerName}\n` +
      `Total Amount: *${formatINR(sale.totalAmount)}*\n` +
      `Paid: ${formatINR(sale.paidAmount)}\n` +
      (Number(sale.creditAmount) > 0 ? `Balance Due (Udhar): ${formatINR(sale.creditAmount)}\n` : '') +
      `\n${store.invoiceFooterMessage || 'Thank you for choosing us!'}` +
      reviewUrl;

    const url = prefix
      ? `https://wa.me/${prefix}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 overflow-y-auto">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[95vh] flex flex-col">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 p-4 border-b border-slate-200 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-800">Invoice Preview</span>
            <div className="flex rounded-lg border border-slate-300 overflow-hidden text-xs font-semibold">
              {(['A4', '80MM', '58MM'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  className={`px-3 py-1.5 ${format === f ? 'bg-teal-700 text-white' : 'bg-white text-slate-700'}`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleWhatsAppShare}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              <Share2 className="w-4 h-4" /> WhatsApp Share
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
            >
              <Printer className="w-4 h-4" /> Print
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-200"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto flex justify-center bg-slate-100 print:bg-white print:p-0">
          <div className={`bg-white p-4 border border-slate-300 print:border-0 w-full ${widthClass}`}>
            <div className="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
              {store.logoDataUrl && (
                <img src={store.logoDataUrl} alt="Store Logo" className="h-12 mx-auto mb-1 object-contain" />
              )}
              <h2 className="font-extrabold text-base tracking-wide">
                {store.businessName || 'GYAN MEDICAL STORE'}
              </h2>
              <p className="leading-tight">
                {[store.shopNumber || 'Shop No. 51', store.locality || 'Gurudwara Road', store.city || 'Nanakmatta', store.state || 'Uttarakhand', store.country || 'India', store.postalCode]
                  .filter(Boolean)
                  .join(', ')}
              </p>
              {store.phone && <p>Phone: {store.phone}</p>}
              {store.gstin && <p>GSTIN: {store.gstin}</p>}
              {store.drugLicence && <p>DL No: {store.drugLicence}</p>}
              <p className="font-bold mt-1 uppercase">
                {sale.billingMode === 'GST' ? 'TAX INVOICE (GST)' : 'RETAIL INVOICE'}
              </p>
            </div>

            <div className="flex justify-between text-[11px] mb-2 border-b border-dashed border-slate-400 pb-2">
              <div>
                <div><strong>Inv:</strong> {sale.invoiceNumber}</div>
                <div><strong>Customer:</strong> {sale.customerName}</div>
                {sale.customerPhone && <div><strong>Mob:</strong> {sale.customerPhone}</div>}
                {sale.doctorName && <div><strong>Dr:</strong> {sale.doctorName}</div>}
              </div>
              <div className="text-right">
                <div>{new Date(sale.createdAt).toLocaleDateString('en-IN')}</div>
                <div>{new Date(sale.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
              </div>
            </div>

            <table className="w-full border-collapse mb-2">
              <thead>
                <tr className="border-b border-slate-400 text-left">
                  <th className="py-1">Item / Batch / Exp</th>
                  <th className="py-1 text-right">Qty</th>
                  <th className="py-1 text-right">Rate</th>
                  <th className="py-1 text-right">Amt</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id} className="border-b border-dotted border-slate-300">
                    <td className="py-1 pr-1">
                      <div className="font-semibold">{it.productName}</div>
                      <div className="text-[10px] text-slate-600">
                        B:{it.batchNumber} | Exp:{String(it.expiryDate).slice(0, 7)}
                        {sale.billingMode === 'GST' ? ` | GST ${it.gstRate}%` : ''}
                      </div>
                    </td>
                    <td className="py-1 text-right align-top">{it.quantity}</td>
                    <td className="py-1 text-right align-top">{Number(it.sellingPrice).toFixed(2)}</td>
                    <td className="py-1 text-right align-top font-semibold">{Number(it.totalAmount).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-dashed border-slate-400 pt-2 space-y-0.5 text-right">
              <div>Subtotal: {formatINR(sale.subtotalAmount)}</div>
              {Number(sale.discountAmount) > 0 && (
                <div>Discount: -{formatINR(sale.discountAmount)}</div>
              )}
              {sale.billingMode === 'GST' && (
                <div className="text-[10px] text-slate-600">
                  Taxable: {formatINR(sale.taxableAmount)} | CGST: {formatINR(sale.cgstAmount)} | SGST: {formatINR(sale.sgstAmount)}
                  {Number(sale.igstAmount) > 0 ? ` | IGST: ${formatINR(sale.igstAmount)}` : ''}
                </div>
              )}
              <div className="text-sm font-extrabold border-t border-slate-400 pt-1">
                GRAND TOTAL: {formatINR(sale.totalAmount)}
              </div>
              <div className="text-[11px]">
                Paid ({payments.map((p) => p.paymentMode).join(', ')}): {formatINR(sale.paidAmount)}
                {Number(sale.creditAmount) > 0 ? ` | Credit Due: ${formatINR(sale.creditAmount)}` : ''}
              </div>
            </div>

            <div className="border-t border-dashed border-slate-400 mt-3 pt-2 text-center">
              <p className="font-bold">{store.businessName || 'GYAN MEDICAL STORE'}</p>
              <p className="italic mb-2">{store.invoiceFooterMessage || 'Thank you for choosing us!'}</p>

              <div className="flex items-start justify-center gap-4 flex-wrap">
                {store.upiQrDataUrl && (
                  <div className="flex flex-col items-center">
                    <img src={store.upiQrDataUrl} alt="UPI QR" className="w-24 h-24 object-contain border border-slate-200 p-0.5" />
                    <span className="text-[10px] font-semibold mt-0.5">Scan to Pay</span>
                  </div>
                )}
                {googleSettings?.showReviewQrOnInvoice && googleSettings?.reviewQrDataUrl && (
                  <div className="flex flex-col items-center">
                    <img src={googleSettings.reviewQrDataUrl} alt="Google Review QR" className="w-24 h-24 object-contain border border-slate-200 p-0.5" />
                    <span className="text-[10px] font-semibold mt-0.5">Scan to Review Us on Google</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
