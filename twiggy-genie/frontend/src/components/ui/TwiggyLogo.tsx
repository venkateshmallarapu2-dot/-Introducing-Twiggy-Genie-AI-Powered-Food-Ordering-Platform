/**
 * TwiggyLogo — GENIE wordmark component used everywhere.
 * Props:
 *   size    = pixel size of the square mark (default 36)
 *   variant = "icon"       — mark only
 *             "horizontal" — mark + "GENIE." text side by side
 *             "stacked"    — mark above text (auth/intro pages)
 *             "text"       — text only
 */
'use client';
import Image from 'next/image';
import Link from 'next/link';

type Variant = 'icon' | 'horizontal' | 'stacked' | 'text';

interface TwiggyLogoProps {
  size?: number;
  variant?: Variant;
  href?: string;    // wrap in <Link> when provided
  className?: string;
  textSize?: string; // tailwind text-* class
  showTagline?: boolean;
}

function LogoIcon({ size = 36 }: { size: number }) {
  return (
    <Image
      src="/logo.svg"
      alt="GENIE"
      width={size}
      height={size}
      priority
      style={{ borderRadius: Math.round(size * 0.22), display: 'block', flexShrink: 0 }}
    />
  );
}

function LogoText({ textSize = 'text-lg', showTagline = false }: { textSize?: string; showTagline?: boolean }) {
  return (
    <div className="leading-none">
      <span className={`font-extrabold tracking-tight ${textSize}`} style={{ color: 'var(--text-primary)' }}>
        GENIE.
      </span>
      {showTagline && (
        <p className="text-[10px] mt-1 font-semibold tracking-[0.28em]" style={{ color: 'var(--text-muted)' }}>
          FOOD, YOUR WAY.
        </p>
      )}
    </div>
  );
}

export default function TwiggyLogo({
  size = 36,
  variant = 'horizontal',
  href,
  className = '',
  textSize = 'text-lg',
  showTagline = false,
}: TwiggyLogoProps) {
  const content = (() => {
    switch (variant) {
      case 'icon':
        return <LogoIcon size={size} />;

      case 'horizontal':
        return (
          <div className={`flex items-center gap-2.5 ${className}`}>
            <LogoIcon size={size} />
            <LogoText textSize={textSize} showTagline={showTagline} />
          </div>
        );

      case 'stacked':
        return (
          <div className={`flex flex-col items-center gap-3 ${className}`}>
            <LogoIcon size={size} />
            <LogoText textSize={textSize} showTagline={showTagline} />
          </div>
        );

      case 'text':
        return <LogoText textSize={textSize} showTagline={showTagline} />;

      default:
        return null;
    }
  })();

  if (href) {
    return (
      <Link href={href} className={`inline-flex ${variant === 'stacked' ? 'flex-col items-center' : 'items-center'} no-underline`}>
        {content}
      </Link>
    );
  }

  return <div className={`inline-flex ${variant === 'stacked' ? 'flex-col items-center' : 'items-center'}`}>{content}</div>;
}
