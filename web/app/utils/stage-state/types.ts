import { BlertChartFormat } from '@blert/bcf';
import {
  Attack,
  Challenge,
  Coords,
  EquipmentSlot,
  Event,
  GuardianProperties,
  MaidenCrabProperties,
  MoiaProperties,
  MokhaiotlProperties,
  NpcAttackAction,
  NyloProperties,
  OcellusProperties,
  PlayerUpdateEvent,
  PrayerSet,
  RoomNpc,
  RoomNpcType,
  Skill,
  SkillLevel,
  Spell,
  VerzikCrabProperties,
} from '@blert/common';

export type Nullable<T> = T | null;

export type Item = {
  id: number;
  name: string;
  quantity: number;
};

export type PlayerEquipment = Record<EquipmentSlot, Item | null>;

export type PlayerState = Omit<PlayerUpdateEvent, 'type' | 'stage'> & {
  attack?: Attack & { damage?: number };
  spell?: Spell;
  diedThisTick: boolean;
  isDead: boolean;
  equipment: PlayerEquipment;
  skills: Partial<Record<Skill, SkillLevel>>;
  customState: CustomPlayerState[];
};

export type CustomPlayerState = {
  label: string;
  fullText?: string;
  icon?: string;
};

export type NpcState = {
  attacks: NpcAttackAction[];
  position: Coords;
  hitpoints: SkillLevel;
  prayers: PrayerSet;
  id: number;
  size: number;
  properties: NpcProperties;
  label?: string;
};

export type NpcProperties =
  | { type: RoomNpcType.BASIC }
  | { type: RoomNpcType.MOKHAIOTL; value: MokhaiotlProperties }
  | { type: RoomNpcType.GUARDIAN; value: GuardianProperties }
  | { type: RoomNpcType.MOIA; value: MoiaProperties }
  | { type: RoomNpcType.OCELLUS; value: OcellusProperties };

export type EnhancedRoomNpc = RoomNpc & {
  stateByTick: Nullable<NpcState>[];
  relevant: boolean;
};

export type EnhancedMaidenCrab = EnhancedRoomNpc & {
  maidenCrab: MaidenCrabProperties;
};

export type EnhancedNylo = EnhancedRoomNpc & {
  nylo: NyloProperties;
};

export type EnhancedVerzikCrab = EnhancedRoomNpc & {
  verzikCrab: VerzikCrabProperties;
};

export type StagePlayer = {
  stateByTick: Nullable<PlayerState>[];
  hasZeal: boolean;
};

export type EventTickMap = Record<number, Event[]>;
export type EventTypeMap = Record<string, Event[]>;
export type PlayerStateMap = Map<string, StagePlayer>;
export type RoomNpcMap = Map<number, EnhancedRoomNpc>;

export type EventState = {
  eventsByTick: EventTickMap;
  eventsByType: EventTypeMap;
  playerState: PlayerStateMap;
  npcState: RoomNpcMap;
  bcf: BlertChartFormat;
};

export type StageEventsError = 'rate-limited' | 'error';

export type StageState<T extends Challenge> = EventState & {
  challenge: T | null;
  events: Event[];
  totalTicks: number;
  loading: boolean;
  isLive: boolean;
  /** Whether the live stage is actively producing events. */
  isStreaming: boolean;
};

export type StageEventsState<T extends Challenge> = StageState<T> & {
  error: StageEventsError | null;
  retry: () => void;
};
