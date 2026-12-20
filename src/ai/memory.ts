// NPC memory helpers. Pure functions; systems code stores the result in GameState.npcs[npcId].
import type { NpcMemory } from '../types/GameState';
import type { TalkResult } from './validate';
import { clamp } from './validate';

export const MAX_MEMORIES = 6;

export function newMemory(): NpcMemory { return { relationship: 0, memories: [] }; }

/** The last 6 memories, ready to send to /talk. */
export function memoriesForCall(m?: NpcMemory): string[] { return (m?.memories || []).slice(-MAX_MEMORIES); }

/** Returns the memory after a reply: relationship moved by -5..5 within -100..100, note appended, last 6 kept. */
export function applyTalkToMemory(m: NpcMemory | undefined, r: Pick<TalkResult, 'relationship_change' | 'memory_note'>): NpcMemory {
  const cur = m || newMemory();
  const memories = r.memory_note ? [...cur.memories, r.memory_note] : cur.memories.slice();
  return { relationship: clamp(cur.relationship + r.relationship_change, -100, 100), memories: memories.slice(-MAX_MEMORIES) };
}
