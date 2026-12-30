'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import OlmIcon from '@/svg/olm-icon.svg';

import styles from './style.module.scss';

const PAGES = [
  { name: 'Queue', path: '/admin/olm' },
  { name: 'Labels', path: '/admin/olm/labels' },
];

export default function Nav() {
  const pathname = usePathname();

  return (
    <header className={styles.header}>
      <OlmIcon className={styles.icon} />
      <h1>
        OLM <span>admin</span>
      </h1>
      <nav>
        {PAGES.map(({ name, path }) => (
          <Link
            key={path}
            href={path}
            aria-current={pathname === path ? 'page' : undefined}
          >
            {name}
          </Link>
        ))}
      </nav>
    </header>
  );
}
