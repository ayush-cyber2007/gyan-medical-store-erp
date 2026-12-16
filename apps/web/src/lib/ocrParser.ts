export interface ParsedMedicineOcr {
  rawText: string;
  productName: string;
  batchNumber: string;
  expiryDate: string;
  mfgDate: string;
  mrp: number | null;
  uncertainFields: string[];
}

export interface ParsedInvoiceOcr {
  rawText: string;
  gstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number | null;
  uncertainFields: string[];
}

export function parseMedicinePackageOcr(text: string): ParsedMedicineOcr {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);

  const batchMatch = text.match(/(?:B\.?\s*No\.?|Batch\s*No\.?|BATCH)[:\s-]*([A-Z0-9-]{3,16})/i);
  const expMatch = text.match(/(?:EXP\.?|Expiry|EXP\s*DT)[:\s-]*(\d{2}[\/-]\d{2,4}|\d{4}[\/-]\d{2})/i);
  const mfgMatch = text.match(/(?:MFG\.?|Mfd)[:\s-]*(\d{2}[\/-]\d{2,4}|\d{4}[\/-]\d{2})/i);
  const mrpMatch = text.match(/(?:MRP|M\.R\.P\.?|Rs\.?)[:\s₹]*([0-9]+(?:\.[0-9]{1,2})?)/i);

  const productName =
    lines.find((l) => !/(B\.?No|EXP|MFG|MRP|BATCH|RS\.?)/i.test(l) && l.length >= 3) || '';

  const uncertainFields: string[] = [];
  if (!productName) uncertainFields.push('productName');
  if (!batchMatch?.[1]) uncertainFields.push('batchNumber');
  if (!expMatch?.[1]) uncertainFields.push('expiryDate');
  if (!mrpMatch?.[1]) uncertainFields.push('mrp');

  return {
    rawText: text,
    productName,
    batchNumber: batchMatch?.[1]?.toUpperCase() || '',
    expiryDate: expMatch?.[1] || '',
    mfgDate: mfgMatch?.[1] || '',
    mrp: mrpMatch?.[1] ? Number(mrpMatch[1]) : null,
    uncertainFields,
  };
}

export function parseSupplierInvoiceOcr(text: string): ParsedInvoiceOcr {
  const gstinMatch = text.match(/\b(\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}Z[A-Z\d]{1})\b/);
  const invMatch = text.match(/(?:Inv(?:oice)?\s*No\.?|Bill\s*No\.?)[:\s#-]*([A-Z0-9\/-]{3,25})/i);
  const dateMatch = text.match(/(\d{2}[\/-]\d{2}[\/-]\d{4}|\d{4}-\d{2}-\d{2})/);
  const totalMatch = text.match(/(?:Grand\s*Total|Net\s*Amount|Total)[:\s₹Rs.]*([0-9]+(?:\.[0-9]{1,2})?)/i);

  const uncertainFields: string[] = [];
  if (!invMatch?.[1]) uncertainFields.push('invoiceNumber');
  if (!dateMatch?.[1]) uncertainFields.push('invoiceDate');
  if (!totalMatch?.[1]) uncertainFields.push('totalAmount');

  return {
    rawText: text,
    gstin: gstinMatch?.[1] || '',
    invoiceNumber: invMatch?.[1] || '',
    invoiceDate: dateMatch?.[1] || '',
    totalAmount: totalMatch?.[1] ? Number(totalMatch[1]) : null,
    uncertainFields,
  };
}
