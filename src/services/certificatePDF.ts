import { createHash } from 'crypto';
import QRCode from 'qrcode';
import type { Database } from 'better-sqlite3';
import { PDFSigningService, type PDFSignatureMetadata } from './pdfSigning.js';

/**
 * Certificate PDF Generation Service
 *
 * Generates one-page certificate PDFs with an embedded verification QR marker.
 * The marker payload resolves to the public verification endpoint.
 *
 * Uses the `qrcode` library to produce ISO/IEC 18004 compliant QR codes that
 * are scannable by any standards-compliant reader (phone cameras, barcode apps).
 *
 * PDFs are digitally signed with RSA-2048 signatures for authenticity verification.
 */

export interface CertificateData {
  certificateNumber: string;
  masterId: string;
  assetDigestSha256: string;
  assetDigestSource?: string;
  assetTitle: string;
  creatorName: string;
  fidelityScore: number;
  precisionLevel: number;
  precisionLabel: string;
  certificationDate: string;
  technicianName: string;
  captureSessionId?: string;
  calibrationContext?: {
    colorCalibrationId?: string | null;
    targetChart?: string | null;
    profile?: string | null;
  };
  captureData: {
    lightTemperature?: number;
    colorProfile?: string;
    cameraSystem?: string;
    lensSpec?: string;
    colorAccuracyDeltaE?: number;
    resolutionPPI?: number;
  };
  qrCodeHash: string;
  qrPayload?: string;
  verificationUrl?: string;
  certificateId?: string; // For signature binding
}

type Matrix = boolean[][];

function escapePdfText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r/g, ' ')
    .replace(/\n/g, ' ');
}

function formatIsoDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString().slice(0, 10);
}

function wrapText(value: string, maxLength: number): string[] {
  const words = value.split(/\s+/).filter((word) => word.length > 0);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (candidate.length <= maxLength) {
      current = candidate;
      continue;
    }

    if (current.length > 0) {
      lines.push(current);
      current = word;
      continue;
    }

    lines.push(word.slice(0, maxLength));
    current = word.slice(maxLength);
  }

  if (current.length > 0) {
    lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

export class CertificatePDFService {
  private db?: Database;
  private signingService?: PDFSigningService;
  private logger: any;

  constructor(db?: Database, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    if (db) {
      this.signingService = new PDFSigningService(db, logger);
    }
  }

  /**
   * Generate certificate PDF and return binary buffer.
   * If database is available, PDF will be digitally signed.
   */
  async generateCertificatePDF(data: CertificateData): Promise<Buffer> {
    const qrPayload = data.qrPayload || this.buildDefaultQrPayload(data);
    const matrix = this.generateQRCodeMatrix(qrPayload);
    const content = this.buildContentStream(data, matrix, qrPayload);
    const unsignedPdf = this.wrapPdf(content, null);

    // Sign PDF if signing service is available and certificateId provided
    if (this.signingService && data.certificateId) {
      const signatureMetadata = this.signingService.signPDF(unsignedPdf, data.certificateId);
      return this.wrapPdf(content, signatureMetadata);
    }

    return unsignedPdf;
  }

  /**
   * Generate QR code as SVG data URL for non-PDF surfaces.
   * Uses ISO/IEC 18004 compliant encoding via the qrcode library.
   */
  async generateQRCode(payload: string): Promise<string> {
    const svgString = await QRCode.toString(payload, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 256,
    });
    return `data:image/svg+xml;base64,${Buffer.from(svgString, 'utf8').toString('base64')}`;
  }

  private buildDefaultQrPayload(data: CertificateData): string {
    const payload = {
      certificate_number: data.certificateNumber,
      master_id: data.masterId,
      asset_digest_sha256: data.assetDigestSha256,
      qr_code_hash: data.qrCodeHash,
      verify_url: data.verificationUrl || null,
    };

    return JSON.stringify(payload);
  }

  /**
   * Generate a standards-compliant QR code matrix using the qrcode library.
   * Returns a boolean[][] where true = dark module, false = light module.
   *
   * Uses error correction level M (15% recovery) which balances data capacity
   * with scan reliability for printed certificates.
   */
  private generateQRCodeMatrix(payload: string): Matrix {
    const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const data = qr.modules.data;

    const matrix: Matrix = [];
    for (let row = 0; row < size; row += 1) {
      const rowData: boolean[] = [];
      for (let col = 0; col < size; col += 1) {
        rowData.push(data[row * size + col] === 1);
      }
      matrix.push(rowData);
    }

    return matrix;
  }

  private buildContentStream(data: CertificateData, matrix: Matrix, qrPayload: string): string {
    const commands: string[] = [];

    const titleY = 790;
    const leftX = 48;

    commands.push('0.15 w');
    commands.push('0 0 0 RG');
    commands.push('34 34 527 774 re S');

    const addLine = (text: string, y: number, fontSize: number = 11) => {
      commands.push(`BT /F1 ${fontSize} Tf ${leftX} ${y} Td (${escapePdfText(text)}) Tj ET`);
    };

    addLine('EFA Optical Precision Certificate', titleY, 20);
    addLine(`Certificate: ${data.certificateNumber}`, titleY - 28, 12);
    addLine(`Issued: ${formatIsoDate(data.certificationDate)}`, titleY - 46, 10);

    const detailLines: string[] = [
      `Master ID: ${data.masterId}`,
      `Asset Title: ${data.assetTitle}`,
      `Creator: ${data.creatorName}`,
      `Technician: ${data.technicianName}`,
      `Fidelity Score: ${data.fidelityScore} / 100`,
      `Precision Level: ${data.precisionLevel} (${data.precisionLabel})`,
      `Asset Digest (SHA-256): ${data.assetDigestSha256}`,
      `Digest Source: ${data.assetDigestSource || 'bound_at_issue'}`,
      `Capture Session: ${data.captureSessionId || 'n/a'}`,
      `Calibration Target: ${data.calibrationContext?.targetChart || 'n/a'}`,
      `Calibration Profile: ${data.calibrationContext?.profile || data.captureData.colorProfile || 'n/a'}`,
      `Calibration ID: ${data.calibrationContext?.colorCalibrationId || 'n/a'}`,
      `Capture Light (K): ${data.captureData.lightTemperature ?? 'n/a'}`,
      `Camera System: ${data.captureData.cameraSystem || 'n/a'}`,
      `Lens Spec: ${data.captureData.lensSpec || 'n/a'}`,
      `Delta-E: ${data.captureData.colorAccuracyDeltaE ?? 'n/a'}`,
      `Resolution (PPI): ${data.captureData.resolutionPPI ?? 'n/a'}`,
      `QR Hash: ${data.qrCodeHash}`,
    ];

    let y = titleY - 82;
    for (const line of detailLines) {
      const wrapped = wrapText(line, 72);
      for (const chunk of wrapped) {
        addLine(chunk, y, 10);
        y -= 14;
      }
    }

    if (data.verificationUrl) {
      const verifyLines = wrapText(`Verify URL: ${data.verificationUrl}`, 72);
      for (const line of verifyLines) {
        addLine(line, y, 10);
        y -= 14;
      }
    }

    const payloadHash = createHash('sha256').update(qrPayload).digest('hex');
    const payloadPreview = `QR Payload SHA-256: ${payloadHash}`;
    for (const line of wrapText(payloadPreview, 72)) {
      addLine(line, y, 10);
      y -= 14;
    }

    // Render QR marker on right side.
    const qrSize = matrix.length;
    const module = 3.5;
    const qrX = 400;
    const qrTopY = 710;

    // QR marker background box.
    const qrBoxSize = qrSize * module;
    commands.push('1 1 1 rg');
    commands.push(`${qrX - 4} ${qrTopY - qrBoxSize - 4} ${qrBoxSize + 8} ${qrBoxSize + 8} re f`);
    commands.push('0 0 0 RG');
    commands.push('0.4 w');
    commands.push(`${qrX - 4} ${qrTopY - qrBoxSize - 4} ${qrBoxSize + 8} ${qrBoxSize + 8} re S`);

    commands.push('0 0 0 rg');
    for (let row = 0; row < qrSize; row += 1) {
      for (let col = 0; col < qrSize; col += 1) {
        if (!matrix[row][col]) continue;
        const x = qrX + col * module;
        const yPos = qrTopY - (row + 1) * module;
        commands.push(`${x.toFixed(2)} ${yPos.toFixed(2)} ${module.toFixed(2)} ${module.toFixed(2)} re f`);
      }
    }

    commands.push(
      `BT /F1 9 Tf ${qrX - 2} ${(qrTopY - qrBoxSize - 18).toFixed(2)} Td (Scan to verify provenance) Tj ET`,
    );

    return commands.join('\n');
  }

  private wrapPdf(contentStream: string, signatureMetadata: PDFSignatureMetadata | null): Buffer {
    const streamLength = Buffer.byteLength(contentStream, 'utf8');

    const objects: string[] = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Length ${streamLength} >>\nstream\n${contentStream}\nendstream`,
    ];

    let output = '%PDF-1.4\n';
    const offsets: number[] = [0];

    for (let i = 0; i < objects.length; i += 1) {
      offsets[i + 1] = Buffer.byteLength(output, 'utf8');
      output += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }

    const xrefStart = Buffer.byteLength(output, 'utf8');
    output += `xref\n0 ${objects.length + 1}\n`;
    output += '0000000000 65535 f \n';

    for (let i = 1; i <= objects.length; i += 1) {
      output += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }

    // Embed digital signature metadata in trailer if available
    let trailerInfo = `<< /Size ${objects.length + 1} /Root 1 0 R`;
    if (signatureMetadata) {
      const sigInfo = {
        Signature: signatureMetadata.signature,
        KeyId: signatureMetadata.keyId,
        Algorithm: signatureMetadata.algorithm,
        SignedAt: signatureMetadata.signedAt,
        DocumentHash: signatureMetadata.documentHash,
        CertificateId: signatureMetadata.certificateId,
      };
      trailerInfo += ` /Info << /DigitalSignature (${escapePdfText(JSON.stringify(sigInfo))}) >>`;
    }
    trailerInfo += ' >>';

    output += `trailer\n${trailerInfo}\nstartxref\n${xrefStart}\n%%EOF\n`;

    return Buffer.from(output, 'utf8');
  }
}

export default CertificatePDFService;
