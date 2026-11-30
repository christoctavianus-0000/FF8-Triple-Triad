import { ALL_CARDS, CARDS_BY_ID } from '../data/cards';
import { NPCS, NPCS_BY_ID, QUEEN_FORGED_CARD_IDS, QUEEN_QUEST_STEPS } from '../data/opponents';
import { REGION_ORDER, REGIONS } from '../data/regions';
import type {
  MatchState,
  ProfileState,
  RareCardHolder,
  RegionId,
  RegionState,
  SavedDeck,
  SpecialRule,
  TradeResolution,
  TradeRule,
} from '../types/tripleTriad';

export const PROFILE_STORAGE_KEY = 'ff8_tt_profile_v1';

export const STARTER_CARD_IDS: readonly string[] = [
  'geezard',
  'funguar',
  'bite-bug',
  'red-bat',
  'blobra',
  'gayla',
  'gesper',
];

const VALID_SPECIAL_RULES = new Set<SpecialRule>([
  'open',
  'same',
  'sameWall',
  'plus',
  'elemental',
  'random',
  'suddenDeath',
]);

const VALID_TRADE_RULES = new Set<TradeRule>(['one', 'diff', 'direct', 'all']);

export function createInitialRareHolders(): Record<string, RareCardHolder> {
  const holders: Record<string, RareCardHolder> = {};
  const forgedSet = new Set(QUEEN_FORGED_CARD_IDS);

  for (const card of ALL_CARDS) {
    if (!card.isRare) continue;
    holders[card.id] = forgedSet.has(card.id) ? 'unforged' : 'unforged';
  }
  for (const npc of NPCS) {
    for (const rareId of npc.rareCardIds) {
      if (forgedSet.has(rareId)) {
        holders[rareId] = 'unforged';
      } else {
        holders[rareId] = `npc:${npc.id}`;
      }
    }
  }
  return holders;
}

export function createInitialRegions(): Record<RegionId, RegionState> {
  const regions = {} as Record<RegionId, RegionState>;
  for (const id of REGION_ORDER) {
    regions[id] = {
      id,
      specialRules: [...REGIONS[id].defaultRules],
      tradeRule: REGIONS[id].defaultTradeRule,
    };
  }
  return regions;
}

const DEFAULT_DECK_SLOTS: readonly { id: string; name: string }[] = [
  { id: 'deck_1', name: 'Balamb Starter' },
  { id: 'deck_2', name: 'Custom Deck 2' },
  { id: 'deck_3', name: 'Custom Deck 3' },
  { id: 'deck_4', name: 'Custom Deck 4' },
  { id: 'deck_5', name: 'Custom Deck 5' },
];

export function repairDeckCards(
  rawCards: readonly unknown[],
  collection: Readonly<Record<string, number>>,
): string[] {
  const kept: Array<string | null> = new Array(5).fill(null);
  const usedCounts: Record<string, number> = {};

  for (let i = 0; i < 5; i += 1) {
    const id = typeof rawCards[i] === 'string' ? (rawCards[i] as string) : null;
    if (id && CARDS_BY_ID[id] && (usedCounts[id] ?? 0) < (collection[id] ?? 0)) {
      kept[i] = id;
      usedCounts[id] = (usedCounts[id] ?? 0) + 1;
    }
  }

  const ownedSorted = ALL_CARDS.filter((c) => (collection[c.id] ?? 0) > 0).sort((a, b) => {
    const sumA = a.ranks.top + a.ranks.right + a.ranks.bottom + a.ranks.left;
    const sumB = b.ranks.top + b.ranks.right + b.ranks.bottom + b.ranks.left;
    return b.level - a.level || sumB - sumA || a.index - b.index;
  });

  for (let i = 0; i < 5; i += 1) {
    if (kept[i] !== null) continue;
    const replacement = ownedSorted.find(
      (c) => (usedCounts[c.id] ?? 0) < (collection[c.id] ?? 0),
    );
    if (replacement) {
      kept[i] = replacement.id;
      usedCounts[replacement.id] = (usedCounts[replacement.id] ?? 0) + 1;
    } else {
      kept[i] = STARTER_CARD_IDS[i] ?? 'geezard';
    }
  }

  return kept as string[];
}

export function createDefaultDecks(
  seedCards: readonly string[] = STARTER_CARD_IDS.slice(0, 5),
): SavedDeck[] {
  return DEFAULT_DECK_SLOTS.map((slot, idx) => ({
    id: slot.id,
    name: slot.name,
    cards: idx === 0 ? [...seedCards.slice(0, 5)] : [...STARTER_CARD_IDS.slice(0, 5)],
  }));
}

export function createDefaultProfile(): ProfileState {
  const collection: Record<string, number> = {};
  for (const id of STARTER_CARD_IDS) {
    collection[id] = 1;
  }
  const starterHand = STARTER_CARD_IDS.slice(0, 5);

  return {
    version: 1,
    collection,
    everCollectedIds: [...STARTER_CARD_IDS],
    lostCardHolders: {},
    rareCardHolders: createInitialRareHolders(),
    regions: createInitialRegions(),
    carriedRegionId: 'balamb',
    carriedRules: [...REGIONS.balamb.defaultRules],
    dominanceRegionId: 'balamb',
    dominanceLevel: 1,
    degenerationCounter: 0,
    queenRegionId: 'dollet',
    queenTradeRule: 'one',
    queenQuestStep: 0,
    queenForgedCardIds: [],
    defeatedNpcIds: [],
    ccGroupStage: 0,
    decks: createDefaultDecks(starterHand),
    activeDeckId: 'deck_1',
    lastDeckIds: starterHand,
    settings: {
      soundEnabled: true,
      bgmEnabled: false,
      ruleSpreadEnabled: true,
      sandboxMode: false,
      showHints: true,
    },
    stats: {
      wins: 0,
      losses: 0,
      draws: 0,
      totalFlips: 0,
      maxComboWave: 0,
      currentStreak: 0,
      bestStreak: 0,
    },
  };
}

export function getTotalCardCount(collection: Readonly<Record<string, number>>): number {
  let total = 0;
  for (const count of Object.values(collection)) {
    if (count > 0) total += count;
  }
  return total;
}

export function getUniqueCollectedCount(collection: Readonly<Record<string, number>>): number {
  let count = 0;
  for (const card of ALL_CARDS) {
    if ((collection[card.id] ?? 0) > 0) count += 1;
  }
  return count;
}

export function getEffectiveCollection(profile: ProfileState): Record<string, number> {
  if (!profile.settings.sandboxMode) {
    return profile.collection;
  }
  const all: Record<string, number> = {};
  for (const card of ALL_CARDS) {
    all[card.id] = card.isRare ? 1 : Math.max(5, profile.collection[card.id] ?? 5);
  }
  return all;
}

export function sanitizeProfile(raw: unknown): ProfileState {
  const fallback = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<ProfileState>;

  const collection: Record<string, number> = {};
  if (obj.collection && typeof obj.collection === 'object') {
    for (const [id, count] of Object.entries(obj.collection)) {
      const card = CARDS_BY_ID[id];
      if (!card || typeof count !== 'number' || !Number.isFinite(count)) continue;
      const clamped = card.isRare ? Math.min(1, Math.floor(count)) : Math.min(99, Math.floor(count));
      if (clamped > 0) collection[id] = clamped;
    }
  }
  if (getTotalCardCount(collection) < 5) {
    for (const id of STARTER_CARD_IDS) {
      if (getTotalCardCount(collection) >= 7) break;
      collection[id] = Math.max(1, collection[id] ?? 0);
    }
  }

  const rareCardHolders = createInitialRareHolders();
  const defaultRareHolders = createInitialRareHolders();
  if (obj.rareCardHolders && typeof obj.rareCardHolders === 'object') {
    for (const [id, holder] of Object.entries(obj.rareCardHolders)) {
      if (!CARDS_BY_ID[id]?.isRare || typeof holder !== 'string') continue;
      if (
        holder === 'player' ||
        holder === 'unforged' ||
        holder === 'queen' ||
        (holder.startsWith('npc:') && NPCS_BY_ID[holder.slice(4)])
      ) {
        rareCardHolders[id] = holder as RareCardHolder;
      }
    }
  }
  // Keep collection & rareCardHolders consistent
  for (const card of ALL_CARDS) {
    if (!card.isRare) continue;
    if ((collection[card.id] ?? 0) > 0) {
      rareCardHolders[card.id] = 'player';
    } else if (rareCardHolders[card.id] === 'player') {
      collection[card.id] = 1;
    }
  }

  const everCollectedSet = new Set<string>(Object.keys(collection));
  if (Array.isArray(obj.everCollectedIds)) {
    for (const id of obj.everCollectedIds) {
      if (typeof id === 'string' && CARDS_BY_ID[id]) {
        everCollectedSet.add(id);
      }
    }
  }

  const lostCardHolders: Record<string, RareCardHolder> = {};
  if (obj.lostCardHolders && typeof obj.lostCardHolders === 'object') {
    for (const [id, holder] of Object.entries(obj.lostCardHolders)) {
      if (!CARDS_BY_ID[id] || (collection[id] ?? 0) > 0 || typeof holder !== 'string') continue;
      if (
        holder === 'queen' ||
        (holder.startsWith('npc:') && NPCS_BY_ID[holder.slice(4)])
      ) {
        lostCardHolders[id] = holder as RareCardHolder;
        everCollectedSet.add(id);
      }
    }
  }

  // Legacy migration: infer lost rare cards if holder shifted away from default
  for (const card of ALL_CARDS) {
    if (!card.isRare || (collection[card.id] ?? 0) > 0) continue;
    const currentHolder = rareCardHolders[card.id];
    const defaultHolder = defaultRareHolders[card.id];
    if (
      currentHolder &&
      currentHolder !== 'unforged' &&
      currentHolder !== 'player' &&
      (currentHolder === 'queen' || currentHolder !== defaultHolder)
    ) {
      everCollectedSet.add(card.id);
      if (!lostCardHolders[card.id]) {
        lostCardHolders[card.id] = currentHolder;
      }
    }
  }

  const regions = createInitialRegions();
  if (obj.regions && typeof obj.regions === 'object') {
    for (const id of REGION_ORDER) {
      const saved = obj.regions[id];
      if (!saved || typeof saved !== 'object') continue;
      const specialRules = Array.isArray(saved.specialRules)
        ? Array.from(new Set(saved.specialRules.filter((r): r is SpecialRule => VALID_SPECIAL_RULES.has(r))))
        : regions[id].specialRules;
      const tradeRule = VALID_TRADE_RULES.has(saved.tradeRule)
        ? saved.tradeRule
        : regions[id].tradeRule;
      regions[id] = { id, specialRules, tradeRule };
    }
  }

  const queenRegionId: RegionId =
    obj.queenRegionId && REGION_ORDER.includes(obj.queenRegionId)
      ? obj.queenRegionId
      : fallback.queenRegionId;

  const queenTradeRule: TradeRule =
    obj.queenTradeRule && VALID_TRADE_RULES.has(obj.queenTradeRule)
      ? obj.queenTradeRule
      : fallback.queenTradeRule;

  const dominanceRegionId: RegionId =
    obj.dominanceRegionId && REGION_ORDER.includes(obj.dominanceRegionId)
      ? obj.dominanceRegionId
      : fallback.dominanceRegionId;

  const carriedRegionId: RegionId | null =
    obj.carriedRegionId && REGION_ORDER.includes(obj.carriedRegionId)
      ? obj.carriedRegionId
      : null;

  const carriedRules = Array.isArray(obj.carriedRules)
    ? Array.from(new Set(obj.carriedRules.filter((r): r is SpecialRule => VALID_SPECIAL_RULES.has(r))))
    : fallback.carriedRules;

  const defeatedNpcIds = Array.isArray(obj.defeatedNpcIds)
    ? Array.from(new Set(obj.defeatedNpcIds.filter((id) => Boolean(NPCS_BY_ID[id]))))
    : [];

  const queenForgedCardIds = Array.isArray(obj.queenForgedCardIds)
    ? Array.from(new Set(obj.queenForgedCardIds.filter((id) => Boolean(CARDS_BY_ID[id]))))
    : [];

  const sandboxMode = obj.settings?.sandboxMode ?? false;
  const repairPool: Record<string, number> = sandboxMode
    ? Object.fromEntries(ALL_CARDS.map((c) => [c.id, c.isRare ? 1 : Math.max(5, collection[c.id] ?? 5)]))
    : collection;

  const lastDeckIds = repairDeckCards(
    Array.isArray(obj.lastDeckIds) ? obj.lastDeckIds : fallback.lastDeckIds,
    repairPool,
  );

  const rawDecks = Array.isArray(obj.decks) ? obj.decks : null;
  const decks: SavedDeck[] = DEFAULT_DECK_SLOTS.map((slot, idx) => {
    const saved = rawDecks?.find((d) => d && typeof d === 'object' && d.id === slot.id);
    if (saved) {
      const cleanName =
        typeof saved.name === 'string' && saved.name.trim().length > 0
          ? saved.name.trim().slice(0, 24)
          : slot.name;
      return {
        id: slot.id,
        name: cleanName,
        cards: repairDeckCards(Array.isArray(saved.cards) ? saved.cards : [], repairPool),
      };
    }
    return {
      id: slot.id,
      name: slot.name,
      cards: idx === 0 ? [...lastDeckIds] : repairDeckCards([], repairPool),
    };
  });

  const activeDeckId =
    typeof obj.activeDeckId === 'string' && decks.some((d) => d.id === obj.activeDeckId)
      ? obj.activeDeckId
      : 'deck_1';

  return {
    version: 1,
    collection,
    everCollectedIds: Array.from(everCollectedSet),
    lostCardHolders,
    rareCardHolders,
    regions,
    carriedRegionId,
    carriedRules,
    dominanceRegionId,
    dominanceLevel:
      typeof obj.dominanceLevel === 'number' && Number.isFinite(obj.dominanceLevel)
        ? Math.max(0, Math.min(10, Math.floor(obj.dominanceLevel)))
        : fallback.dominanceLevel,
    degenerationCounter:
      typeof obj.degenerationCounter === 'number' && Number.isFinite(obj.degenerationCounter)
        ? Math.max(0, Math.min(256, Math.floor(obj.degenerationCounter)))
        : fallback.degenerationCounter,
    queenRegionId,
    queenTradeRule,
    queenQuestStep:
      typeof obj.queenQuestStep === 'number' && Number.isFinite(obj.queenQuestStep)
        ? Math.max(0, Math.min(QUEEN_QUEST_STEPS.length, Math.floor(obj.queenQuestStep)))
        : 0,
    queenForgedCardIds,
    defeatedNpcIds,
    ccGroupStage:
      typeof obj.ccGroupStage === 'number' && Number.isFinite(obj.ccGroupStage)
        ? Math.max(0, Math.min(7, Math.floor(obj.ccGroupStage)))
        : 0,
    decks,
    activeDeckId,
    lastDeckIds,
    settings: {
      soundEnabled: obj.settings?.soundEnabled ?? true,
      bgmEnabled: obj.settings?.bgmEnabled ?? false,
      ruleSpreadEnabled: obj.settings?.ruleSpreadEnabled ?? true,
      sandboxMode,
      showHints: obj.settings?.showHints ?? true,
    },
    stats: {
      wins: Math.max(0, Math.floor(obj.stats?.wins ?? 0)),
      losses: Math.max(0, Math.floor(obj.stats?.losses ?? 0)),
      draws: Math.max(0, Math.floor(obj.stats?.draws ?? 0)),
      totalFlips: Math.max(0, Math.floor(obj.stats?.totalFlips ?? 0)),
      maxComboWave: Math.max(0, Math.floor(obj.stats?.maxComboWave ?? 0)),
      currentStreak: Math.max(0, Math.floor(obj.stats?.currentStreak ?? 0)),
      bestStreak: Math.max(0, Math.floor(obj.stats?.bestStreak ?? 0)),
    },
  };
}

export function loadProfile(): ProfileState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultProfile();
  }
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    return sanitizeProfile(JSON.parse(raw));
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: ProfileState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetProfile(): ProfileState {
  const fresh = createDefaultProfile();
  saveProfile(fresh);
  return fresh;
}

export interface ProfileTradeOutcome {
  profile: ProfileState;
  appliedTrade: TradeResolution;
  queenForgeMessages: string[];
}

export function applyTradeToProfile(
  profile: ProfileState,
  trade: TradeResolution,
  opponentNpcId: string | null,
  skipCollectionMutation: boolean,
): ProfileTradeOutcome {
  if (skipCollectionMutation) {
    return {
      profile,
      appliedTrade: { gainedByPlayer: [], lostByPlayer: [], protectedCardIds: [] },
      queenForgeMessages: [],
    };
  }

  const nextCollection: Record<string, number> = { ...profile.collection };
  const nextEverCollected = new Set<string>([
    ...profile.everCollectedIds,
    ...Object.keys(profile.collection),
  ]);
  const nextLostHolders: Record<string, RareCardHolder> = { ...profile.lostCardHolders };
  const nextHolders: Record<string, RareCardHolder> = { ...profile.rareCardHolders };
  const nextForged = new Set(profile.queenForgedCardIds);
  const queenForgeMessages: string[] = [];

  const gainedApplied: string[] = [];
  for (const id of trade.gainedByPlayer) {
    const card = CARDS_BY_ID[id];
    if (!card) continue;
    if (card.isRare) {
      if ((nextCollection[id] ?? 0) === 0) {
        nextCollection[id] = 1;
        nextHolders[id] = 'player';
        nextEverCollected.add(id);
        delete nextLostHolders[id];
        gainedApplied.push(id);
      }
    } else {
      nextCollection[id] = Math.min(99, (nextCollection[id] ?? 0) + 1);
      nextEverCollected.add(id);
      delete nextLostHolders[id];
      gainedApplied.push(id);
    }
  }

  const lostApplied: string[] = [];
  const protectedCardIds: string[] = [];

  for (const id of trade.lostByPlayer) {
    const card = CARDS_BY_ID[id];
    if (!card) continue;
    const currentCount = nextCollection[id] ?? 0;
    if (currentCount <= 0) continue;

    // 5-card softlock protection: never drop total cards below 5
    if (getTotalCardCount(nextCollection) <= 5) {
      protectedCardIds.push(id);
      continue;
    }

    if (currentCount === 1) {
      delete nextCollection[id];
    } else {
      nextCollection[id] = currentCount - 1;
    }
    lostApplied.push(id);
    nextEverCollected.add(id);

    const targetHolder: RareCardHolder = opponentNpcId ? `npc:${opponentNpcId}` : 'queen';
    if ((nextCollection[id] ?? 0) === 0) {
      nextLostHolders[id] = targetHolder;
    }

    if (card.isRare) {
      nextHolders[id] = targetHolder;

      // Check Queen of Cards rare card creation quest
      if (opponentNpcId === 'queen-of-cards') {
        const step = QUEEN_QUEST_STEPS.find(
          (s) => s.loseCardId === id && !nextForged.has(s.forgedCardId),
        );
        if (step) {
          nextForged.add(step.forgedCardId);
          nextHolders[step.forgedCardId] = `npc:${step.reclaimNpcId}`;
          const forgedCard = CARDS_BY_ID[step.forgedCardId];
          const holderNpc = NPCS_BY_ID[step.reclaimNpcId];
          queenForgeMessages.push(
            `The Queen of Cards painted a new rare card: ${forgedCard.name}! Find it with ${holderNpc.name} (${holderNpc.location}).`,
          );
        }
      }
    }
  }

  const completedCount = QUEEN_QUEST_STEPS.filter((s) =>
    nextForged.has(s.forgedCardId),
  ).length;

  const repairedDecks = profile.decks.map((d) => ({
    ...d,
    cards: repairDeckCards(d.cards, nextCollection),
  }));
  const activeAfterTrade =
    repairedDecks.find((d) => d.id === profile.activeDeckId) ?? repairedDecks[0];

  return {
    profile: {
      ...profile,
      collection: nextCollection,
      everCollectedIds: Array.from(nextEverCollected),
      lostCardHolders: nextLostHolders,
      rareCardHolders: nextHolders,
      queenForgedCardIds: Array.from(nextForged),
      queenQuestStep: completedCount,
      decks: repairedDecks,
      lastDeckIds: activeAfterTrade ? [...activeAfterTrade.cards] : profile.lastDeckIds,
    },
    appliedTrade: {
      gainedByPlayer: gainedApplied,
      lostByPlayer: lostApplied,
      protectedCardIds,
    },
    queenForgeMessages,
  };
}

export function getActiveDeck(profile: ProfileState): SavedDeck {
  return profile.decks.find((d) => d.id === profile.activeDeckId) ?? profile.decks[0];
}

export function updateDeckInProfile(
  profile: ProfileState,
  deckId: string,
  name: string,
  cards: readonly string[],
): ProfileState {
  const pool = getEffectiveCollection(profile);
  const cleanName = name.trim().slice(0, 24) || 'Custom Deck';
  const repairedCards = repairDeckCards(cards, pool);
  const decks = profile.decks.map((d) =>
    d.id === deckId ? { ...d, name: cleanName, cards: repairedCards } : d,
  );
  const nextLastDeckIds =
    deckId === profile.activeDeckId ? [...repairedCards] : profile.lastDeckIds;

  return {
    ...profile,
    decks,
    lastDeckIds: nextLastDeckIds,
  };
}

export function setActiveDeckInProfile(
  profile: ProfileState,
  deckId: string,
): ProfileState {
  const target = profile.decks.find((d) => d.id === deckId);
  if (!target) return profile;
  const pool = getEffectiveCollection(profile);
  const repaired = repairDeckCards(target.cards, pool);
  return {
    ...profile,
    activeDeckId: deckId,
    decks: profile.decks.map((d) => (d.id === deckId ? { ...d, cards: repaired } : d)),
    lastDeckIds: repaired,
  };
}

export function updateStatsAfterMatch(
  profile: ProfileState,
  match: MatchState,
  npcId: string | null,
): ProfileState {
  if (match.phase !== 'finished' || !match.winner) return profile;

  const isWin = match.winner === 'player';
  const isLoss = match.winner === 'opponent';
  const isDraw = match.winner === 'draw';

  let flips = 0;
  let maxWave = profile.stats.maxComboWave;
  for (const entry of match.history) {
    if (entry.actor === 'player') {
      flips += entry.flips.length;
      for (const f of entry.flips) {
        if (f.wave > maxWave) maxWave = f.wave;
      }
    }
  }

  const nextStreak = isWin ? profile.stats.currentStreak + 1 : isLoss ? 0 : profile.stats.currentStreak;
  const bestStreak = Math.max(profile.stats.bestStreak, nextStreak);

  const nextDefeated = new Set(profile.defeatedNpcIds);
  let nextCcStage = profile.ccGroupStage;
  if (isWin && npcId) {
    nextDefeated.add(npcId);
    const npc = NPCS_BY_ID[npcId];
    if (npc?.isCcMember && npc.ccRank && npc.ccRank > nextCcStage) {
      nextCcStage = npc.ccRank;
    }
  }

  return {
    ...profile,
    defeatedNpcIds: Array.from(nextDefeated),
    ccGroupStage: nextCcStage,
    stats: {
      wins: profile.stats.wins + (isWin ? 1 : 0),
      losses: profile.stats.losses + (isLoss ? 1 : 0),
      draws: profile.stats.draws + (isDraw ? 1 : 0),
      totalFlips: profile.stats.totalFlips + flips,
      maxComboWave: maxWave,
      currentStreak: nextStreak,
      bestStreak,
    },
  };
}

export interface TripleTriadSaveSummary {
  cardsCollected: number;
  totalCards: number;
  defeatedNpcs: number;
  ccGroupStage: number;
  queenQuestStep: number;
  wins: number;
  losses: number;
}

export function buildTripleTriadSummary(profile: ProfileState): TripleTriadSaveSummary {
  return {
    cardsCollected: profile.everCollectedIds.length,
    totalCards: ALL_CARDS.length,
    defeatedNpcs: profile.defeatedNpcIds.length,
    ccGroupStage: profile.ccGroupStage,
    queenQuestStep: profile.queenQuestStep,
    wins: profile.stats.wins,
    losses: profile.stats.losses,
  };
}

export function isDefaultStarterProfile(profile: ProfileState): boolean {
  const def = createDefaultProfile();
  return (
    profile.defeatedNpcIds.length === 0 &&
    profile.ccGroupStage === 0 &&
    profile.queenQuestStep === 0 &&
    profile.stats.wins === 0 &&
    profile.stats.losses === 0 &&
    profile.stats.draws === 0 &&
    profile.everCollectedIds.length === def.everCollectedIds.length &&
    profile.activeDeckId === def.activeDeckId &&
    JSON.stringify(profile.collection) === JSON.stringify(def.collection) &&
    JSON.stringify(profile.decks) === JSON.stringify(def.decks)
  );
}
