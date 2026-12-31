const PASTEL_ITEM_CLASSES = [
  'bg-sky-50/85 border-sky-200/80 dark:bg-sky-900/35 dark:border-sky-700/50',
  'bg-violet-50/85 border-violet-200/80 dark:bg-violet-900/35 dark:border-violet-700/50',
  'bg-amber-50/85 border-amber-200/80 dark:bg-amber-900/35 dark:border-amber-700/50',
  'bg-teal-50/85 border-teal-200/80 dark:bg-teal-900/35 dark:border-teal-700/50',
  'bg-rose-50/85 border-rose-200/80 dark:bg-rose-900/35 dark:border-rose-700/50',
  'bg-indigo-50/85 border-indigo-200/80 dark:bg-indigo-900/35 dark:border-indigo-700/50',
] as const;

export function getPastelItemClass(index: number): string {
  return PASTEL_ITEM_CLASSES[Math.abs(index) % PASTEL_ITEM_CLASSES.length];
}

export const OWED_CARD_CLASS =
  'bg-emerald-50/85 border-emerald-200/80 dark:bg-emerald-900/35 dark:border-emerald-700/50';

export const OWE_CARD_CLASS =
  'bg-rose-50/85 border-rose-200/80 dark:bg-rose-900/35 dark:border-rose-700/50';

export function getInitials(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.split('@')[0]?.trim() || '';
  if (!source) return '?';
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
