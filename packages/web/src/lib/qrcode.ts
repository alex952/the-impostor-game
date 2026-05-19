import QRCode from 'qrcode';

export interface GenerateQrSvgOptions {
  size?: number;
}

const DEFAULT_SIZE = 256;

export async function generateQrSvg(url: string, options?: GenerateQrSvgOptions): Promise<string> {
  const size = options?.size ?? DEFAULT_SIZE;
  return QRCode.toString(url, {
    type: 'svg',
    width: size,
    errorCorrectionLevel: 'M'
  });
}
