/**
 * Staff who have LEFT, hidden everywhere (/live, Game Day, /actions, /booked, trackers) even if the
 * Follow-Up sheet still lists them or their staff record is still active. Staff ids are name slugs.
 * Deactivating them in /manage is the permanent fix; this makes it immediate.
 */
export const DEPARTED_STAFF_IDS = new Set(["lara"]);

export function isDeparted(idOrName: string): boolean {
  return DEPARTED_STAFF_IDS.has(idOrName.trim().toLowerCase());
}
