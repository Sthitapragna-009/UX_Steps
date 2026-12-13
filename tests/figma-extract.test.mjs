// Runs references/figma-extract.js against a mock of the Figma Plugin API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze } from '../skills/ux-steps/scripts/engine.mjs';

const src = readFileSync(new URL('../skills/ux-steps/references/figma-extract.js', import.meta.url), 'utf8');
const T = (id, characters) => ({ id, type: 'TEXT', name: characters, characters, visible: true });
const node = (id, type, name, children = [], extra = {}) => ({ id, type, name, children, visible: true, ...extra });

function mockFigma() {
  const signup = node('1:1', 'FRAME', 'Sign up', [
    T('1:2', 'Create account'),
    node('1:3', 'INSTANCE', 'Input/Email', [T('1:4', 'Email')]),
    node('1:5', 'INSTANCE', 'Input/Password', [T('1:6', 'Password')]),
    node('1:7', 'INSTANCE', 'Button/Primary', [T('1:8', 'Create account')], { reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: '2:1', navigation: 'NAVIGATE' }] }] }),
    node('1:9', 'INSTANCE', 'Link', [T('1:10', 'Help')], { reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: null, navigation: 'NAVIGATE' }] }] }),
  ]);
  const home = node('2:1', 'FRAME', 'Home', [
    node('2:2', 'INSTANCE', 'Button/Secondary', [T('2:3', 'Delete account')], { reactions: [{ trigger: { type: 'ON_CLICK' }, action: { type: 'NODE', destinationId: '3:2', navigation: 'OVERLAY' } }] }),
  ]);
  const section = node('3:1', 'SECTION', 'Modals', [node('3:2', 'FRAME', 'Confirm dialog', [T('3:3', 'Delete permanently? This cannot be undone.'), node('3:4', 'INSTANCE', 'Button/Primary', [T('3:5', 'Delete')], { reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'BACK' }] }] })])]);
  const page = { id: '0:1', name: 'Flow', children: [signup, home, section], flowStartingPoints: [{ nodeId: '1:1', name: 'Onboarding' }], loadAsync: async () => {} };
  return { currentPage: page, root: { children: [page] }, setCurrentPageAsync: async () => {} };
}

async function run(figma) {
  const fn = new Function('figma', `return (async () => { ${src} })();`);
  return fn(figma);
}

test('figma-extract builds a valid flow from reactions, sections, overlays and null destinations', async () => {
  const flow = await run(mockFigma());
  assert.equal(flow.source, 'figma_reactions');
  assert.deepEqual(flow.frames.map((f) => f.id), ['1:1', '2:1', '3:2']);
  assert.deepEqual(flow.starts, ['1:1']);
  const signup = flow.frames[0];
  assert.deepEqual(signup.inputs.map((i) => i.kind), ['email', 'free_text_short']);
  assert.ok(signup.actions.some((a) => a.label === 'Create account' && a.emphasis === 'primary'));
  assert.ok(flow.edges.some((e) => e.from === '1:1' && e.to === '2:1'));
  assert.ok(flow.edges.some((e) => e.from === '1:1' && e.to === null));
  assert.ok(flow.edges.some((e) => e.from === '2:1' && e.to === '3:2' && e.navigation === 'OVERLAY'), 'legacy single `action` supported');
  assert.equal(flow.frames[2].is_overlay, true);
  flow.goals = ['2:1'];
  flow.profile = { preset: 'saas_plg_onboarding' };
  const r = analyze(flow);
  assert.equal(r.ok, true);
  assert.ok(r.defects.some((d) => d.type === 'null_destination'));
  assert.ok(r.findings.some((f) => f.rule === 'typed_confirm_top_tier' && f.frame === '3:2'));
});

test('figma-extract reports a missing page instead of throwing', async () => {
  const s = src.replace('const PAGE_NAME = null;', "const PAGE_NAME = 'Nope';");
  const fn = new Function('figma', `return (async () => { ${s} })();`);
  const out = await fn(mockFigma());
  assert.match(out.error, /No page named/);
});
