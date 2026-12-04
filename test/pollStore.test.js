// Run with: npm test
// These lock in the core behaviour so new features can't quietly break it.
const test = require('node:test');
const assert = require('node:assert');
const { createStore } = require('../src/pollStore');

const sample = { question: 'Enter the Indian market?', options: ['Yes', 'No', 'Partner first'] };

test('starts with no poll', () => {
  assert.deepStrictEqual(createStore().snapshot(), { poll: null });
});

test('creates a poll with zero votes', () => {
  const { poll } = createStore().createPoll(sample);
  assert.strictEqual(poll.status, 'open');
  assert.strictEqual(poll.totalVotes, 0);
  assert.deepStrictEqual(poll.options.map((o) => o.text), ['Yes', 'No', 'Partner first']);
});

test('rejects bad polls', () => {
  const s = createStore();
  assert.throws(() => s.createPoll({ question: '', options: ['a', 'b'] }), /Question/);
  assert.throws(() => s.createPoll({ question: 'Q', options: ['only one'] }), /at least/);
  assert.throws(() => s.createPoll({ question: 'Q', options: ['a', 'A'] }), /different/);
  assert.throws(() => s.createPoll({ question: 'Q', options: ['1', '2', '3', '4', '5', '6', '7'] }), /At most/);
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
  const { poll } = s.snapshot();
  assert.strictEqual(poll.totalVotes, 2);
  assert.deepStrictEqual(poll.options.map((o) => o.votes), [1, 1, 0]);
});

test('closed poll rejects votes, reopened poll accepts them', () => {
  const s = createStore();
  const id = s.createPoll(sample).poll.id;
  s.setStatus('closed');
  assert.throws(() => s.vote({ pollId: id, optionId: 'o1', voterId: 'x' }), /closed/);
  s.setStatus('open');
  s.vote({ pollId: id, optionId: 'o1', voterId: 'x' });
  assert.strictEqual(s.snapshot().poll.totalVotes, 1);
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

test('reset clears votes but keeps the question', () => {
  const s = createStore();
  const id = s.createPoll(sample).poll.id;
  s.vote({ pollId: id, optionId: 'o1', voterId: 'x' });
  s.resetVotes();
  const { poll } = s.snapshot();
  assert.strictEqual(poll.totalVotes, 0);
  assert.strictEqual(poll.question, sample.question);
});

test('subscribers get every change', () => {
  const s = createStore();
  const seen = [];
  s.subscribe((state) => seen.push(state.poll.totalVotes));
  const id = s.createPoll(sample).poll.id;
  s.vote({ pollId: id, optionId: 'o1', voterId: 'x' });
  assert.deepStrictEqual(seen, [0, 1]);
});
