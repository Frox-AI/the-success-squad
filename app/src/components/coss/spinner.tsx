// Source: coss ui registry — https://coss.com/ui/r/spinner.json (HTTP 200, fetched 2026-12-13)
// Verbatim copy of files[0] (registry/default/ui/spinner.tsx) from that registry JSON.
// Adaptations: import paths only — '@/registry/default/lib/utils' -> '../../lib/utils',
// '@/registry/default/ui/<x>' -> './<x>'. No other changes.
// Registry-declared dependencies: none; registryDependencies: none.

import { Loader2Icon } from "lucide-react";
import type React from "react";
import { cn } from "../../lib/utils";

export function Spinner({
  className,
  ...props
}: React.ComponentProps<typeof Loader2Icon>): React.ReactElement {
  return (
    <Loader2Icon
      aria-label="Loading"
      className={cn("animate-spin", className)}
      role="status"
      {...props}
    />
  );
}
