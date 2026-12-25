import { Metadata } from 'next';
import { Cinzel, Plus_Jakarta_Sans, Roboto_Mono } from 'next/font/google';
import localFont from 'next/font/local';
import Script from 'next/script';
import { WebSite, WithContext } from 'schema-dts';

import EmailVerificationBanner from './components/email-verification-banner';
import LeftNav from './components/left-nav';
import { LayoutContent } from './components/layout-content';
import { PlayerLinkTooltip } from './components/player-link';
import Tooltip, { GLOBAL_TOOLTIP_ID } from './components/tooltip';
import Topbar from './components/topbar';
import { mainLogo } from './logo';
import Providers from './providers';
import { currentSeason, isChartedSeason } from './season';
import { THEME_INIT_SCRIPT } from './theme/theme-script';

import './globals.scss';
import styles from './styles.module.scss';

const runescape = localFont({
  src: [
    {
      path: '../public/fonts/runescape.ttf',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../public/fonts/runescape-bold.ttf',
      weight: '700',
      style: 'normal',
    },
  ],
  variable: '--font-runescape',
});

// A pixel font, sharp only at multiples of 16px.
const runescapeSmall = localFont({
  src: '../public/fonts/runescape-small.ttf',
  variable: '--font-runescape-small',
});

const cinzel = Cinzel({ subsets: ['latin'], variable: '--font-cinzel' });
const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta-sans',
});
const robotoMono = Roboto_Mono({
  subsets: ['latin'],
  variable: '--font-roboto-mono',
});

const jsonLd: WithContext<WebSite> = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  url: 'https://blert.io',
  name: 'Blert',
  description: 'Old School Runescape PvM Analytics',
};

// Regenerates prerendered pages hourly, so the season changes without a deploy.
export const revalidate = 3600;

export function generateMetadata(): Metadata {
  const logoUrl = `https://blert.io/${mainLogo(currentSeason())}`;

  return {
    metadataBase: new URL('https://blert.io'),
    title: {
      default: 'Blert',
      template: '%s | Blert',
    },
    description: 'Old School Runescape PvM Analytics',
    openGraph: {
      type: 'website',
      locale: 'en_US',
      url: 'https://blert.io',
      siteName: 'Blert',
      description: 'Old School Runescape PvM Analytics',
      images: [
        {
          url: logoUrl,
          width: 530,
          height: 342,
          alt: 'Blert',
        },
      ],
    },
    twitter: {
      card: 'summary',
      title: 'Blert',
      description: 'Old School Runescape PvM Analytics',
      images: [logoUrl],
    },
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const season = currentSeason();
  const logo = mainLogo(season);

  return (
    <html lang="en" data-season={season ?? undefined} suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body
        className={`${styles.body} ${cinzel.variable} ${plusJakartaSans.className} ${plusJakartaSans.variable} ${robotoMono.variable} ${runescape.variable} ${runescapeSmall.variable}`}
      >
        <Providers>
          <Topbar logo={logo} />
          <LayoutContent className={styles.siteParent}>
            <LeftNav logo={logo} showCharted={isChartedSeason()} />
            <div id="portal-root" />
            <EmailVerificationBanner />
            <div className={styles.pageParentContent}>{children}</div>
          </LayoutContent>
          <PlayerLinkTooltip />
        </Providers>
        <Tooltip maxWidth={360} tooltipId={GLOBAL_TOOLTIP_ID}>
          <div />
        </Tooltip>
        {process.env.NODE_ENV === 'production' &&
          process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID &&
          process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL && (
            // The tracker posts events to /api/send on the script's origin.
            <Script
              src={process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL}
              data-website-id={process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID}
              strategy="afterInteractive"
            />
          )}
      </body>
    </html>
  );
}
