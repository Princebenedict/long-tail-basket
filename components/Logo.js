export default function Logo({ size = 28 }) {
  return (
    <svg width={size * 2.1} height={size} viewBox="0 0 60 28" aria-hidden="true" className="logo">
      <circle cx="12" cy="14" r="10" fill="#D02020" stroke="#121212" strokeWidth="2.5" />
      <rect x="24" y="4" width="20" height="20" fill="#1040C0" stroke="#121212" strokeWidth="2.5" />
      <polygon points="52,3 59,25 45,25" fill="#F0C020" stroke="#121212" strokeWidth="2.5" strokeLinejoin="miter" />
    </svg>
  );
}
