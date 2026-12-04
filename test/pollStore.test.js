// Run with: npm test
// These lock in the core behaviour so new features can't quietly break it.
const test = require('node:test');
const assert = require('node:assert');
const { createStore } = require('../src/pollStore');

const sample = { question: 'Enter the Indian market?', options: ['Yes', 'No', 'Partner first'] };
const counts = (s) => s.adminState().poll.options.map((o) => o.votes);

test('starts with no poll and an empty list', () => {
  const s = createStore();
  assert.deepStrictEqual(s.publicState(), { poll: null });
  assert.deepStrictEqual(s.adminState(), { poll: null, bank: [] });
});

test('creates a poll with zero votes, hidden results by default', () => {
  const { poll } = createStore().createPoll(sample);
  assert.strictEqual(poll.status, 'open');
  assert.strictEqual(poll.resultsMode, 'hidden');
  assert.strictEqual(poll.totalVotes, 0);
  assert.deepStrictEqual(poll.options.map((o) => o.text), ['Yes', 'No', 'Partner first']);
});

test('rejects bad polls', () => {
  const s = createStore();
  assert.throws(() => s.createPoll({ question: '', options: ['a', 'b'] }), /Question/);
  assert.throws(() => s.createPoll({ question: 'Q', options: ['only one'] }), /at least/);
  assert.throws(() => s.createPoll({ question: 'Q', options: ['a', 'A'] }), /different/);
  assert.throws(() => s.createPoll({ question: 'Q', options: ['1', '2', '3', '4', '5', '6', '7'] }), /At most/);
  assert.throws(() => s.createPoll({ ...sample, resultsMode: 'weird' }), /Results mode/);
});

test('blank option lines are ignored', () => {
  const { poll } = createStore().createPoll({ question: 'Q', options: ['a', '  ', 'b', ''] });
  assert.strictEqual(poll.options.length, 2);
});

test('counts votes, one per voter, and lets a voter change their vote', () => {
  const s = createStore();
  const id = s.createPoll(sample).poll.id;
  s.vote({ pollId: id, optionId: 'o1', voterId: 'alice' });
  s.vote({ pollId: id, optionId: 'o1', voterId: 'bob' });
  s.vote({ pollId: id, optionId: 'o2', voterId: 'alice' }); // alice changes
  assert.strictEqual(s.adminState().poll.totalVotes, 2);
  assert.deepStrictEqual(counts(s), [1, 1, 0]);
});

test('closed poll rejects votes, reopened poll accepts them', () => {
  const s = createStore();
  const id = s.createPoll(sample).poll.id;
  s.setStatus('closed');
  assert.throws(() => s.vote({ pollId: id, optionId: 'o1', voterId: 'x' }), /closed/);
  s.setStatus('open');
  s.vote({ pollId: id, optionId: 'o1', voterId: 'x' });
  assert.strictEqual(s.adminState().poll.totalVotes, 1);
});

test('votes for an old poll are rejected after a new one starts', () => {
  const s = createStore();
  const oldId = s.createPoll(sample).poll.id;
  s.createPoll({ question: 'New?', options: ['a', 'b'] });
  assert.throws(() => s.vote({ pollId: oldId, optionId: 'o1', voterId: 'x' }), /ended/);
});

test('unknown option is rejected', () => {
  const s = createStore();
  const id = s.createPoll(sample).poll.id;
  assert.throws(() => s.vote({ pollId: id, optionId: 'o9', voterId: 'x' }), /Unknown option/);
});

test('reset clears votes and hides results again, keeps the question', () => {
  const s = createStore();
  const id = s.createPoll(sample).poll.id;
  s.vote({ pollId: id, optionId: 'o1', voterId: 'x' });
  s.setRevealed(true);
  s.resetVotes();
  const { poll } = s.adminState();
  assert.strictEqual(poll.totalVotes, 0);
  assert.strictEqual(poll.revealed, false);
  assert.strictEqual(poll.question, sample.question);
});

test('subscribers are told about every change', () => {
  const s = createStore();
  let calls = 0;
  s.subscribe(() => calls++);
  const id = s.createPoll(sample).poll.id;
  s.vote({ pollId: id, optionId: 'o1', voterId: 'x' });
  assert.strictEqual(calls, 2);
});

// ---- Hidden vs live results ----

test('hidden poll: public view has no counts until revealed, but shows total', () => {
  const s = createStore();
  const id = s.createPoll(sample).poll.id;
  s.vote({ pollId: id, optionId: 'o1', voterId: 'x' });
  let pub = s.publicState().poll;
  assert.strictEqual(pub.resultsVisible, false);
  assert.ok(pub.options.every((o) => o.votes === null));
  assert.strictEqual(pub.totalVotes, 1);
  assert.deepStrictEqual(counts(s), [1, 0, 0]); // professor still sees counts

  s.setRevealed(true);
  pub = s.publicState().poll;
  assert.strictEqual(pub.resultsVisible, true);
  assert.deepStrictEqual(pub.options.map((o) => o.votes), [1, 0, 0]);

  s.setRevealed(false);
  assert.ok(s.publicState().poll.options.every((o) => o.votes === null));
});

test('live poll: public view always has counts', () => {
  const s = createStore();
  const id = s.createPoll({ ...sample, resultsMode: 'live' }).poll.id;
  s.vote({ pollId: id, optionId: 'o2', voterId: 'x' });
  assert.deepStrictEqual(s.publicState().poll.options.map((o) => o.votes), [0, 1, 0]);
});

test('vote response never leaks counts', () => {
  const s = createStore();
  const id = s.createPoll(sample).poll.id;
  assert.deepStrictEqual(s.vote({ pollId: id, optionId: 'o1', voterId: 'x' }), { ok: true });
});

// ---- Question list ----

test('question list: add, launch, relaunch fresh, delete', () => {
  const s = createStore();
  s.addQuestion(sample);
  s.addQuestion({ question: 'Price high or low?', options: ['High', 'Low'], resultsMode: 'live' });
  const [q1, q2] = s.adminState().bank;
  assert.strictEqual(s.adminState().poll, null); // saving does not launch

  const first = s.launchQuestion(q1.id).poll;
  assert.strictEqual(first.sourceId, q1.id);
  s.vote({ pollId: first.id, optionId: 'o1', voterId: 'x' });

  const again = s.launchQuestion(q1.id).poll; // relaunch = new poll, zero votes
  assert.notStrictEqual(again.id, first.id);
  assert.strictEqual(again.totalVotes, 0);

  assert.strictEqual(s.launchQuestion(q2.id).poll.resultsMode, 'live');

  s.removeQuestion(q1.id);
  assert.deepStrictEqual(s.adminState().bank.map((b) => b.id), [q2.id]);
  assert.throws(() => s.launchQuestion(q1.id), /not found/);
});

test('question list validates like a poll', () => {
  assert.throws(() => createStore().addQuestion({ question: 'Q', options: ['one'] }), /at least/);
});

test('public view does not expose the question list', () => {
  const s = createStore();
  s.addQuestion(sample);
  assert.deepStrictEqual(Object.keys(s.publicState()), ['poll']);
});
