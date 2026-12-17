export const memoryScopes = ['shared', 'openai', 'anthropic', 'gemini', 'meta'] as const;
export type MemoryScope = typeof memoryScopes[number];

export function agentScopes(agent: string): MemoryScope[] {
  const normalized = agent.toLowerCase();
  const scope: MemoryScope =
    normalized === 'openai' || normalized === 'anthropic' ||
    normalized === 'gemini' || normalized === 'meta' ? normalized : 'shared';
  return scope === 'shared' ? ['shared'] : ['shared', scope];
}

export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((tag) =>
    tag.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40)
  ).filter(Boolean))];
}