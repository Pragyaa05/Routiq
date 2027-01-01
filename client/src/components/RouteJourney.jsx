import { motion } from 'framer-motion';

const nodes = [
  { x: 60, y: 230, label: 'DEL' },
  { x: 208, y: 118, label: 'JPR' },
  { x: 362, y: 192, label: 'BOM' },
  { x: 520, y: 72, label: 'BLR' },
];

export function RouteJourney({ compact = false }) {
  return (
    <svg
      className={compact ? 'route-journey route-journey-compact' : 'route-journey'}
      viewBox="0 0 580 300"
      role="img"
      aria-label="Animated route connecting logistics hubs"
    >
      <defs>
        <linearGradient id="routeLine" x1="0%" x2="100%" y1="0%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="48%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#c084fc" />
        </linearGradient>
        <filter id="routeGlow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path className="route-grid-line" d="M0 72H580M0 150H580M0 228H580M60 0V300M208 0V300M362 0V300M520 0V300" />
      <motion.path
        className="route-shadow"
        d="M60 230 C115 230 130 126 208 118 S300 162 362 192 S445 88 520 72"
        animate={{ pathLength: [0.08, 1, 0.08], opacity: [0.12, 0.34, 0.12] }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.path
        className="route-path"
        d="M60 230 C115 230 130 126 208 118 S300 162 362 192 S445 88 520 72"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.8, ease: 'easeOut' }}
      />
      <motion.circle
        className="route-traveller"
        r="6"
        filter="url(#routeGlow)"
        animate={{
          cx: [60, 118, 208, 284, 362, 441, 520],
          cy: [230, 191, 118, 153, 192, 132, 72],
        }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
      />
      {nodes.map((node, index) => (
        <g key={node.label} transform={`translate(${node.x} ${node.y})`}>
          <circle className="route-node-ring" r="14" />
          <circle className="route-node" r="4" />
          <text className="route-node-label" x="0" y={index % 2 ? -23 : 29} textAnchor="middle">{node.label}</text>
        </g>
      ))}
    </svg>
  );
}
