import { Spinner } from "@heroui/react";

export default function Loading() {
  return (
    <div className="flex h-screen w-full flex-col items-center justify-center gap-4 bg-white dark:bg-neutral-900">
      <Spinner aria-label="Loading" size="lg" />
      <span>Loading</span>
    </div>
  );
}
