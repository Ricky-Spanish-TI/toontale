import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "flex h-14 w-full rounded-2xl border-2 border-ink bg-card px-4 text-lg text-ink shadow-[4px_4px_0_#241910] outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-leaf",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
