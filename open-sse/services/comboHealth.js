// Per-member health inside a combo, kept in memory on purpose.
//
// Account health (open-sse/services/auth.js) answers "is this credential good?". This
// answers a different question: "does this model still serve requests for THIS combo?".
// A member can be durably broken while its accounts are fine — model retired by the
// provider, per-model quota, a 403 that only applies to that model.
//
// Without this, the only lever is the declaration order in the combo: a broken member
// is tried first on every new request (the account lock that follows expires after two
// minutes), so every request pays one failed call — up to COMBO_FIRST_BYTE_MS (30s)
// when the member accepts the connection and says nothing.
//
// Demote, never disable: the member moves to the back and is still tried when every
// healthy member fails. One success puts it back.
//
// The map dies with the process, like comboRotationState. Cost of that: after a restart
// each demoted member is tried once more. Not worth a DB write on the request path.

const MAX_COMBOS = 200;
const MAX_MEMBERS = 50;

// comboName -> Map(member -> { demotedAt, hits })
const health = new Map();

function membersFor(comboName) {
  let members = health.get(comboName);
  if (!members) {
    members = new Map();
    health.set(comboName, members);
    // A deleted combo must not keep its history forever.
    if (health.size > MAX_COMBOS) {
      const oldest = health.keys().next().value;
      if (oldest !== comboName) health.delete(oldest);
    }
  }
  return members;
}

/** Move a member to the back of this combo's order. Returns the stored entry. */
export function demoteMember(comboName, member, now = Date.now()) {
  if (!comboName || !member) return null;
  const members = membersFor(comboName);
  const previous = members.get(member);
  const entry = { demotedAt: new Date(now).toISOString(), hits: (previous?.hits || 0) + 1 };
  members.set(member, entry);
  if (members.size > MAX_MEMBERS) {
    const oldest = members.keys().next().value;
    if (oldest !== member) members.delete(oldest);
  }
  return entry;
}

/** A success earns the position back. */
export function clearMember(comboName, member) {
  if (!comboName || !member) return false;
  const members = health.get(comboName);
  if (!members) return false;
  return members.delete(member);
}

export function isMemberDemoted(comboName, member) {
  const members = comboName ? health.get(comboName) : null;
  return Boolean(members?.get(member)?.demotedAt);
}

export function getMemberHealth(comboName) {
  const members = health.get(comboName);
  return members ? Object.fromEntries(members) : {};
}

export function getAllMemberHealth() {
  return Object.fromEntries([...health].map(([comboName, members]) => [comboName, Object.fromEntries(members)]));
}

/**
 * Stable sort: demoted members sink below every member that was not demoted, and keep
 * their relative order among themselves (oldest demotion first). Everything else keeps
 * whatever order the strategy produced.
 */
export function orderMembersByHealth(models, members = {}) {
  if (!Array.isArray(models) || models.length < 2) return models;
  const demotedAt = (member) => {
    const at = members?.[member]?.demotedAt;
    return at ? new Date(at).getTime() : null;
  };
  return [...models].sort((a, b) => {
    const aAt = demotedAt(a);
    const bAt = demotedAt(b);
    if (aAt === null && bAt === null) return 0;
    if (aAt === null) return -1;
    if (bAt === null) return 1;
    return aAt - bAt;
  });
}

export function resetMemberHealth() {
  health.clear();
}