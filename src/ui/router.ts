export type RouteName = 'threshold' | 'reading' | 'testimony' | 'vigil' | 'certificate' | 'archive';

export interface Parsed {
  name: RouteName;
  slug: string | null;
}

const ACTS: Record<string, RouteName> = {
  testimony: 'testimony',
  vigil: 'vigil',
  certificate: 'certificate',
};

export function parse(hash: string): Parsed {
  const parts = hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter((part) => part.length > 0)
    .map((part) => decodeURIComponent(part));

  if (parts[0] === 'archive') return { name: 'archive', slug: null };
  if (parts[0] === 'read' && parts.length >= 3) {
    const slug = `${parts[1] ?? ''}/${parts[2] ?? ''}`;
    const act = parts[3] ?? '';
    return { name: ACTS[act] ?? 'reading', slug };
  }
  return { name: 'threshold', slug: null };
}
