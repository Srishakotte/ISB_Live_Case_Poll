// All poll logic lives here. The server and pages only call these functions,
// so new features (timers, multiple polls, history...) get added in one place.
const crypto = require('crypto');

class PollError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const LIMITS = { questionMax: 200, optionMax: 80, minOptions: 2, maxOptions: 6 };

function clean(text) {
  return typeof text === 'string' ? text.trim() : '';
}

function createStore() {
  let poll = null; // { id, question, options: [{id, text}], status, votes: Map<voterId, optionId>, createdAt }
  const listeners = new Set();

  function snapshot() {
    if (!poll) return { poll: null };
    const options = poll.options.map((o) => ({ id: o.id, text: o.text, votes: 0 }));
    for (const optionId of poll.votes.values()) {
      const opt = options.find((o) => o.id === optionId);
      if (opt) opt.votes++;
    }
    return {
      poll: {
        id: poll.id,
        question: poll.question,
        status: poll.status,
        options,
        totalVotes: poll.votes.size,
        createdAt: poll.createdAt,
      },
    };
  }

  function emit() {
    const state = snapshot();
    for (const fn of listeners) fn(state);
  }

  function requirePoll() {
    if (!poll) throw new PollError('No active poll', 404);
  }

  function createPoll({ question, options } = {}) {
    const q = clean(question);
    if (!q) throw new PollError('Question is required');
    if (q.length > LIMITS.questionMax) throw new PollError(`Question must be under ${LIMITS.questionMax} characters`);

    const opts = (Array.isArray(options) ? options : []).map(clean).filter(Boolean);
    if (opts.length < LIMITS.minOptions) throw new PollError(`Add at least ${LIMITS.minOptions} options`);
    if (opts.length > LIMITS.maxOptions) throw new PollError(`At most ${LIMITS.maxOptions} options`);
    if (opts.some((o) => o.length > LIMITS.optionMax)) throw new PollError(`Each option must be under ${LIMITS.optionMax} characters`);
    if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) throw new PollError('Options must be different');

    poll = {
      id: crypto.randomUUID(),
      question: q,
      options: opts.map((text, i) => ({ id: `o${i + 1}`, text })),
      status: 'open',
      votes: new Map(),
      createdAt: Date.now(),
    };
    emit();
    return snapshot();
  }

  // One vote per voter per poll. Voting again changes the vote.
  function vote({ pollId, optionId, voterId } = {}) {
    requirePoll();
    if (pollId !== poll.id) throw new PollError('This poll has ended. Refresh to see the new one.', 409);
    if (poll.status !== 'open') throw new PollError('Voting is closed', 409);
    if (!clean(voterId) || voterId.length > 100) throw new PollError('Missing voter id');
    if (!poll.options.some((o) => o.id === optionId)) throw new PollError('Unknown option');
    poll.votes.set(voterId, optionId);
    emit();
    return snapshot();
  }

  function setStatus(status) {
    requirePoll();
    if (!['open', 'closed'].includes(status)) throw new PollError('Status must be open or closed');
    poll.status = status;
    emit();
    return snapshot();
  }

  function resetVotes() {
    requirePoll();
    poll.votes.clear();
    emit();
    return snapshot();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return { snapshot, createPoll, vote, setStatus, resetVotes, subscribe };
}

module.exports = { createStore, PollError, LIMITS };
