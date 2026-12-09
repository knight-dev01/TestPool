import type {Campaign, LocalIdentity} from '../types/testpool.ts';

const IDENTITIES_KEY = 'testpool:identities:v1';
const CAMPAIGNS_CACHE_KEY = 'testpool:campaigns:v1';
const MY_CAMPAIGNS_KEY = 'testpool:my_campaigns:v1';

export function getSavedIdentities(): Record<string, LocalIdentity> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(IDENTITIES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LocalIdentity>) : {};
  } catch {
    return {};
  }
}

export function getIdentityForCampaign(
  campaignId: string,
): LocalIdentity | null {
  const all = getSavedIdentities();
  return all[campaignId] ?? null;
}

export function saveIdentityForCampaign(identity: LocalIdentity): void {
  if (typeof window === 'undefined') return;
  try {
    const all = getSavedIdentities();
    all[identity.campaignId] = identity;
    window.localStorage.setItem(IDENTITIES_KEY, JSON.stringify(all));
    rememberCampaignId(identity.campaignId);
  } catch {
    // Ignore storage quota errors
  }
}

export function rememberCampaignId(campaignId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(MY_CAMPAIGNS_KEY);
    const list: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    if (!list.includes(campaignId)) {
      list.unshift(campaignId);
      window.localStorage.setItem(MY_CAMPAIGNS_KEY, JSON.stringify(list));
    }
  } catch {
    // Ignore
  }
}

export function getRememberedCampaignIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MY_CAMPAIGNS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function getCachedCampaigns(): Record<string, Campaign> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CAMPAIGNS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, Campaign>) : {};
  } catch {
    return {};
  }
}

export function saveCachedCampaign(campaign: Campaign): void {
  if (typeof window === 'undefined') return;
  try {
    const cache = getCachedCampaigns();
    cache[campaign.id] = campaign;
    window.localStorage.setItem(CAMPAIGNS_CACHE_KEY, JSON.stringify(cache));
    rememberCampaignId(campaign.id);
  } catch {
    // Ignore
  }
  // Lets always-on bits (the clock strip) pick up fresh data at once.
  window.dispatchEvent(new Event('tp-campaign-updated'));
}

export function getCachedCampaign(campaignId: string): Campaign | null {
  const cache = getCachedCampaigns();
  return cache[campaignId] ?? null;
}

export function removeCampaignFromStorage(campaignId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const cache = getCachedCampaigns();
    if (campaignId in cache) {
      delete cache[campaignId];
      window.localStorage.setItem(CAMPAIGNS_CACHE_KEY, JSON.stringify(cache));
    }

    const identities = getSavedIdentities();
    if (campaignId in identities) {
      delete identities[campaignId];
      window.localStorage.setItem(IDENTITIES_KEY, JSON.stringify(identities));
    }

    const remembered = getRememberedCampaignIds().filter(
      (id) => id !== campaignId,
    );
    window.localStorage.setItem(MY_CAMPAIGNS_KEY, JSON.stringify(remembered));
  } catch {
    // Ignore storage errors
  }
}

export function clearStorageOnSignOut(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(IDENTITIES_KEY);
    window.localStorage.removeItem(CAMPAIGNS_CACHE_KEY);
    window.localStorage.removeItem(MY_CAMPAIGNS_KEY);
  } catch {
    // Ignore storage errors
  }
}

