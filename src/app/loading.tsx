export default function Loading() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <span
        className="w-8 h-8 rounded-full border-2 border-[var(--border-default)] border-t-[#F97316] animate-spin"
        role="status"
        aria-label="Cargando"
      />
    </div>
  );
}
