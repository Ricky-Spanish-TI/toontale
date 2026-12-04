import * as React from "react";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "flex min-h-32 w-full rounded-2xl border-2 border-ink bg-card px-4 py-3 text-lg leading-relaxed text-ink shadow-[4px_4px_0_#241910] outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-leaf",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
