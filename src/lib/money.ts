import {useEffect, useState} from 'react';

/**
 * One switch that hides every money amount on screen (prize pool, allocated,
 * daily pot, payouts) for admins and testers alike — handy when sharing your
 * screen. The choice sticks to this browser, like the theme choice.
 */
const STORAGE_KEY = 'testpool:hide-money';
const EVENT = 'testpool:hide-money-change';

let hidden: boolean | null = null;

function read(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** True while amounts should be masked. Safe outside React (exports, messages). */
export function isMoneyHidden(): boolean {
  if (hidden === null) hidden = typeof window === 'undefined' ? false : read();
  return hidden;
}

export function setMoneyHidden(next: boolean): void {
  hidden = next;
  try {
    if (next) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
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
