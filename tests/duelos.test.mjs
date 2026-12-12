import test from 'node:test';
import assert from 'node:assert/strict';
import {bundleV084, legacyBundle} from '../app/js/core/bundles.mjs';
import {resolveCampaignBundle} from '../app/js/core/campaign.mjs';
import {createGame} from '../app/js/core/engine.mjs';
import {allocateDistrict} from '../app/js/core/polls.mjs';
import {exportGame, importGame, loadGame, saveGame} from '../app/js/storage/save.mjs';
import {campaignOpportunities} from '../app/js/ui/preview.mjs';
import {duelPreview, recordVisit, turnDuel, finalDuels} from '../app/js/ui/duelos.mjs';
import {bundle, command, defaultSetup, finishEvent, freePlan, newGame} from './helpers.mjs';

function closeTurn(state, provinceId) {
  const plan = freePlan(state);
  if (provinceId) plan.candidate = {id: 'visit', target: provinceId};
  const after = command(state, 'CONFIRM_PLAN', {plan});
  recordVisit(state, after, bundle);
  return after;
}

test('los dos destinos del mapa anuncian el mismo rival, margen y objetivo que la visita', () => {
  const state = finishEvent(newGame()), before = structuredClone(state);
  const effective = resolveCampaignBundle(bundle, state);
  const suggestions = campaignOpportunities(state.publishedPolls.P1, effective);
  assert.deepEqual(suggestions.map(d => d.kind), ['attack','defense']);
  for (const suggestion of suggestions) {
    const {provinceId, kind, against, votes, seats} = suggestion;
    const preview = duelPreview(state, bundle, provinceId);
    assert.deepEqual(preview, {provinceId, provinceName: suggestion.provinceName, turn: 1,
      kind, against, votes, rivalName: effective.config.parties.find(p => p.id === against).name,
      before: seats, target: kind === 'attack' ? seats + 1 : seats});
    const end = closeTurn(state, provinceId);
    const {seats: after, defense} = end.publishedPolls.P1.districts[provinceId].opportunity;
    const margin = {kind: 'defense', votes: defense.votesMargin, against: defense.against,
      rivalName: effective.config.parties.find(p => p.id === defense.against).name};
    assert.deepEqual(turnDuel(end, bundle), {...preview, after, met: true, delta: after - seats, source: 'poll', margin});
    assert.equal(after, preview.target);
  }
  assert.deepEqual(state, before);
});

test('prevalece el objetivo anunciado aunque el margen contrario sea menor', () => {
  const state = finishEvent(newGame());
  const op = state.publishedPolls.P1.districts['09'].opportunity;
  op.attack.votesNeeded = 2;
  op.defense.votesMargin = 1;
  assert.equal(duelPreview(state, bundle, '09').kind, 'attack');
  state.publishedPolls.P1.districts['09'].campaignReachAtLimit = true;
  assert.equal(duelPreview(state, bundle, '09').kind, 'defense');
});

test('una provincia de un escaño admite ganar o defender según el sondeo y nunca se inventa una visita', () => {
  const state = finishEvent(newGame());
  assert.equal(duelPreview(state, bundle, '51').kind, 'attack');
  assert.equal(duelPreview(state, bundle, '52').kind, 'defense');
  const missed = turnDuel(closeTurn(state, '51'), bundle);
  assert.equal(missed.before, 0);
  assert.equal(missed.after, 0);
  assert.equal(missed.met, false);
  assert.equal(missed.margin.kind, 'attack');
  assert.equal(turnDuel(closeTurn(state), bundle), null);
  assert.equal(duelPreview(state, bundle, '99'), null);
  const local = finishEvent(newGame('regional', {campaignScenario: 'bisagra', province: '15'}));
  assert.equal(duelPreview(local, bundle, '09'), null);
  assert.equal(duelPreview(local, bundle, '15').provinceId, '15');
});

test('solo sondeos públicos consecutivos y márgenes correspondientes al escaño objetivo', () => {
  const state = finishEvent(newGame());
  const hidden = () => { throw new Error('Dato oculto'); };
  const published = Object.create(state, {parties: {get: hidden}, electionResult: {get: hidden}});
  const preview = duelPreview(published, bundle, '09');
  assert.equal(preview.target, 2);
  const end = closeTurn(state, '09');
  assert.equal(turnDuel(Object.create(end, {parties: {get: hidden}}), bundle).margin.kind, 'attack');
  const op = end.publishedPolls.P1.districts['09'].opportunity;
  for (const seats of [0, 3]) {
    op.seats = seats;
    const duel = turnDuel(end, bundle);
    assert.equal(duel.met, seats >= preview.target);
    assert.equal(duel.margin, null);
  }
  end.publishedPolls.P1.turn--;
  state.publishedPolls.P1.turn++;
  assert.equal(duelPreview(state, bundle, '09'), null);
  assert.equal(turnDuel(end, bundle), null);
});

test('dos rutas con la misma semilla y los mismos identificadores conservan sondeos distintos', async () => {
  const start = finishEvent(newGame());
  const routes = ['09','13'].map(id => {
    const next = finishEvent(command(closeTurn(start, id), 'CONTINUE'));
    return {preview: duelPreview(next, bundle, '09'), end: closeTurn(next, '09')};
  });
  assert.notEqual(routes[0].preview.votes, routes[1].preview.votes);
  const cold = await import('../app/js/ui/duelos.mjs?restored');
  for (const {preview, end} of routes) {
    const duel = turnDuel(end, bundle);
    assert.equal(duel.votes, preview.votes);
    const saved = exportGame(end, bundle);
    const restored = importGame(saved, bundle);
    assert.equal(restored.ok, true);
    assert.deepEqual(cold.turnDuel(restored.state, bundle), duel);
    assert.equal(exportGame(restored.state, bundle), saved);
  }
});

test('carga e importación recuperan la visita durante la validación del guardado histórico', async () => {
  const restored = await import('../app/js/ui/duelos.mjs?legacy');
  for (const version of [legacyBundle, bundleV084]) {
    const state = finishEvent(createGame(version, 'visita-guardada', defaultSetup));
    const preview = duelPreview(state, bundle, '09');
    const end = command(state, 'CONFIRM_PLAN', {plan: {...freePlan(state), candidate: {id:'visit', target:'09'}}});
    const map = new Map(), storage = {getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v)};
    assert.ok(saveGame(end, bundle, storage).ok);
    let plans = 0;
    function onPlan(before, after, source) {
      plans++;
      assert.equal(source.config.rulesVersion, version.config.rulesVersion);
      restored.recordVisit(before, after, source);
    }
    const loaded = loadGame(bundle, storage, onPlan);
    assert.deepEqual(loaded.state, end);
    assert.equal(plans, 1);
    const duel = restored.turnDuel(loaded.state, bundle);
    assert.equal(duel.before, preview.before);
    assert.equal(duel.votes, preview.votes);
    const imported = importGame(exportGame(end, bundle), bundle, onPlan);
    assert.deepEqual(imported.state, end);
    assert.equal(plans, 2);
    assert.deepEqual(restored.turnDuel(imported.state, bundle), duel);
  }
});

test('el último cierre oculta el recuento y al revelarlo se compara una sola vez cada último reto', () => {
  let state = newGame();
  const visits = {1:'09', 3:'09', 5:'08', 10:'09'};
  const expected = new Map();
  for (let turn = 1; turn <= 10; turn++) {
    state = finishEvent(state);
    const id = visits[turn];
    if (id) expected.set(id, duelPreview(state, bundle, id));
    state = closeTurn(state, id);
    if (turn < 10) state = command(state, 'CONTINUE');
  }
  const hidden = Object.create(state, {electionResult: {get() { throw new Error('Recuento oculto'); }}});
  assert.equal(turnDuel(hidden, bundle).source, 'poll');
  assert.deepEqual(finalDuels(hidden, bundle, {revealed: true}), []);
  const election = command(state, 'CONTINUE');
  assert.deepEqual(finalDuels(Object.create(hidden, {phase: {value:'election'}}), bundle), []);
  assert.deepEqual(finalDuels(election, bundle, {revealed: 1}), []);
  const before = structuredClone(election);
  const results = finalDuels(election, bundle, {revealed: true});
  assert.deepEqual(results.map(d => [d.provinceId, d.turn, d.visits]), [['09',10,3],['08',5,1]]);
  for (const duel of results) {
    const preview = expected.get(duel.provinceId);
    const district = bundle.provinces.districts.find(d => d.id === duel.provinceId);
    const count = election.electionResult.districts[duel.provinceId], after = count.seatsByParty.P1;
    const {margin, ...summary} = duel;
    assert.deepEqual(summary, {...preview, visits: duel.visits, source:'count', after,
      met: after >= preview.target, delta: after - preview.before});
    assert.equal(margin.kind, duel.met ? 'defense' : 'attack');
    const sign = duel.met ? -1 : 1;
    const withVotes = n => allocateDistrict(bundle, district,
      {...count.partyVotes, P1: count.partyVotes.P1 + sign * n}, election.seed).seatsByParty;
    const changed = withVotes(margin.votes);
    assert.equal(withVotes(margin.votes - 1).P1, after);
    assert.equal(changed.P1, after + sign);
    assert.equal(changed[margin.against], count.seatsByParty[margin.against] - sign);
  }
  assert.deepEqual(results.map(d => d.met), [true, false]);
  assert.deepEqual(election, before);
  state = command(election, 'BEGIN_NEGOTIATION');
  while (state.phase === 'negotiation') {
    if (state.negotiation.stage === 'offer') state = command(state, 'PROPOSE', {offer:[2,2,1,1]});
    state = command(state, 'VOTE', {vote:'no'});
  }
  assert.equal(state.phase, 'ending');
  assert.deepEqual(finalDuels(state, bundle), results);
});
