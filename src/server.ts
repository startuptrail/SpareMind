import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, isProduction } from './config.js';
import { pool, checkDatabase } from './db.js';
import { createMemory, deleteMemory, getMemory, listMemories, memoryInput, memoryPatch, updateMemory } from './memory.js';
import { issueCsrfToken, requireAuth, requireCsrf, verifyAdminPassword } from './security.js';

const app = express();
const PgSession = connectPgSimple(session);
const dirname = path.dirname(fileURLToPath(import.meta.url));
if (isProduction) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"],
    imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"],
    objectSrc: ["'none'"], frameAncestors: ["'none'"]
  }}
}));
app.use(express.json({ limit: '256kb' }));
app.use(session({
  store: new PgSession({ pool, createTableIfMissing: true, tableName: 'user_sessions' }),
  name: 'sparemind.sid', secret: config.SESSION_SECRET,
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, secure: isProduction, sameSite: 'strict', maxAge: 12 * 60 * 60 * 1000 }
}));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false });

app.get('/api/health', async (_req, res) => {
  try { await checkDatabase(); res.json({ status: 'ok', database: 'connected', version: '0.2.1' }); }
  catch { res.status(503).json({ status: 'degraded', database: 'unavailable' }); }
});
app.get('/api/csrf', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ csrfToken: issueCsrfToken(req) });
});
app.post('/api/auth/login', loginLimiter, requireCsrf, (req, res, next) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!verifyAdminPassword(password)) { res.status(401).json({ error: 'Invalid credentials.' }); return; }
  req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.authenticated = true;
    const csrfToken = issueCsrfToken(req);
    req.session.save((saveError) => {
      if (saveError) return next(saveError);
      res.json({ authenticated: true, csrfToken });
    });
  });
});
app.get('/api/auth/me', (req, res) => res.json({ authenticated: Boolean(req.session.authenticated) }));
app.post('/api/auth/logout', requireAuth, requireCsrf, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('sparemind.sid', { httpOnly: true, secure: isProduction, sameSite: 'strict' });
    res.status(204).end();
  });
});
app.get('/api/providers', requireAuth, (_req, res) => {
  res.json({
    providers: { openai: Boolean(config.OPENAI_API_KEY), anthropic: Boolean(config.ANTHROPIC_API_KEY), gemini: Boolean(config.GEMINI_API_KEY), meta: false },
    note: 'Meta AI has no configured official API adapter. The meta memory scope is reserved for future use only.'
  });
});
app.get('/api/memories/:id', requireAuth, async (req, res, next) => {
  if (!/^\\d+$/.test(req.params.id)) { res.status(400).json({ error: 'Invalid memory ID.' }); return; }
  try {
    const memory = await getMemory(req.params.id);
    if (!memory) { res.status(404).json({ error: 'Memory not found.' }); return; }
    res.json({ memory });
  } catch (error) { next(error); }
});
app.get('/api/memories', requireAuth, async (req, res, next) => {
  try {
    const limit = Number(req.query.limit ?? 8);
    const memories = await listMemories({
      query: typeof req.query.q === 'string' ? req.query.q : '',
      agent: typeof req.query.agent === 'string' ? req.query.agent : 'shared',
      limit: Number.isFinite(limit) ? limit : 8
    });
    res.json({ memories });
  } catch (error) { next(error); }
});
app.post('/api/memories', requireAuth, requireCsrf, async (req, res, next) => {
  const parsed = memoryInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid memory.', details: parsed.error.flatten() }); return; }
  try { res.status(201).json({ memory: await createMemory(parsed.data) }); }
  catch (error) { next(error); }
});
app.patch('/api/memories/:id', requireAuth, requireCsrf, async (req, res, next) => {
  if (!/^\\d+$/.test(req.params.id)) { res.status(400).json({ error: 'Invalid memory ID.' }); return; }
  const parsed = memoryPatch.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid memory update.', details: parsed.error.flatten() }); return; }
  try {
    const memory = await updateMemory(req.params.id, parsed.data);
    if (!memory) { res.status(404).json({ error: 'Memory not found.' }); return; }
    res.json({ memory });
  } catch (error) { next(error); }
});
app.delete('/api/memories/:id', requireAuth, requireCsrf, async (req, res, next) => {
  if (!/^\\d+$/.test(req.params.id)) { res.status(400).json({ error: 'Invalid memory ID.' }); return; }
  try {
    if (!await deleteMemory(req.params.id)) { res.status(404).json({ error: 'Memory not found.' }); return; }
    res.status(204).end();
  } catch (error) { next(error); }
});
app.use(express.static(path.resolve(dirname, '../public'), { index: 'index.html', dotfiles: 'deny' }));
app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Request failed:', error);
  res.status(500).json({ error: 'Internal server error.' });
});

async function start() {
  await checkDatabase();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS memories (
      id BIGSERIAL PRIMARY KEY,
      scope TEXT NOT NULL CHECK (scope IN ('shared','openai','anthropic','gemini','meta')),
      title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
      content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 20000),
      tags TEXT[] NOT NULL DEFAULT '{}',
      search_document TSVECTOR GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(content, '')), 'B')
      ) STORED,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS memories_search_idx ON memories USING GIN (search_document);
    CREATE INDEX IF NOT EXISTS memories_scope_idx ON memories (scope);
    CREATE INDEX IF NOT EXISTS memories_tags_idx ON memories USING GIN (tags);
    CREATE INDEX IF NOT EXISTS memories_updated_idx ON memories (updated_at DESC);
  `);
  app.listen(config.PORT, '0.0.0.0', () => console.log(`SpareMind v0.2.1 listening on ${config.PORT}`));
}
start().catch((error) => { console.error('Startup failed:', error); process.exit(1); });