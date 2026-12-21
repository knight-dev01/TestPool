/**
 * The server's "today" must be the team's day, not the host's: Vercel runs on
 * UTC, an hour behind West Africa, so just after midnight a log for the new
 * day was refused as "a future date" and imports were dated the day before.
 * Every server date (log dates, imports, archive, settled days, Workpool days)
 * uses local-time Date getters, so setting the process time zone once, before
 * any request, puts them all on the team's day. Node applies a runtime TZ change.
 *
 * Set TESTPOOL_TIME_ZONE (an IANA name, e.g. Europe/London) to change it.
 */
export const DEFAULT_TIME_ZONE = 'Africa/Lagos';

export function applyTeamTimeZone(env: NodeJS.ProcessEnv = process.env): string {
  const wanted = (env.TESTPOOL_TIME_ZONE || '').trim() || DEFAULT_TIME_ZONE;
  let zone = DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: wanted});
    zone = wanted;
  } catch {
    console.warn(`TESTPOOL_TIME_ZONE "${wanted}" is not a valid time zone; using ${DEFAULT_TIME_ZONE}.`);
  }
  env.TZ = zone;
  return zone;
}

applyTeamTimeZone();
