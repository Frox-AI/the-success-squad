// Source: coss ui registry — https://coss.com/ui/r/kbd.json (HTTP 200, fetched 2026-12-13)
// Verbatim copy of files[0] (registry/default/ui/kbd.tsx) from that registry JSON.
// Adaptations: import paths only — '@/registry/default/lib/utils' -> '../../lib/utils',
// '@/registry/default/ui/<x>' -> './<x>'. No other changes.
// Registry-declared dependencies: none; registryDependencies: none.

import type * as React from "react";
import { cn } from "../../lib/utils";

export function Kbd({
  className,
  ...props
}: React.ComponentProps<"kbd">): React.ReactElement {
  return (
    <kbd
      className={cn(
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-1 rounded-[.25rem] bg-muted px-1 font-medium font-sans text-muted-foreground text-xs [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      data-slot="kbd"
      {...props}
    />
  );
}

export function KbdGroup({
  className,
  ...props
}: React.ComponentProps<"kbd">): React.ReactElement {
  return (
    <kbd
      className={cn("inline-flex items-center gap-1", className)}
      data-slot="kbd-group"
      {...props}
    />
  );
}
