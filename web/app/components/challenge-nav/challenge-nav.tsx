'use client';

import {
  Challenge,
  ChallengeType,
  ColosseumChallenge,
  InfernoChallenge,
  MokhaiotlChallenge,
  Stage,
  stageName,
  TfaRaid,
  TobRaid,
} from '@blert/common';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { ChallengeContext, useLiveChallenge } from '@/challenge-context';
import { useDisplay } from '@/display';
import { challengeUrl, stagePath } from '@/utils/url';
import { useSetting } from '@/utils/user-settings';

import MaidenIcon from '@/svg/maiden.svg';
import BloatIcon from '@/svg/bloat.svg';
import NylocasIcon from '@/svg/nyloking.svg';
import SotetsegIcon from '@/svg/sotetseg.svg';
import XarpusIcon from '@/svg/xarpus.svg';
import VerzikIcon from '@/svg/verzik.svg';
import GuardianIcon from '@/svg/guardian.svg';
import EzekielIcon from '@/svg/ezekiel.svg';
import BorkIcon from '@/svg/bork.svg';
import MoiaIcon from '@/svg/moia.svg';
import DreadnothIcon from '@/svg/dreadnoth.svg';
import DagonhaiIcon from '@/svg/dagonhai.svg';
import XarthIcon from '@/svg/xarth.svg';
import OcellusIcon from '@/svg/ocellus.svg';
import HuhIcon from '@/svg/huh.svg';

import styles from './style.module.scss';

interface ChallengeNavProps {
  challengeId: string;
}

interface NavItem {
  path: string;
  label: string;
  stage: Stage;
  icon?: React.ReactNode;
  styles?: React.CSSProperties;
  children?: NavItem[];
}

const TOB_NAV_ITEMS: NavItem[] = [
  {
    path: 'overview',
    label: 'Overview',
    stage: Stage.UNKNOWN,
    icon: <i className="fa-solid fa-list" />,
  },
  {
    path: 'maiden',
    label: 'Maiden',
    stage: Stage.TOB_MAIDEN,
    icon: <MaidenIcon height={24} width={24} />,
  },
  {
    path: 'bloat',
    label: 'Bloat',
    stage: Stage.TOB_BLOAT,
    icon: <BloatIcon height={24} width={24} />,
  },
  {
    path: 'nylocas',
    label: 'Nylocas',
    stage: Stage.TOB_NYLOCAS,
    icon: <NylocasIcon height={24} width={24} />,
  },
  {
    path: 'sotetseg',
    label: 'Sotetseg',
    stage: Stage.TOB_SOTETSEG,
    icon: <SotetsegIcon height={24} width={24} />,
  },
  {
    path: 'xarpus',
    label: 'Xarpus',
    stage: Stage.TOB_XARPUS,
    icon: <XarpusIcon height={24} width={24} />,
  },
  {
    path: 'verzik',
    label: 'Verzik',
    stage: Stage.TOB_VERZIK,
    icon: <VerzikIcon height={24} width={24} />,
  },
];

const TFA_ROWS: Stage[][] = [
  [Stage.TFA_EZEKIEL, Stage.TFA_BORK],
  [Stage.TFA_MOIA, Stage.TFA_DREADNOTH],
  [Stage.TFA_DAGONHAI, Stage.TFA_XARTH],
];

const TFA_ICONS: Partial<Record<Stage, React.ReactNode>> = {
  [Stage.TFA_GUARDIAN]: <GuardianIcon height={24} width={24} />,
  [Stage.TFA_EZEKIEL]: <EzekielIcon height={24} width={24} />,
  [Stage.TFA_BORK]: <BorkIcon height={24} width={24} />,
  [Stage.TFA_MOIA]: <MoiaIcon height={24} width={24} />,
  [Stage.TFA_DREADNOTH]: <DreadnothIcon height={24} width={24} />,
  [Stage.TFA_DAGONHAI]: <DagonhaiIcon height={24} width={24} />,
  [Stage.TFA_XARTH]: <XarthIcon height={24} width={24} />,
  [Stage.TFA_OCELLUS]: <OcellusIcon height={24} width={24} />,
};

function tfaNavItems(isStageAccessible: (stage: Stage) => boolean): NavItem[] {
  const bossItem = (stage: Stage): NavItem => ({
    path: stagePath(stage),
    label: stageName(stage),
    stage,
    icon: TFA_ICONS[stage],
  });

  const rows = TFA_ROWS.map((row, i) => {
    const reached = row.find(isStageAccessible);
    if (reached === undefined) {
      return {
        path: stagePath(row[0]),
        label: `Row ${i + 1}`,
        stage: row[0],
        icon: <HuhIcon height={24} width={24} />,
      };
    }
    return bossItem(reached);
  });

  return [
    {
      path: 'overview',
      label: 'Overview',
      stage: Stage.UNKNOWN,
      icon: <i className="fa-solid fa-list" />,
    },
    bossItem(Stage.TFA_GUARDIAN),
    ...rows,
    bossItem(Stage.TFA_OCELLUS),
  ];
}

const COLOSSEUM_NAV_ITEMS: NavItem[] = [
  {
    path: 'overview',
    label: 'Overview',
    stage: Stage.UNKNOWN,
    icon: <i className="fa-solid fa-list" />,
  },
  {
    path: 'waves/1',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_1,
    icon: <span className={styles.waveIcon}>I</span>,
  },
  {
    path: 'waves/2',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_2,
    icon: <span className={styles.waveIcon}>II</span>,
  },
  {
    path: 'waves/3',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_3,
    icon: <span className={styles.waveIcon}>III</span>,
  },
  {
    path: 'waves/4',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_4,
    icon: <span className={styles.waveIcon}>IV</span>,
  },
  {
    path: 'waves/5',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_5,
    icon: <span className={styles.waveIcon}>V</span>,
  },
  {
    path: 'waves/6',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_6,
    icon: <span className={styles.waveIcon}>VI</span>,
  },
  {
    path: 'waves/7',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_7,
    icon: <span className={styles.waveIcon}>VII</span>,
  },
  {
    path: 'waves/8',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_8,
    icon: <span className={styles.waveIcon}>VIII</span>,
  },
  {
    path: 'waves/9',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_9,
    icon: <span className={styles.waveIcon}>IX</span>,
  },
  {
    path: 'waves/10',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_10,
    icon: <span className={styles.waveIcon}>X</span>,
  },
  {
    path: 'waves/11',
    label: '',
    stage: Stage.COLOSSEUM_WAVE_11,
    icon: <span className={styles.waveIcon}>XI</span>,
  },
  {
    path: 'waves/12',
    label: 'Sol Heredit',
    stage: Stage.COLOSSEUM_WAVE_12,
    icon: <i className="fa-solid fa-crown" style={{ fontSize: '1.1em' }} />,
    styles: { fontFamily: 'var(--font-cinzel), serif' },
  },
];

const MOKHAIOTL_NAV_ITEMS: NavItem[] = [
  {
    path: 'overview',
    label: 'Overview',
    stage: Stage.UNKNOWN,
    icon: <i className="fa-solid fa-list" />,
  },
  {
    path: 'delves/1',
    label: 'Delve 1',
    stage: Stage.MOKHAIOTL_DELVE_1,
    icon: <i className="fa-solid fa-person-digging" />,
  },
  {
    path: 'delves/2',
    label: 'Delve 2',
    stage: Stage.MOKHAIOTL_DELVE_2,
    icon: <i className="fa-solid fa-person-digging" />,
  },
  {
    path: 'delves/3',
    label: 'Delve 3',
    stage: Stage.MOKHAIOTL_DELVE_3,
    icon: <i className="fa-solid fa-person-digging" />,
  },
  {
    path: 'delves/4',
    label: 'Delve 4',
    stage: Stage.MOKHAIOTL_DELVE_4,
    icon: <i className="fa-solid fa-person-digging" />,
  },
  {
    path: 'delves/5',
    label: 'Delve 5',
    stage: Stage.MOKHAIOTL_DELVE_5,
    icon: <i className="fa-solid fa-person-digging" />,
  },
  {
    path: 'delves/6',
    label: 'Delve 6',
    stage: Stage.MOKHAIOTL_DELVE_6,
    icon: <i className="fa-solid fa-person-digging" />,
  },
  {
    path: 'delves/7',
    label: 'Delve 7',
    stage: Stage.MOKHAIOTL_DELVE_7,
    icon: <i className="fa-solid fa-person-digging" />,
  },
  {
    path: 'delves/8',
    label: 'Delve 8',
    stage: Stage.MOKHAIOTL_DELVE_8,
    icon: <i className="fa-solid fa-person-digging" />,
  },
];

const INFERNO_NAV_ITEMS: NavItem[] = [
  {
    path: 'overview',
    label: 'Overview',
    stage: Stage.UNKNOWN,
    icon: <i className="fa-solid fa-list" />,
  },
  {
    path: 'waves/1',
    label: '1-8',
    stage: Stage.INFERNO_WAVE_1,
    children: [
      {
        path: 'waves/1',
        label: 'Wave 1',
        stage: Stage.INFERNO_WAVE_1,
        icon: <span className={styles.waveIcon}>1</span>,
      },
      {
        path: 'waves/2',
        label: 'Wave 2',
        stage: Stage.INFERNO_WAVE_2,
        icon: <span className={styles.waveIcon}>2</span>,
      },
      {
        path: 'waves/3',
        label: 'Wave 3',
        stage: Stage.INFERNO_WAVE_3,
        icon: <span className={styles.waveIcon}>3</span>,
      },
      {
        path: 'waves/4',
        label: 'Wave 4',
        stage: Stage.INFERNO_WAVE_4,
        icon: <span className={styles.waveIcon}>4</span>,
      },
      {
        path: 'waves/5',
        label: 'Wave 5',
        stage: Stage.INFERNO_WAVE_5,
        icon: <span className={styles.waveIcon}>5</span>,
      },
      {
        path: 'waves/6',
        label: 'Wave 6',
        stage: Stage.INFERNO_WAVE_6,
        icon: <span className={styles.waveIcon}>6</span>,
      },
      {
        path: 'waves/7',
        label: 'Wave 7',
        stage: Stage.INFERNO_WAVE_7,
        icon: <span className={styles.waveIcon}>7</span>,
      },
      {
        path: 'waves/8',
        label: 'Wave 8',
        stage: Stage.INFERNO_WAVE_8,
        icon: <span className={styles.waveIcon}>8</span>,
      },
    ],
  },
  {
    path: 'waves/9',
    label: '9-17',
    stage: Stage.INFERNO_WAVE_9,
    children: [
      {
        path: 'waves/9',
        label: 'Wave 9',
        stage: Stage.INFERNO_WAVE_9,
        icon: <span className={styles.waveIcon}>9</span>,
      },
      {
        path: 'waves/10',
        label: 'Wave 10',
        stage: Stage.INFERNO_WAVE_10,
        icon: <span className={styles.waveIcon}>10</span>,
      },
      {
        path: 'waves/11',
        label: 'Wave 11',
        stage: Stage.INFERNO_WAVE_11,
        icon: <span className={styles.waveIcon}>11</span>,
      },
      {
        path: 'waves/12',
        label: 'Wave 12',
        stage: Stage.INFERNO_WAVE_12,
        icon: <span className={styles.waveIcon}>12</span>,
      },
      {
        path: 'waves/13',
        label: 'Wave 13',
        stage: Stage.INFERNO_WAVE_13,
        icon: <span className={styles.waveIcon}>13</span>,
      },
      {
        path: 'waves/14',
        label: 'Wave 14',
        stage: Stage.INFERNO_WAVE_14,
        icon: <span className={styles.waveIcon}>14</span>,
      },
      {
        path: 'waves/15',
        label: 'Wave 15',
        stage: Stage.INFERNO_WAVE_15,
        icon: <span className={styles.waveIcon}>15</span>,
      },
      {
        path: 'waves/16',
        label: 'Wave 16',
        stage: Stage.INFERNO_WAVE_16,
        icon: <span className={styles.waveIcon}>16</span>,
      },
      {
        path: 'waves/17',
        label: 'Wave 17',
        stage: Stage.INFERNO_WAVE_17,
        icon: <span className={styles.waveIcon}>17</span>,
      },
    ],
  },
  {
    path: 'waves/18',
    label: '18-24',
    stage: Stage.INFERNO_WAVE_18,
    children: [
      {
        path: 'waves/18',
        label: 'Wave 18',
        stage: Stage.INFERNO_WAVE_18,
        icon: <span className={styles.waveIcon}>18</span>,
      },
      {
        path: 'waves/19',
        label: 'Wave 19',
        stage: Stage.INFERNO_WAVE_19,
        icon: <span className={styles.waveIcon}>19</span>,
      },
      {
        path: 'waves/20',
        label: 'Wave 20',
        stage: Stage.INFERNO_WAVE_20,
        icon: <span className={styles.waveIcon}>20</span>,
      },
      {
        path: 'waves/21',
        label: 'Wave 21',
        stage: Stage.INFERNO_WAVE_21,
        icon: <span className={styles.waveIcon}>21</span>,
      },
      {
        path: 'waves/22',
        label: 'Wave 22',
        stage: Stage.INFERNO_WAVE_22,
        icon: <span className={styles.waveIcon}>22</span>,
      },
      {
        path: 'waves/23',
        label: 'Wave 23',
        stage: Stage.INFERNO_WAVE_23,
        icon: <span className={styles.waveIcon}>23</span>,
      },
      {
        path: 'waves/24',
        label: 'Wave 24',
        stage: Stage.INFERNO_WAVE_24,
        icon: <span className={styles.waveIcon}>24</span>,
      },
    ],
  },
  {
    path: 'waves/25',
    label: '25-34',
    stage: Stage.INFERNO_WAVE_25,
    children: [
      {
        path: 'waves/25',
        label: 'Wave 25',
        stage: Stage.INFERNO_WAVE_25,
        icon: <span className={styles.waveIcon}>25</span>,
      },
      {
        path: 'waves/26',
        label: 'Wave 26',
        stage: Stage.INFERNO_WAVE_26,
        icon: <span className={styles.waveIcon}>26</span>,
      },
      {
        path: 'waves/27',
        label: 'Wave 27',
        stage: Stage.INFERNO_WAVE_27,
        icon: <span className={styles.waveIcon}>27</span>,
      },
      {
        path: 'waves/28',
        label: 'Wave 28',
        stage: Stage.INFERNO_WAVE_28,
        icon: <span className={styles.waveIcon}>28</span>,
      },
      {
        path: 'waves/29',
        label: 'Wave 29',
        stage: Stage.INFERNO_WAVE_29,
        icon: <span className={styles.waveIcon}>29</span>,
      },
      {
        path: 'waves/30',
        label: 'Wave 30',
        stage: Stage.INFERNO_WAVE_30,
        icon: <span className={styles.waveIcon}>30</span>,
      },
      {
        path: 'waves/31',
        label: 'Wave 31',
        stage: Stage.INFERNO_WAVE_31,
        icon: <span className={styles.waveIcon}>31</span>,
      },
      {
        path: 'waves/32',
        label: 'Wave 32',
        stage: Stage.INFERNO_WAVE_32,
        icon: <span className={styles.waveIcon}>32</span>,
      },
      {
        path: 'waves/33',
        label: 'Wave 33',
        stage: Stage.INFERNO_WAVE_33,
        icon: <span className={styles.waveIcon}>33</span>,
      },
      {
        path: 'waves/34',
        label: 'Wave 34',
        stage: Stage.INFERNO_WAVE_34,
        icon: <span className={styles.waveIcon}>34</span>,
      },
    ],
  },
  {
    path: 'waves/35',
    label: '35-41',
    stage: Stage.INFERNO_WAVE_35,
    children: [
      {
        path: 'waves/35',
        label: 'Wave 35',
        stage: Stage.INFERNO_WAVE_35,
        icon: <span className={styles.waveIcon}>35</span>,
      },
      {
        path: 'waves/36',
        label: 'Wave 36',
        stage: Stage.INFERNO_WAVE_36,
        icon: <span className={styles.waveIcon}>36</span>,
      },
      {
        path: 'waves/37',
        label: 'Wave 37',
        stage: Stage.INFERNO_WAVE_37,
        icon: <span className={styles.waveIcon}>37</span>,
      },
      {
        path: 'waves/38',
        label: 'Wave 38',
        stage: Stage.INFERNO_WAVE_38,
        icon: <span className={styles.waveIcon}>38</span>,
      },
      {
        path: 'waves/39',
        label: 'Wave 39',
        stage: Stage.INFERNO_WAVE_39,
        icon: <span className={styles.waveIcon}>39</span>,
      },
      {
        path: 'waves/40',
        label: 'Wave 40',
        stage: Stage.INFERNO_WAVE_40,
        icon: <span className={styles.waveIcon}>40</span>,
      },
      {
        path: 'waves/41',
        label: 'Wave 41',
        stage: Stage.INFERNO_WAVE_41,
        icon: <span className={styles.waveIcon}>41</span>,
      },
    ],
  },
  {
    path: 'waves/42',
    label: '42-49',
    stage: Stage.INFERNO_WAVE_42,
    children: [
      {
        path: 'waves/42',
        label: 'Wave 42',
        stage: Stage.INFERNO_WAVE_42,
        icon: <span className={styles.waveIcon}>42</span>,
      },
      {
        path: 'waves/43',
        label: 'Wave 43',
        stage: Stage.INFERNO_WAVE_43,
        icon: <span className={styles.waveIcon}>43</span>,
      },
      {
        path: 'waves/44',
        label: 'Wave 44',
        stage: Stage.INFERNO_WAVE_44,
        icon: <span className={styles.waveIcon}>44</span>,
      },
      {
        path: 'waves/45',
        label: 'Wave 45',
        stage: Stage.INFERNO_WAVE_45,
        icon: <span className={styles.waveIcon}>45</span>,
      },
      {
        path: 'waves/46',
        label: 'Wave 46',
        stage: Stage.INFERNO_WAVE_46,
        icon: <span className={styles.waveIcon}>46</span>,
      },
      {
        path: 'waves/47',
        label: 'Wave 47',
        stage: Stage.INFERNO_WAVE_47,
        icon: <span className={styles.waveIcon}>47</span>,
      },
      {
        path: 'waves/48',
        label: 'Wave 48',
        stage: Stage.INFERNO_WAVE_48,
        icon: <span className={styles.waveIcon}>48</span>,
      },
      {
        path: 'waves/49',
        label: 'Wave 49',
        stage: Stage.INFERNO_WAVE_49,
        icon: <span className={styles.waveIcon}>49</span>,
      },
    ],
  },
  {
    path: 'waves/50',
    label: '50-56',
    stage: Stage.INFERNO_WAVE_50,
    children: [
      {
        path: 'waves/50',
        label: 'Wave 50',
        stage: Stage.INFERNO_WAVE_50,
        icon: <span className={styles.waveIcon}>50</span>,
      },
      {
        path: 'waves/51',
        label: 'Wave 51',
        stage: Stage.INFERNO_WAVE_51,
        icon: <span className={styles.waveIcon}>51</span>,
      },
      {
        path: 'waves/52',
        label: 'Wave 52',
        stage: Stage.INFERNO_WAVE_52,
        icon: <span className={styles.waveIcon}>52</span>,
      },
      {
        path: 'waves/53',
        label: 'Wave 53',
        stage: Stage.INFERNO_WAVE_53,
        icon: <span className={styles.waveIcon}>53</span>,
      },
      {
        path: 'waves/54',
        label: 'Wave 54',
        stage: Stage.INFERNO_WAVE_54,
        icon: <span className={styles.waveIcon}>54</span>,
      },
      {
        path: 'waves/55',
        label: 'Wave 55',
        stage: Stage.INFERNO_WAVE_55,
        icon: <span className={styles.waveIcon}>55</span>,
      },
      {
        path: 'waves/56',
        label: 'Wave 56',
        stage: Stage.INFERNO_WAVE_56,
        icon: <span className={styles.waveIcon}>56</span>,
      },
    ],
  },
  {
    path: 'waves/57',
    label: '57-59',
    stage: Stage.INFERNO_WAVE_57,
    children: [
      {
        path: 'waves/57',
        label: 'Wave 57',
        stage: Stage.INFERNO_WAVE_57,
        icon: <span className={styles.waveIcon}>57</span>,
      },
      {
        path: 'waves/58',
        label: 'Wave 58',
        stage: Stage.INFERNO_WAVE_58,
        icon: <span className={styles.waveIcon}>58</span>,
      },
      {
        path: 'waves/59',
        label: 'Wave 59',
        stage: Stage.INFERNO_WAVE_59,
        icon: <span className={styles.waveIcon}>59</span>,
      },
    ],
  },
  {
    path: 'waves/60',
    label: '60-62',
    stage: Stage.INFERNO_WAVE_60,
    children: [
      {
        path: 'waves/60',
        label: 'Wave 60',
        stage: Stage.INFERNO_WAVE_60,
        icon: <span className={styles.waveIcon}>60</span>,
      },
      {
        path: 'waves/61',
        label: 'Wave 61',
        stage: Stage.INFERNO_WAVE_61,
        icon: <span className={styles.waveIcon}>61</span>,
      },
      {
        path: 'waves/62',
        label: 'Wave 62',
        stage: Stage.INFERNO_WAVE_62,
        icon: <span className={styles.waveIcon}>62</span>,
      },
    ],
  },
  {
    path: 'waves/63',
    label: '63-65',
    stage: Stage.INFERNO_WAVE_63,
    children: [
      {
        path: 'waves/63',
        label: 'Wave 63',
        stage: Stage.INFERNO_WAVE_63,
        icon: <span className={styles.waveIcon}>63</span>,
      },
      {
        path: 'waves/64',
        label: 'Wave 64',
        stage: Stage.INFERNO_WAVE_64,
        icon: <span className={styles.waveIcon}>64</span>,
      },
      {
        path: 'waves/65',
        label: 'Wave 65',
        stage: Stage.INFERNO_WAVE_65,
        icon: <span className={styles.waveIcon}>65</span>,
      },
    ],
  },
  {
    path: 'waves/66',
    label: '66',
    stage: Stage.INFERNO_WAVE_66,
  },
  {
    path: 'waves/67',
    label: 'Jad',
    stage: Stage.INFERNO_WAVE_67,
    icon: <i className="fa-solid fa-skull" />,
  },
  {
    path: 'waves/68',
    label: 'Triples',
    stage: Stage.INFERNO_WAVE_68,
    icon: <i className="fa-solid fa-skull-crossbones" />,
  },
  {
    path: 'waves/69',
    label: 'Zuk',
    stage: Stage.INFERNO_WAVE_69,
    icon: <i className="fa-solid fa-crown" />,
  },
];

interface NavItemComponentProps {
  item: NavItem;
  challengeType: ChallengeType;
  challengeId: string;
  pathname: string;
  isStageAccessible: (stage: Stage) => boolean;
  liveStage: Stage | null;
  activeItemRef: React.RefObject<HTMLAnchorElement | null>;
  dropdownOpen: boolean;
  onDropdownOpen: (stage: Stage, focusFirst?: boolean) => void;
  onDropdownToggle: (stage: Stage) => void;
  onDropdownClose: () => void;
  onDropdownCloseImmediate: () => void;
  registerItemElement: (stage: Stage, el: HTMLElement | null) => void;
}

const STAGE_TRANSITION_DELAY = 5000;

function StageTransitionPopup({
  name,
  href,
  left,
  onDismiss,
}: {
  name: string;
  href: string;
  left: number | null;
  onDismiss: () => void;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={`${styles.stageTransitionPopup} ${left === null ? styles.stageTransitionPopupCentered : ''}`}
      style={left !== null ? { left: `${left}px` } : undefined}
      onClick={onDismiss}
      onAnimationEnd={onDismiss}
    >
      The team has started {name}. Click to watch!
    </Link>
  );
}

function NavItemComponent({
  item,
  challengeType,
  challengeId,
  pathname,
  isStageAccessible,
  liveStage,
  activeItemRef,
  dropdownOpen,
  onDropdownOpen,
  onDropdownToggle,
  onDropdownClose,
  onDropdownCloseImmediate,
  registerItemElement,
}: NavItemComponentProps) {
  const display = useDisplay();

  if (item.children) {
    const anyChildActive = item.children.some((child) => {
      const path = `${challengeUrl(challengeType, challengeId)}/${child.path}`;
      return pathname === path;
    });

    const isAccessible = item.children.some((child) =>
      isStageAccessible(child.stage),
    );

    const isLiveGroup =
      liveStage !== null &&
      item.children.some((child) => child.stage === liveStage);

    const handleMouseEvents = display.isCompact()
      ? {}
      : {
          onMouseEnter: () => {
            if (isAccessible) {
              onDropdownOpen(item.stage);
            }
          },
          onMouseLeave: onDropdownClose,
        };

    return (
      <div className={styles.dropdown} {...handleMouseEvents}>
        <button
          type="button"
          ref={(el) => registerItemElement(item.stage, el)}
          className={`${styles.navItem} ${anyChildActive ? styles.active : ''} ${
            dropdownOpen && isAccessible ? styles.dropdownOpen : ''
          } ${!isAccessible ? styles.disabled : ''}`}
          style={item.styles}
          disabled={!isAccessible}
          aria-haspopup="menu"
          aria-expanded={dropdownOpen && isAccessible}
          aria-label={`Waves ${item.label}`}
          onClick={() => {
            if (isAccessible) {
              onDropdownToggle(item.stage);
            }
          }}
          onKeyDown={(e) => {
            if (!isAccessible) {
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              onDropdownOpen(item.stage, true);
            } else if (e.key === 'Escape' && dropdownOpen) {
              e.preventDefault();
              onDropdownCloseImmediate();
            }
          }}
        >
          {item.icon}
          {item.label}
          {isLiveGroup && <span className={styles.liveIndicator} />}
          <i className="fa-solid fa-chevron-down" />
        </button>
      </div>
    );
  } else {
    const path = `${challengeUrl(challengeType, challengeId)}/${item.path}`;
    const isAccessible = isStageAccessible(item.stage);
    const isActive = pathname === path;
    const isLive = item.stage === liveStage;

    return (
      <div
        className={styles.navItemWrapper}
        ref={(el) => registerItemElement(item.stage, el)}
      >
        <Link
          key={item.stage}
          href={isAccessible ? path : '#'}
          prefetch={false}
          aria-label={item.label === '' ? stageName(item.stage) : undefined}
          aria-current={isActive ? 'page' : undefined}
          aria-disabled={!isAccessible || undefined}
          tabIndex={isAccessible ? undefined : -1}
          className={`${styles.navItem} ${isActive ? styles.active : ''} ${
            !isAccessible ? styles.disabled : ''
          }`}
          onClick={(e) => {
            if (!isAccessible) {
              e.preventDefault();
            }
          }}
          ref={isActive ? activeItemRef : null}
          style={item.styles}
        >
          {item.icon}
          {item.label}
          {isLive && <span className={styles.liveIndicator} />}
        </Link>
      </div>
    );
  }
}

function findTransitionTarget(
  items: NavItem[],
  stage: Stage,
): { item: NavItem; parentStage: Stage } | null {
  for (const item of items) {
    if (item.children !== undefined) {
      const child = item.children.find((c) => c.stage === stage);
      if (child !== undefined) {
        return { item: child, parentStage: item.stage };
      }
    } else if (item.stage === stage) {
      return { item, parentStage: item.stage };
    }
  }
  return null;
}

export default function ChallengeNav({ challengeId }: ChallengeNavProps) {
  const pathname = usePathname();
  const display = useDisplay();

  const [challenge] = useContext(ChallengeContext) as [
    Challenge | null,
    unknown,
  ];
  const live = useLiveChallenge();
  const navContainerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const activeItemRef = useRef<HTMLAnchorElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const itemElementsRef = useRef<Map<Stage, HTMLElement>>(new Map());
  const focusFirstDropdownItemRef = useRef(false);

  const [autoNavigate] = useSetting({
    key: 'live-auto-navigate',
    defaultValue: false,
  });
  const [openDropdown, setOpenDropdown] = useState<Stage | null>(null);
  const [dropdownLeft, setDropdownLeft] = useState<number>(0);
  const [transitionStage, setTransitionStage] = useState<Stage | null>(null);
  const [popupLeft, setPopupLeft] = useState<number | null>(null);
  const prevLiveStageRef = useRef<Stage | null>(null);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const transitionTimerRef = useRef<NodeJS.Timeout | null>(null);

  const registerItemElement = useCallback(
    (stage: Stage, el: HTMLElement | null) => {
      if (el !== null) {
        itemElementsRef.current.set(stage, el);
      } else {
        itemElementsRef.current.delete(stage);
      }
    },
    [],
  );

  const cancelDropdownClose = useCallback(() => {
    if (closeTimeoutRef.current !== null) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, []);

  const closeDropdownImmediate = useCallback(() => {
    cancelDropdownClose();
    setOpenDropdown(null);
  }, [cancelDropdownClose]);

  const computeDropdownLeft = useCallback((stage: Stage): number => {
    const navEl = navContainerRef.current;
    const triggerEl = itemElementsRef.current.get(stage);
    if (navEl === null || triggerEl === undefined) {
      return 0;
    }
    const navRect = navEl.getBoundingClientRect();
    const triggerRect = triggerEl.getBoundingClientRect();
    const menuWidth = 180;
    const rawLeft = triggerRect.left - navRect.left;
    return Math.max(8, Math.min(rawLeft, navRect.width - menuWidth - 8));
  }, []);

  const focusFirstDropdownItem = useCallback(() => {
    const firstItem = dropdownRef.current?.querySelector<HTMLAnchorElement>(
      'a:not([aria-disabled="true"])',
    );
    firstItem?.focus();
  }, []);

  const handleDropdownOpen = useCallback(
    (stage: Stage, focusFirst = false) => {
      cancelDropdownClose();
      if (focusFirst && openDropdown === stage) {
        focusFirstDropdownItem();
        return;
      }
      focusFirstDropdownItemRef.current = focusFirst;
      if (!display.isCompact()) {
        setDropdownLeft(computeDropdownLeft(stage));
      }
      setOpenDropdown(stage);
    },
    [
      cancelDropdownClose,
      computeDropdownLeft,
      display,
      focusFirstDropdownItem,
      openDropdown,
    ],
  );

  const handleDropdownToggle = useCallback(
    (stage: Stage) => {
      if (openDropdown === stage) {
        closeDropdownImmediate();
      } else {
        handleDropdownOpen(stage);
      }
    },
    [openDropdown, closeDropdownImmediate, handleDropdownOpen],
  );

  const handleDropdownClose = useCallback(() => {
    cancelDropdownClose();
    closeTimeoutRef.current = setTimeout(() => {
      setOpenDropdown(null);
      closeTimeoutRef.current = null;
    }, 150);
  }, [cancelDropdownClose]);

  const liveStage =
    live.isLive && live.isStreaming ? (live.currentStage?.stage ?? null) : null;

  useEffect(() => {
    if (
      liveStage !== null &&
      liveStage !== prevLiveStageRef.current &&
      !autoNavigate
    ) {
      setTransitionStage(liveStage);
      if (transitionTimerRef.current !== null) {
        clearTimeout(transitionTimerRef.current);
      }
      transitionTimerRef.current = setTimeout(() => {
        setTransitionStage(null);
        transitionTimerRef.current = null;
      }, STAGE_TRANSITION_DELAY);
    }
    prevLiveStageRef.current = liveStage;
  }, [liveStage, autoNavigate]);

  // Close open dropdown on navigation.
  useEffect(() => {
    closeDropdownImmediate();
  }, [pathname, closeDropdownImmediate]);

  // Focus first accessible dropdown item when opened via keyboard ArrowDown.
  useEffect(() => {
    if (openDropdown === null || !focusFirstDropdownItemRef.current) {
      return;
    }
    focusFirstDropdownItemRef.current = false;
    focusFirstDropdownItem();
  }, [openDropdown, focusFirstDropdownItem]);

  // Close open dropdown on outside click or Escape key.
  useEffect(() => {
    if (openDropdown === null) {
      return;
    }

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (target === null) {
        return;
      }
      if (
        navContainerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      closeDropdownImmediate();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        const trigger = itemElementsRef.current.get(openDropdown);
        closeDropdownImmediate();
        trigger?.focus();
      }
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openDropdown, closeDropdownImmediate]);

  // Close desktop dropdown if the nav strip scrolls horizontally.
  useEffect(() => {
    const nav = navRef.current;
    if (nav === null || openDropdown === null || display.isCompact()) {
      return;
    }
    const onScroll = () => {
      closeDropdownImmediate();
    };
    nav.addEventListener('scroll', onScroll, { passive: true });
    return () => nav.removeEventListener('scroll', onScroll);
  }, [openDropdown, display, closeDropdownImmediate]);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current !== null) {
        clearTimeout(closeTimeoutRef.current);
      }
      if (transitionTimerRef.current !== null) {
        clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    // Scroll active item into view on mobile.
    if (display.isCompact() && activeItemRef.current && navRef.current) {
      const nav = navRef.current;
      const item = activeItemRef.current;
      const itemLeft = item.offsetLeft;
      const navWidth = nav.offsetWidth;
      const itemWidth = item.offsetWidth;

      nav.scrollLeft = itemLeft - (navWidth - itemWidth) / 2;
    }
  }, [pathname, display]);

  const isStageAccessible = (stage: Stage): boolean => {
    if (challenge === null) {
      return false;
    }

    if (stage === Stage.UNKNOWN) {
      return true;
    }

    // The current live stage is always navigable.
    if (
      live.isLive &&
      live.currentStage !== null &&
      stage === live.currentStage.stage
    ) {
      return true;
    }

    switch (challenge.type) {
      case ChallengeType.TOB: {
        const rooms = (challenge as TobRaid).tobRooms;

        switch (stage) {
          case Stage.TOB_MAIDEN:
            return !!rooms.maiden;
          case Stage.TOB_BLOAT:
            return !!rooms.bloat;
          case Stage.TOB_NYLOCAS:
            return !!rooms.nylocas;
          case Stage.TOB_SOTETSEG:
            return !!rooms.sotetseg;
          case Stage.TOB_XARPUS:
            return !!rooms.xarpus;
          case Stage.TOB_VERZIK:
            return !!rooms.verzik;
          default:
            return false;
        }
      }
      case ChallengeType.TFA:
        return (challenge as TfaRaid).tfa.bosses.some(
          (boss) => boss.stage === stage,
        );
      case ChallengeType.COLOSSEUM: {
        const waves = (challenge as ColosseumChallenge).colosseum.waves;
        const offset = stage - Stage.COLOSSEUM_WAVE_1;
        return offset < waves.length;
      }
      case ChallengeType.INFERNO: {
        const waves = (challenge as InfernoChallenge).inferno.waves;
        const offset = stage - Stage.INFERNO_WAVE_1;
        return offset < waves.length;
      }
      case ChallengeType.MOKHAIOTL: {
        const delves = (challenge as MokhaiotlChallenge).mokhaiotl.delves;
        const offset = stage - Stage.MOKHAIOTL_DELVE_1;
        return offset < delves.length;
      }
    }

    return false;
  };

  let navItems: NavItem[] = [];

  if (challenge !== null) {
    switch (challenge.type) {
      case ChallengeType.TOB:
        navItems = TOB_NAV_ITEMS;
        break;
      case ChallengeType.TFA:
        navItems = tfaNavItems(isStageAccessible);
        break;
      case ChallengeType.COLOSSEUM:
        navItems = COLOSSEUM_NAV_ITEMS;
        break;
      case ChallengeType.INFERNO:
        navItems = INFERNO_NAV_ITEMS;
        break;
      case ChallengeType.MOKHAIOTL:
        navItems = MOKHAIOTL_NAV_ITEMS;
        break;
    }
  }

  const transitionTarget =
    transitionStage !== null
      ? findTransitionTarget(navItems, transitionStage)
      : null;

  const transitionParentStage = transitionTarget?.parentStage ?? null;

  useEffect(() => {
    if (transitionParentStage === null || display.isCompact()) {
      setPopupLeft(null);
      return;
    }
    const navEl = navContainerRef.current;
    const anchorEl = itemElementsRef.current.get(transitionParentStage);
    if (navEl === null || anchorEl === undefined) {
      setPopupLeft(null);
      return;
    }
    const navRect = navEl.getBoundingClientRect();
    const anchorRect = anchorEl.getBoundingClientRect();
    const center = anchorRect.left + anchorRect.width / 2 - navRect.left;
    const margin = 150;
    const clamped =
      navRect.width > margin * 2
        ? Math.max(margin, Math.min(center, navRect.width - margin))
        : navRect.width / 2;
    setPopupLeft(clamped);
  }, [transitionParentStage, display]);

  if (challenge === null) {
    return null;
  }

  const openDropdownItem =
    openDropdown !== null
      ? (navItems.find(
          (item) => item.stage === openDropdown && item.children !== undefined,
        ) ?? null)
      : null;

  const baseUrl = challengeUrl(challenge.type, challengeId);

  const dropdownContent =
    openDropdownItem?.children !== undefined ? (
      <div
        ref={dropdownRef}
        role="menu"
        className={styles.dropdownContent}
        style={display.isCompact() ? undefined : { left: `${dropdownLeft}px` }}
        onMouseEnter={display.isCompact() ? undefined : cancelDropdownClose}
        onMouseLeave={display.isCompact() ? undefined : handleDropdownClose}
        onClick={(e) => {
          if (display.isCompact() && e.target === e.currentTarget) {
            closeDropdownImmediate();
          }
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
            return;
          }
          const links = Array.from(
            dropdownRef.current?.querySelectorAll<HTMLAnchorElement>(
              'a:not([aria-disabled="true"])',
            ) ?? [],
          );
          if (links.length === 0) {
            return;
          }
          e.preventDefault();
          const currentIndex = links.indexOf(
            document.activeElement as HTMLAnchorElement,
          );
          const nextIndex =
            e.key === 'ArrowDown'
              ? (currentIndex + 1) % links.length
              : (currentIndex - 1 + links.length) % links.length;
          links[nextIndex].focus();
        }}
      >
        {openDropdownItem.children.map((child) => {
          const path = `${baseUrl}/${child.path}`;
          const isChildAccessible = isStageAccessible(child.stage);
          const isActive = pathname === path;
          const isChildLive = child.stage === liveStage;

          return (
            <Link
              key={child.stage}
              role="menuitem"
              href={isChildAccessible ? path : '#'}
              prefetch={false}
              aria-current={isActive ? 'page' : undefined}
              aria-disabled={!isChildAccessible || undefined}
              tabIndex={isChildAccessible ? undefined : -1}
              className={`${styles.dropdownItem} ${
                isActive ? styles.active : ''
              } ${!isChildAccessible ? styles.disabled : ''}`}
              onClick={(e) => {
                if (!isChildAccessible) {
                  e.preventDefault();
                } else {
                  closeDropdownImmediate();
                }
              }}
              ref={isActive ? activeItemRef : null}
              style={child.styles}
            >
              {child.icon}
              {child.label}
              {isChildLive && <span className={styles.liveIndicator} />}
            </Link>
          );
        })}
      </div>
    ) : null;

  return (
    <nav
      ref={navContainerRef}
      className={styles.nav}
      data-blert-disable-sidebar="true"
    >
      <div className={styles.navItems} ref={navRef}>
        {navItems.map((item) => (
          <NavItemComponent
            key={item.stage}
            item={item}
            challengeType={challenge.type}
            challengeId={challengeId}
            pathname={pathname}
            isStageAccessible={isStageAccessible}
            liveStage={liveStage}
            activeItemRef={activeItemRef}
            dropdownOpen={openDropdown === item.stage}
            onDropdownOpen={handleDropdownOpen}
            onDropdownToggle={handleDropdownToggle}
            onDropdownClose={handleDropdownClose}
            onDropdownCloseImmediate={closeDropdownImmediate}
            registerItemElement={registerItemElement}
          />
        ))}
      </div>
      {dropdownContent !== null &&
        (display.isCompact()
          ? createPortal(dropdownContent, document.body)
          : dropdownContent)}
      {transitionTarget !== null &&
        openDropdown !== transitionTarget.parentStage && (
          <StageTransitionPopup
            name={stageName(transitionTarget.item.stage)}
            href={`${baseUrl}/${transitionTarget.item.path}`}
            left={popupLeft}
            onDismiss={() => setTransitionStage(null)}
          />
        )}
    </nav>
  );
}
