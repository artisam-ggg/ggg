// The GGG podium mark (homepage/LOGO.md): three ascending bars at roughly
// 1 : 1.6 : 2.4 on one baseline, the tallest with its deep-bronze half.
// Decorative: the surrounding link or text carries the name.
export function GggLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 30 24"
      aria-hidden="true"
      focusable="false"
      className={className}
      shapeRendering="crispEdges"
    >
      <rect x="0" y="14" width="9" height="10" className="fill-primary" />
      <rect x="10.5" y="8" width="9" height="16" className="fill-primary" />
      <rect x="21" y="0" width="4.5" height="24" className="fill-primary" />
      <rect x="25.5" y="0" width="4.5" height="24" className="fill-primary-container" />
    </svg>
  );
}
