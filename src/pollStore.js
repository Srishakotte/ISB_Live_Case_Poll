// All poll logic lives here. The server and pages only call these functions,
// so new features get added in one place and covered by tests.
const crypto = require('crypto');

class PollError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const LIMITS = { questionMax: 200, optionMax: 80, minOptions: 2, maxOptions: 6, bankMax: 50 };
const RESULTS_MODES = ['hidden', 'live']; // hidden = projector shows bars only after the professor reveals

function clean(text) {
  return typeof text === 'string' ? text.trim() : '';
}

// Checks a question + options and returns a clean copy. Used for both the question list and "launch now".
function validateQuestion({ question, options, resultsMode } = {}) {
  const q = clean(question);
  if (!q) throw new PollError('Question is required');
  if (q.length > LIMITS.questionMax) throw new PollError(`Question must be under ${LIMITS.questionMax} characters`);

  const opts = (Array.isArray(options) ? options : []).map(clean).filter(Boolean);
  if (opts.length < LIMITS.minOptions) throw new PollError(`Add at least ${LIMITS.minOptions} options`);
  if (opts.length > LIMITS.maxOptions) throw new PollError(`At most ${LIMITS.maxOptions} options`);
  if (opts.some((o) => o.length > LIMITS.optionMax)) throw new PollError(`Each option must be under ${LIMITS.optionMax} characters`);
  if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) throw new PollError('Options must be different');

  const mode = resultsMode === undefined ? 'hidden' : resultsMode;
  if (!RESULTS_MODES.includes(mode)) throw new PollError('Results mode must be hidden or live');

  return { question: q, options: opts, resultsMode: mode };
}

function createStore() {
  let poll = null; // the poll currently on screen
  const bank = []; // questions prepared before class: { id, question, options: [text], resultsMode }
  const listeners = new Set();

  // ---- Views ----
  function fullPoll() {
    if (!poll) return null;
    const options = poll.options.map((o) => ({ id: o.id, text: o.text, votes: 0 }));
    for (const optionId of poll.votes.values()) {
      const opt = options.find((o) => o.id === optionId);
      if (opt) opt.votes++;
    }
    return {
      id: poll.id,
      question: poll.question,
      status: poll.status,
      resultsMode: poll.resultsMode,
      revealed: poll.revealed,
      resultsVisible: poll.resultsMode === 'live' || poll.revealed,
      options,
      totalVotes: poll.votes.size,
      sourceId: poll.sourceId,
      createdAt: poll.createdAt,
    };
  }

  // What students and the projector see. Counts are removed until results are visible.
  function publicState() {
    const p = fullPoll();
    if (!p) return { poll: null };
    const { sourceId, ...rest } = p;
    if (!p.resultsVisible) rest.options = p.options.map((o) => ({ id: o.id, text: o.text, votes: null }));
    return { poll: rest };
  }

  // What the professor sees: everything, plus the prepared question list.
  function adminState() {
    return { poll: fullPoll(), bank: bank.map((b) => ({ ...b, options: [...b.options] })) };
  }

  function emit() {
    for (const fn of listeners) fn();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function requirePoll() {
    if (!poll) throw new PollError('No active poll', 404);
  }

  function findQuestion(id) {
    const item = bank.find((b) => b.id === id);
    if (!item) throw new PollError('Question not found', 404);
    return item;
  }

  // ---- Question list (prepared before class) ----
  function addQuestion(input) {
    if (bank.length >= LIMITS.bankMax) throw new PollError(`At most ${LIMITS.bankMax} saved questions`);
    const item = { id: crypto.randomUUID(), ...validateQuestion(input) };
    bank.push(item);
    emit();
    return adminState();
  }

  function removeQuestion(id) {
    const item = findQuestion(id);
    bank.splice(bank.indexOf(item), 1);
    emit();
    return adminState();
  }

  function launchQuestion(id) {
    const item = findQuestion(id);
    return createPoll({ ...item, sourceId: item.id });
  }

  // ---- Running a poll ----
  // Starts a poll right away (on the fly). Replaces whatever was on screen.
  function createPoll(input = {}) {
    const q = validateQuestion(input);
    poll = {
      id: crypto.randomUUID(),
      question: q.question,
      options: q.options.map((text, i) => ({ id: `o${i + 1}`, text })),
      resultsMode: q.resultsMode,
      revealed: false,
      status: 'open',
      votes: new Map(), // voterId -> optionId
      sourceId: input.sourceId || null,
      createdAt: Date.now(),
    };
    emit();
    return adminState();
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
    return { ok: true }; // never return counts here, they may be hidden
  }

  function setStatus(status) {
    requirePoll();
    if (!['open', 'closed'].includes(status)) throw new PollError('Status must be open or closed');
    poll.status = status;
    emit();
    return adminState();
  }

  function setRevealed(revealed) {
    requirePoll();
    poll.revealed = Boolean(revealed);
    emit();
    return adminState();
  }

  function resetVotes() {
    requirePoll();
    poll.votes.clear();
    poll.revealed = false;
    emit();
    return adminState();
  }

  return {
    publicState,
    adminState,
    subscribe,
    addQuestion,
    removeQuestion,
    launchQuestion,
    createPoll,
    vote,
    setStatus,
    setRevealed,
    resetVotes,
  };
}

module.exports = { createStore, validateQuestion, PollError, LIMITS };
