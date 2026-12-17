// Source: AlignUI docs — https://www.alignui.com/docs/v1.2/utils/tv (HTTP 200, fetched 2026-12-13)
// Verbatim copy of the util source shown in that page's code block. Required by alignui/input.tsx and/or alignui/select.tsx.
// Adaptations: import paths only ('@/utils/cn' -> '../utils').

import { createTV } from 'tailwind-variants/config'; // v4: twMergeConfig only supported via /config entry (runtime crash fix 2026-12-13)

import { twMergeConfig } from '../utils';

export type { VariantProps, ClassValue } from 'tailwind-variants';

export const tv = createTV({
  twMergeConfig,
});
