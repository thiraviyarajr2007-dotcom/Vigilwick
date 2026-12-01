import { describe, expect, it } from 'vitest';
import type { KitFile } from '../../core/types';
import { crc32, zipStore } from '../zip';

const files: KitFile[] = [
  { path: 'TRIAGE.md', content: '# Triage\n\nStart with the oldest issue.\n' },
  { path: '.github/workflows/revive.yml', content: 'name: revive\non: workflow_dispatch\n' },
  { path: 'MAINTENANCE.md', content: '# Maintenance\n\nKeep the record.\n' },
];

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

function u16(bytes: Uint8Array, at: number): number {
  return (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
}

function u32(bytes: Uint8Array, at: number): number {
  return (
    ((bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16) | ((bytes[at + 3] ?? 0) << 24)) >>>
    0
  );
}

const decoder = new TextDecoder();

describe('crc32', () => {
  it('matches the published check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('zipStore', () => {
  it('writes a store-only archive with one entry per file', async () => {
    const bytes = await bytesOf(zipStore(files, '2026-11-23'));

    expect(u32(bytes, 0)).toBe(0x04034b50);
    expect(u16(bytes, 6)).toBe(0x0800);

    const end = bytes.length - 22;
    expect(u32(bytes, end)).toBe(0x06054b50);
    expect(u16(bytes, end + 8)).toBe(files.length);
    expect(u16(bytes, end + 10)).toBe(files.length);

    const centralSize = u32(bytes, end + 12);
    const centralStart = u32(bytes, end + 16);
    expect(centralStart + centralSize).toBe(end);
    expect(u32(bytes, centralStart)).toBe(0x02014b50);

    const nameLength = u16(bytes, centralStart + 28);
    const name = decoder.decode(bytes.subarray(centralStart + 46, centralStart + 46 + nameLength));
    expect(name).toBe(files[0]?.path);
  });

  it('stores the exact UTF-8 contents and their checksums', async () => {
    const bytes = await bytesOf(zipStore(files, '2026-11-23'));
    const localHeaderLength = 30 + (files[0]?.path.length ?? 0);
    const data = bytes.subarray(localHeaderLength, localHeaderLength + (files[0]?.content.length ?? 0));

    expect(decoder.decode(data)).toBe(files[0]?.content);
    expect(u32(bytes, 14)).toBe(crc32(data));
    expect(u32(bytes, 18)).toBe(data.length);
    expect(u32(bytes, 22)).toBe(data.length);
  });

  it('is byte-for-byte deterministic for the same kit and day', async () => {
    const a = await bytesOf(zipStore(files, '2026-11-23'));
    const b = await bytesOf(zipStore(files, '2026-11-23'));
    expect(a.length).toBe(b.length);
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});
