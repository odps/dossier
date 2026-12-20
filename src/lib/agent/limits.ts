/** Browser-safe product limits shared by the engine and management UI. */
export const MAX_AGENT_SEARCHES = 3;
/** Requests to each portal in a rolling 24 hours (E22-8: per portal, not in total). */
export const AGENT_MAX_SOURCE_REQUESTS_PER_DAY = 3;
/**
 * Pages one search may ask each portal for in a run (audit §3): the first,
 * and more only while the 24-hour budget keeps one request free for Run now.
 */
export const AGENT_MAX_PAGES_PER_SEARCH = 3;
/**
 * Slots one run can reserve: three searches on every portal it may ask.
 * (Xperia fork) 60 assumed about 20 portals; with the company boards on there
 * are more, and every run failed before starting. The real limit is per
 * portal (above); this only bounds what the run ledger stores.
 */
export const AGENT_MAX_SLOTS_PER_RUN = 300;
