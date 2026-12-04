function Progress({ value }: { value: number }) {
  const width = Math.min(100, Math.max(0, value));
  return (
    <div
      className="h-4 w-full overflow-hidden rounded-full border-2 border-ink bg-card"
      role="progressbar"
      aria-valuenow={width}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full bg-sun transition-[width] duration-500" style={{ width: `${width}%` }} />
    </div>
  );
}

export { Progress };
