import test from 'node:test';
import assert from 'node:assert/strict';
import { agentScopes, normalizeTags } from './memory-utils.js';

test('agent scope includes shared memory and its own scope', () => {
  assert.deepEqual(agentScopes('openai'), ['shared', 'openai']);
  assert.deepEqual(agentScopes('anthropic'), ['shared', 'anthropic']);
  assert.deepEqual(agentScopes('gemini'), ['shared', 'gemini']);
});
test('meta is a reserved future scope', () => {
  assert.deepEqual(agentScopes('meta'), ['shared', 'meta']);
});
test('unknown agents only receive shared scope', () => {
  assert.deepEqual(agentScopes('unknown'), ['shared']);
});
test('tags are normalized and deduplicated', () => {
  assert.deepEqual(normalizeTags([' Project ', 'project', 'AI/Tools', '!!!']), ['project', 'aitools']);
});