// cn() util — clsx + tailwind-merge.
// Source: AlignUI docs — https://www.alignui.com/docs/v1.2/utils/cn (HTTP 200, fetched 2026-12-13),
// verbatim. Used instead of a plain twMerge cn because AlignUI's tv util imports `twMergeConfig`
// from here, and its typography classes (text-label-sm, text-paragraph-sm, ...) need the
// extended font-size class group below or tailwind-merge would drop them as conflicts.
// Also satisfies coss ui components, which import { cn } from this file.

import clsx, { type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

export { type ClassValue } from 'clsx';

// AlignUI Typography Classes - Dynamic Pattern Matching

const typographyConfig = {
  title: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
  label: ['xl', 'lg', 'md', 'sm', 'xs', '2xs'],
  paragraph: ['xl', 'lg', 'md', 'sm', 'xs'],
  subheading: ['md', 'sm', 'xs', '2xs'],
  doc: ['label', 'paragraph'],
};

const typographyPatterns = Object.entries(typographyConfig).flatMap(
  ([category, sizes]) => sizes.map((size) => `${category}-${size}`),
);

export const twMergeConfig = {
  extend: {
    classGroups: {
      'font-size': [
        {
          text: typographyPatterns,
        },
      ],
    },
  },
};

const customTwMerge = extendTailwindMerge(twMergeConfig);

/**
 * Utilizes `clsx` with `tailwind-merge`, use in cases of possible class conflicts.
 */
export function cn(...classes: ClassValue[]) {
  return customTwMerge(clsx(...classes));
}
