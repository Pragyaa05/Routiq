export function BrandLogo({ light = false, compact = false }) {
  return (
    <div className={`brand-lockup ${compact ? 'brand-lockup-compact' : ''} ${light ? 'brand-lockup-light' : ''}`}>
      <div className="brand-mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <span className="brand-name">Routiq</span>
    </div>
  );
}
