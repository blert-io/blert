'use client';

import { ChallengeType } from '@blert/common';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode, Suspense, useContext, useState } from 'react';

import { authClient } from '@/auth-client';
import { NavbarContext, useDisplay } from '@/display';
import { useClientOnly } from '@/hooks/client-only';
import { challengeLogo } from '@/logo';
import { playerUrl } from '@/utils/url';

import DashboardIcon from '@/svg/aero-dashboard.svg';
import GearSetupsIcon from '@/svg/aero-gear-setups.svg';
import GuidesIcon from '@/svg/aero-guides.svg';
import IdCardIcon from '@/svg/aero-id-card.svg';
import LeaderboardsIcon from '@/svg/aero-leaderboards.svg';
import NameChangesIcon from '@/svg/aero-name-changes.svg';
import TrendsIcon from '@/svg/aero-trends.svg';
import ThemePicker from '@/theme/theme-picker';

import AccountStatus, { AccountStatusSkeleton } from './account-status';
import { LeftNavWrapper } from './left-nav-wrapper';
import NavPlayerSearch from './nav-player-search';

import styles from './styles.module.scss';

type ChallengeLink = {
  type: ChallengeType;
  short: string;
  label: string;
  href: string;
};

const CHALLENGES: ChallengeLink[] = [
  {
    type: ChallengeType.TOB,
    short: 'ToB',
    label: 'Theatre of Blood',
    href: '/raids/tob',
  },
  {
    type: ChallengeType.INFERNO,
    short: 'Inferno',
    label: 'Inferno',
    href: '/challenges/inferno',
  },
  {
    type: ChallengeType.COLOSSEUM,
    short: 'Colo',
    label: 'Fortis Colosseum',
    href: '/challenges/colosseum',
  },
  {
    type: ChallengeType.MOKHAIOTL,
    short: 'Doom',
    label: 'Mokhaiotl',
    href: '/challenges/mokhaiotl',
  },
  {
    type: ChallengeType.TOA,
    short: 'ToA',
    label: 'Tombs of Amascut',
    href: '/raids/toa',
  },
  {
    type: ChallengeType.COX,
    short: 'CoX',
    label: 'Chambers of Xeric',
    href: '/raids/cox',
  },
];

type UtilLink = {
  icon: string;
  /** Icon shown on the Aero theme. */
  aeroIcon?: ReactNode;
  label: string;
  href: string;
  /** Path prefix that counts as active; defaults to `href`. */
  match?: string;
};

const UTIL_LINKS: UtilLink[] = [
  {
    icon: 'fa-solid fa-trophy',
    aeroIcon: <LeaderboardsIcon />,
    label: 'Leaderboards',
    href: '/leaderboards/tob',
    match: '/leaderboards',
  },
  {
    icon: 'fa-solid fa-arrow-trend-up',
    aeroIcon: <TrendsIcon />,
    label: 'Trends',
    href: '/trends',
  },
  {
    icon: 'fa-solid fa-shield-halved',
    aeroIcon: <GearSetupsIcon />,
    label: 'Gear Setups',
    href: '/setups',
  },
  {
    icon: 'fa-solid fa-book',
    aeroIcon: <GuidesIcon />,
    label: 'Guides',
    href: '/guides',
  },
  {
    icon: 'fa-solid fa-pencil',
    aeroIcon: <NameChangesIcon />,
    label: 'Name Changes',
    href: '/name-changes',
  },
];

function isUnder(pathname: string, base: string): boolean {
  if (base === '/') {
    return pathname === '/';
  }
  return pathname === base || pathname.startsWith(`${base}/`);
}

type LeftNavProps = {
  logo: string;
};

export function LeftNav({ logo }: LeftNavProps) {
  const { data: session } = authClient.useSession();
  const isMounted = useClientOnly();
  const isLoggedIn = isMounted && !!session?.user;

  const display = useDisplay();
  const pathname = usePathname();
  const { sidebarCollapsed: collapsed, setSidebarCollapsed: setCollapsed } =
    useContext(NavbarContext);

  const [playersOpen, setPlayersOpen] = useState(false);

  const connectedPlayers = session?.connectedPlayers ?? [];
  const defaultPlayer = connectedPlayers[0] ?? null;

  const hasPlayerList = !collapsed && connectedPlayers.length > 1;
  const onOwnProfile = connectedPlayers.some((player) =>
    isUnder(pathname, playerUrl(player.username)),
  );

  return (
    <LeftNavWrapper>
      <nav className={`${styles.nav} ${collapsed ? styles.collapsed : ''}`}>
        <div className={styles.header}>
          <Link
            className={styles.logo}
            href="/home"
            prefetch={false}
            aria-label="Home"
          >
            <Image
              src={logo}
              alt="Blert"
              fill
              sizes="150px"
              style={{ objectFit: 'contain' }}
            />
          </Link>
          {display.isFull() && (
            <button
              className={styles.collapseButton}
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <i className={`fas fa-chevron-${collapsed ? 'right' : 'left'}`} />
            </button>
          )}
        </div>

        {collapsed ? (
          <button
            className={styles.item}
            onClick={() => {
              setCollapsed(false);
              // Focus the search input when the it mounts.
              requestAnimationFrame(() =>
                document.getElementById('blert-player-search')?.focus(),
              );
            }}
            title="Find a player"
            aria-label="Find a player"
          >
            <span className={styles.itemIcon}>
              <i className="fa-solid fa-magnifying-glass" />
            </span>
          </button>
        ) : (
          <div className={styles.search}>
            <NavPlayerSearch />
          </div>
        )}

        {isLoggedIn && (
          <Link
            className={`${styles.item} ${isUnder(pathname, '/') ? styles.active : ''}`}
            href="/"
            prefetch={false}
          >
            <span className={styles.itemIcon}>
              <i className={`fa-solid fa-newspaper ${styles.faIcon}`} />
              <span className={styles.aeroIcon}>
                <DashboardIcon />
              </span>
            </span>
            <span className={styles.itemLabel}>Dashboard</span>
          </Link>
        )}

        {isLoggedIn && defaultPlayer !== null && (
          <div className={styles.profile}>
            <Link
              className={`${styles.item} ${styles.profileLink} ${
                hasPlayerList ? styles.withToggle : ''
              } ${onOwnProfile ? styles.active : ''}`}
              href={playerUrl(defaultPlayer.username)}
              prefetch={false}
              title={defaultPlayer.username}
            >
              <span className={styles.itemIcon}>
                <i className={`fa-solid fa-id-card ${styles.faIcon}`} />
                <span className={styles.aeroIcon}>
                  <IdCardIcon />
                </span>
              </span>
              <span className={styles.itemLabel}>Profile</span>
            </Link>
            {hasPlayerList && (
              <button
                className={styles.profileToggle}
                onClick={() => setPlayersOpen(!playersOpen)}
                aria-expanded={playersOpen}
                aria-label={
                  playersOpen ? 'Hide your players' : 'Show your players'
                }
              >
                <i
                  className={`fa-solid fa-chevron-down ${
                    playersOpen ? styles.open : ''
                  }`}
                />
              </button>
            )}
          </div>
        )}

        {isLoggedIn && hasPlayerList && playersOpen && (
          <div className={styles.profilePlayers}>
            {connectedPlayers.map((player) => (
              <Link
                key={player.id}
                className={`${styles.subItem} ${
                  isUnder(pathname, playerUrl(player.username))
                    ? styles.active
                    : ''
                }`}
                href={playerUrl(player.username)}
                prefetch={false}
              >
                {player.username}
              </Link>
            ))}
          </div>
        )}

        <div className={styles.divider} />

        <div className={styles.grid}>
          {/* Featured until TFA becomes a regular challenge tile. */}
          <Link
            className={`${styles.tile} ${styles.featured} ${isUnder(pathname, '/raids/tfa') ? styles.active : ''}`}
            href="/raids/tfa"
            prefetch={false}
            title="The Fractured Archive"
          >
            <span className={styles.tileIcon}>
              <Image
                src="/images/tfa.webp"
                alt="The Fractured Archive"
                fill
                sizes="24px"
                style={{ objectFit: 'contain', top: 1 }}
              />
            </span>
            <span className={styles.tileLabel}>The Fractured Archive</span>
          </Link>
          {CHALLENGES.map((challenge) => (
            <Link
              key={challenge.type}
              className={`${styles.tile} ${isUnder(pathname, challenge.href) ? styles.active : ''}`}
              href={challenge.href}
              prefetch={false}
              title={challenge.label}
            >
              <span className={styles.tileIcon}>
                <Image
                  src={challengeLogo(challenge.type)}
                  alt={challenge.label}
                  fill
                  sizes="24px"
                  style={{ objectFit: 'contain' }}
                />
              </span>
              <span className={styles.tileLabel}>{challenge.short}</span>
            </Link>
          ))}
          <Link
            className={`${styles.browse} ${isUnder(pathname, '/search/challenges') ? styles.active : ''}`}
            href="/search/challenges"
            prefetch={false}
            title="Browse runs"
          >
            <span>Browse runs</span>
            <i className="fa-solid fa-arrow-right" />
          </Link>
        </div>

        <div className={styles.divider} />

        <div>
          {UTIL_LINKS.map((link) => (
            <Link
              key={link.href}
              className={`${styles.item} ${isUnder(pathname, link.match ?? link.href) ? styles.active : ''}`}
              href={link.href}
              prefetch={false}
            >
              <span className={styles.itemIcon}>
                <i className={`${link.icon} ${styles.faIcon}`} />
                {link.aeroIcon && (
                  <span className={styles.aeroIcon}>{link.aeroIcon}</span>
                )}
              </span>
              <span className={styles.itemLabel}>{link.label}</span>
            </Link>
          ))}
        </div>

        {collapsed ? (
          <div className={styles.collapsedFooter}>
            <Suspense fallback={<AccountStatusSkeleton variant="mini" />}>
              <AccountStatus variant="mini" />
            </Suspense>
            <ThemePicker variant="mini" />
          </div>
        ) : (
          <>
            <Suspense fallback={<AccountStatusSkeleton />}>
              <AccountStatus />
            </Suspense>

            <div className={styles.strip}>
              <ThemePicker />
              <div className={styles.socials}>
                <Link
                  className={styles.socialButton}
                  href="https://discord.gg/c5Hgv3NnYe"
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label="Discord"
                >
                  <i className="fa-brands fa-discord" />
                </Link>
                <Link
                  className={styles.socialButton}
                  href="https://patreon.com/blert"
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label="Patreon"
                >
                  <i className="fa-brands fa-patreon" />
                </Link>
                <Link
                  className={styles.socialButton}
                  href="https://github.com/blert-io"
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label="GitHub"
                >
                  <i className="fa-brands fa-github" />
                </Link>
              </div>
            </div>
          </>
        )}
      </nav>
    </LeftNavWrapper>
  );
}
