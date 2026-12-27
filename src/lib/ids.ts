/**
 * Monotonic, collision-free numeric IDs for local entities.
 *
 * The old code used `Date.now()`, which produced duplicate IDs whenever two
 * records were created inside the same millisecond (breaking audit identity
 * mapping and record updates/deletes). Scaling the timestamp by 1000 leaves
 * room for 999 sequential IDs per millisecond and stays well inside
 * Number.MAX_SAFE_INTEGER until the year 2255. Because new IDs are ~1000x
 * larger than legacy millisecond IDs, they cannot collide with pre-upgrade data.
 */
let lastTimestamp = 0;
let sequence = 0;

export function nextId(): number {
  const now = Date.now();
  if (now > lastTimestamp) {
    lastTimestamp = now;
    sequence = 0;
  } else {
    sequence = (sequence + 1) % 1000;
    if (sequence === 0) {
      // Exhausted 1000 IDs in one millisecond; wait for the clock to advance
      // by keeping the timestamp monotonic (relative to the last allocated ID).
      lastTimestamp += 1;
    }
  }
  return lastTimestamp * 1000 + sequence;
}

/** Reset the generator (for deterministic unit tests only). */
export function resetIdSequenceForTests(): void {
  lastTimestamp = 0;
  sequence = 0;
}
