// SEED Design snippet: https://github.com/daangn/seed-design/blob/dev/docs/registry/react/ui/progress-circle.tsx (Apache-2.0)
"use client";

import { ProgressCircle as SeedProgressCircle } from "@seed-design/react";
import * as React from "react";

export interface ProgressCircleProps
  extends Omit<SeedProgressCircle.RootProps, "children" | "asChild"> {}

/**
 * @see https://seed-design.io/react/components/progress-circle
 */
export const ProgressCircle = React.forwardRef<SVGSVGElement, ProgressCircleProps>((props, ref) => {
  return (
    <SeedProgressCircle.Root ref={ref} {...props}>
      <SeedProgressCircle.Track />
      <SeedProgressCircle.Range />
    </SeedProgressCircle.Root>
  );
});

ProgressCircle.displayName = "ProgressCircle";
