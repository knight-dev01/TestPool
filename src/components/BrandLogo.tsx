// Imported so Vite bundles it; a '/src/...' URL only exists on the dev server.
import LOGO_URL from '../assets/images/testpool_logo_light_1796770419449.jpg';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
}


export function BrandLogo({size = 'sm'}: BrandLogoProps) {
  const dims =
    size === 'lg'
      ? 'w-12 h-12 rounded-xl'
      : size === 'md'
        ? 'w-9 h-9 rounded-lg'
        : 'w-7 h-7 rounded-lg';

  return (
    <div
      className={`${dims} relative overflow-hidden bg-white border border-slate-200 shrink-0 flex items-center justify-center`}
    >
      <img
        src={LOGO_URL}
        alt="TestPool logo"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover"
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
      />
    </div>
  );
}
