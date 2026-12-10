import {useEffect, useState} from 'react';

/**
 * One switch that hides every money amount on screen (prize pool, allocated,
 * daily pot, payouts). The setting belongs to the company: only its admins can
 * change it, and every member of that company sees the same masked amounts.
 * The server is the source of truth; the signed-in user carries the value.
 */
const EVENT = 'testpool:hide-money-change';

let hidden = false;

/** True while amounts should be masked. Safe outside React (exports, messages). */
export function isMoneyHidden(): boolean {
  return hidden;
}

function publish(next: boolean): void {
  if (hidden === next) return;
  hidden = next;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

/** Optimistic/local update; the caller saves the company setting separately. */
export function setMoneyHidden(next: boolean): void {
  publish(next);
}

/** Adopt the company setting carried by the signed-in user (or clear on logout). */
export function syncMoneyHidden(user: {hideMoney?: boolean} | null): void {
  publish(Boolean(user?.hideMoney));
}

/** Placeholder shown in place of an amount, e.g. "₦•••". */
export function maskAmount(currency: string): string {
  return `${currency}•••`;
}

/** Current choice; re-renders the caller when it changes. */
export function useMoneyHidden(): boolean {
  const [value, setValue] = useState(isMoneyHidden);
  useEffect(() => {
    const sync = () => setValue(isMoneyHidden());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return value;
}
