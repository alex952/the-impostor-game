import { describe, expect, it } from 'vitest';
import { generateQrSvg } from './qrcode';

describe('generateQrSvg', () => {
  it('returns SVG markup for a URL', async () => {
    const svg = await generateQrSvg('https://example.com');
    expect(typeof svg).toBe('string');
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it('honours a custom size', async () => {
    const svg = await generateQrSvg('https://example.com', { size: 128 });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('width="128"');
  });
});
