export function AuroraBackground({ children, className = '' }) {
  return (
    <div className={`aurora-page ${className}`}>
      <div className="aurora-orb aurora-orb-one" />
      <div className="aurora-orb aurora-orb-two" />
      <div className="aurora-orb aurora-orb-three" />
      <div className="aurora-noise" />
      <div className="aurora-grid" />
      {children}
    </div>
  );
}
