import { z } from 'zod';
import { pool } from './db.js';
import { agentScopes, normalizeTags, memoryScopes } from './memory-utils.js';

export const scopes = memoryScopes;
export type { MemoryScope } from './memory-utils.js';

export const memoryInput = z.object({
  scope: z.enum(scopes).default('shared'),
  title: z.string().trim().min(1).max(160),
  content: z.string().trim().min(1).max(20000),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([])
});
export const memoryPatch = memoryInput.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'At least one field is required.' }
);

export async function listMemories(options: { query?: string; agent?: string; limit?: number }) {
  const query = (options.query ?? '').trim().slice(0, 300);
  const allowedScopes = agentScopes(options.agent ?? 'shared');
  const limit = Math.min(Math.max(options.limit ?? 8, 1), 50);
  const queryTags = normalizeTags(query.split(/\s+/).filter((word) => word.length > 2));
  const result = await pool.query(
    `SELECT id, scope, title, content, tags, created_at, updated_at,
      CASE WHEN $1 = '' THEN 0::real ELSE
        ts_rank_cd(search_document, websearch_to_tsquery('simple', $1))
        + CASE WHEN cardinality(tags) > 0 AND tags && $3::text[] THEN 0.20::real ELSE 0::real END
        + CASE WHEN lower(title) LIKE '%' || lower($1) || '%' THEN 0.15::real ELSE 0::real END
      END AS relevance
     FROM memories
     WHERE scope = ANY($2::text[])
       AND ($1 = '' OR search_document @@ websearch_to_tsquery('simple', $1)
            OR (cardinality($3::text[]) > 0 AND tags && $3::text[])
            OR lower(title) LIKE '%' || lower($1) || '%')
     ORDER BY relevance DESC, updated_at DESC
     LIMIT $4`,
    [query, allowedScopes, queryTags, limit]
  );
  return result.rows;
}

export async function getMemory(id: string) {
  const result = await pool.query(
    'SELECT id, scope, title, content, tags, created_at, updated_at FROM memories WHERE id=$1',
    [id]
  );
  return result.rows[0] ?? null;
}

export async function createMemory(input: z.infer<typeof memoryInput>) {
  const result = await pool.query(
    `INSERT INTO memories (scope,title,content,tags) VALUES ($1,$2,$3,$4)
     RETURNING id,scope,title,content,tags,created_at,updated_at`,
    [input.scope, input.title, input.content, normalizeTags(input.tags)]
  );
  return result.rows[0];
}

export async function updateMemory(id: string, input: z.infer<typeof memoryPatch>) {
  const current = await getMemory(id);
  if (!current) return null;
  const next = { ...current, ...input, tags: input.tags ? normalizeTags(input.tags) : current.tags };
  const result = await pool.query(
    `UPDATE memories SET scope=$2,title=$3,content=$4,tags=$5,updated_at=now()
     WHERE id=$1 RETURNING id,scope,title,content,tags,created_at,updated_at`,
    [id, next.scope, next.title, next.content, next.tags]
  );
  return result.rows[0] ?? null;
}

export async function deleteMemory(id: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM memories WHERE id=$1', [id]);
  return (result.rowCount ?? 0) > 0;
}