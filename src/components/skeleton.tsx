export function Skeleton({ width, height, radius }: { width?: string; height?: string; radius?: string }) {
  return (
    <span
      className="skeleton"
      style={{
        display: "block",
        width: width ?? "100%",
        height: height ?? "1rem",
        borderRadius: radius ?? "0.375rem",
        background: "var(--skeleton-bg, linear-gradient(90deg, #e8e8e8 25%, #f5f5f5 50%, #e8e8e8 75%))",
        backgroundSize: "200% 100%",
        animation: "shimmer 1.5s infinite",
      }}
    />
  );
}

export function CardSkeleton() {
  return (
    <div style={{ padding: "1.25rem", borderRadius: "0.75rem", border: "1px solid var(--border, #e5e5e5)" }}>
      <Skeleton width="40%" height="0.75rem" />
      <div style={{ marginTop: "0.75rem" }}>
        <Skeleton width="60%" height="1.5rem" />
      </div>
      <div style={{ marginTop: "0.5rem" }}>
        <Skeleton width="30%" height="0.75rem" />
      </div>
    </div>
  );
}

export function DashboardSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "1rem", padding: "1.5rem" }}>
      {Array.from({ length: cards }, (_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

