import { test } from 'node:test'; import assert from 'node:assert/strict';
import { parseLook, agentPlan, costOf, iou, toN, fromN } from '../js/agent.js';
// Agent mode: the vision model's answer is only a hint; these pin down what our code does with it.
const W = 1500, H = 2000, look = (o) => parseLook(JSON.stringify({ coin_box_2d: [499, 317, 569, 410], item_box_2d: [437, 433, 722, 697], item_point: [650, 567], item_type: 'rect', coin_ok: false, outline_ok: false, laid_ok: true, retake: null, ...o }));
test('malformed answers are dropped, not trusted', () => {
  assert.equal(parseLook('not json'), null);
  const l = parseLook('```json\n{"coin_box_2d":[5,5,1,1],"item_box_2d":"x","item_type":"dragon","item_point":[2000,1]}\n```');
  assert.equal(l.coin, null); assert.equal(l.item, null); assert.equal(l.type, null); assert.equal(l.point, null);
});
test('hearts photo: our coin on a heart, agent coin elsewhere -> remeasure from the agent box, coin and tap', () => {
  const ours = { box: { x0: 300, y0: 600, x1: 1200, y1: 1700 }, coin: { cx: 1000, cy: 400, r: 60 } };
  const p = agentPlan(look(), ours, { ok: true, kind: 'flat' }, W, H);
  assert.equal(p.action, 'remeasure'); assert.match(p.why, /coin/); assert.match(p.why, /outline/); assert.equal(p.kind, null, 'rect on a flat read is not a change');
  assert.ok(Math.abs(p.coin.cx - 545) < 2 && Math.abs(p.coin.cy - 1068) < 2 && Math.abs(p.coin.r - 70) < 3);
  assert.ok(p.box.x0 < 650 && p.box.x1 > 1045 && p.tap.x > 840 && p.tap.x < 860);
});
test('agreement keeps our reading; our failure always remeasures; a retake is passed on', () => {
  const p0 = agentPlan(look(), null, { ok: false }, W, H), b = p0.box;
  const ours = { box: b, coin: p0.coin };
  assert.equal(agentPlan(look(), ours, { ok: true, kind: 'flat' }, W, H).action, 'keep');
  assert.equal(p0.action, 'remeasure'); assert.match(p0.why, /our_fail/);
  assert.equal(agentPlan(look({ item_box_2d: null, retake: 'The coin is cut off.' }), null, { ok: false }, W, H).action, 'retake');
  assert.equal(agentPlan(look({ item_type: 'top' }), ours, { ok: true, kind: 'flat' }, W, H).kind, 'top');
});
test('box maths and cost per call', () => {
  assert.equal(iou([0, 0, 10, 10], [0, 0, 10, 10]), 1); assert.equal(iou([0, 0, 10, 10], [20, 20, 30, 30]), 0);
  assert.deepEqual(toN(fromN([100, 200, 300, 400], W, H), W, H), [100, 200, 300, 400]);
  const c = costOf({ promptTokenCount: 700, candidatesTokenCount: 150 }); assert.ok(c.inr > 0 && c.inr < 0.2, `₹${c.inr} per photo`);
});
test('real Flash-Lite answer (29 Nov) gave item_point as a 4-value box: its centre is used', () => {
  const l = parseLook(JSON.stringify({ coin_box_2d: [394, 423, 461, 513], item_box_2d: [493, 365, 758, 616], item_point: [616, 426, 687, 458], item_type: 'rect' }));
  assert.deepEqual(l.point, [651.5, 442]);
});
test('a 503 gets one retry; a second failure falls back cleanly', async () => {
  const { agentLook } = await import('../js/agent.js'); let n = 0;
  const ok = { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"coin_box_2d":[1,1,5,5],"item_box_2d":[10,10,50,50],"item_type":"rect"}' }] } }], usageMetadata: { promptTokenCount: 1417, candidatesTokenCount: 140 } }) };
  const r = await agentLook('x', null, { model: 'gemini-3.1-flash-lite', key: 'k' }, async () => (++n === 1 ? { ok: false, status: 503 } : ok));
  assert.equal(n, 2); assert.ok(r.look?.item); assert.ok(r.cost.inr > 0.03 && r.cost.inr < 0.06, `₹${r.cost.inr}`);
  n = 0; const f = await agentLook('x', null, { model: 'gemini-3.1-flash-lite', key: 'k' }, async () => { n++; return { ok: false, status: 503 }; });
  assert.equal(n, 2); assert.equal(f.error, 'HTTP 503');
});
test('agent loop: a check answer wrapped in an array is read; ok means done, a problem means fix', async () => {
  const { checkPlan, addCost } = await import('../js/agent.js');
  const l = parseLook('[{"outline_ok":true,"coin_ok":true,"problem":null,"coin_box_2d":[494,311,574,413],"item_box_2d":[441,437,722,706]}]');
  assert.equal(l.outline_ok, true); assert.equal(checkPlan(l, null, { ok: true }, W, H).action, 'done');
  const ours = { box: { x0: 300, y0: 600, x1: 1200, y1: 1700 }, coin: { cx: 545, cy: 1068, r: 70 } };
  const bad = parseLook(JSON.stringify({ outline_ok: false, coin_ok: true, problem: 'heart print included', coin_box_2d: [499, 317, 569, 410], item_box_2d: [437, 433, 722, 697], item_point: [650, 567] }));
  const p = checkPlan(bad, ours, { ok: true, kind: 'flat' }, W, H); assert.equal(p.action, 'remeasure'); assert.equal(p.problem, 'heart print included'); assert.match(p.why, /outline/);
  assert.deepEqual(addCost({ tokens_in: 1, tokens_out: 2, usd: 0.001, inr: 0.09 }, { tokens_in: 3, tokens_out: 4, usd: null, inr: null }), { tokens_in: 4, tokens_out: 6, usd: null, inr: null });
});
test('keyless: recorded answers replay in order, and Google is never called', async () => {
  const { agentLook, agentCheck } = await import('../js/agent.js'); globalThis.performance ??= { now: Date.now };
  const body = (o) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }], usageMetadata: { promptTokenCount: 1417, candidatesTokenCount: 100 } });
  const conf = { key: '', proxy: '', model: 'gemini-3.1-flash-lite', replay: [{ ms: 1, body: body({ coin_box_2d: [1, 1, 5, 5], item_box_2d: [10, 10, 50, 50] }) }, { ms: 1, body: body({ outline_ok: true, coin_ok: true }) }] };
  const never = async () => { throw new Error('network used'); };
  const a = await agentLook('x', null, conf, never), b = await agentCheck('x', conf, never);
  assert.ok(a.replay && a.look.item); assert.ok(b.replay && b.look.outline_ok);
  assert.equal((await agentCheck('x', conf, never)).error, 'no key');
});
