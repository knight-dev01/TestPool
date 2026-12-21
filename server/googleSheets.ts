import {buildSheetValues} from '../src/lib/sheetValues.ts';
import type {Campaign, CampaignSummary} from '../src/types/testpool.ts';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const TABS = ['Payouts', 'Logs', 'Rules', 'QAT', 'Test cases'];

/** Tab name for A1 ranges: always single-quote it (names may contain ' · '). */
function tabRange(tab: string, start = 'A1'): string {
  return `'${tab.replace(/'/g, "''")}'!${start}`;
}

/** Safe sheet-tab prefix for a campaign (tab names can't contain []:*?/\). */
export function campaignTabPrefix(name: string): string {
  return name.replace(/[\[\]:*?/\\]+/g, '-').trim().slice(0, 60) || 'Campaign';
}

function tabsFor(prefix?: string): string[] {
  return prefix ? TABS.map((t) => `${prefix} · ${t}`) : TABS;
}

/** True when this token can open the spreadsheet (meta read succeeds). */
export async function canOpenSpreadsheet(token: string, spreadsheetId: string): Promise<boolean> {
  try {
    const res = await fetch(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId`,
      {headers: {Authorization: `Bearer ${token}`}},
    );
    return res.ok;
  } catch {
    return false;
  }
}
/**
 * Creates a fresh spreadsheet owned by whoever the token belongs to (the
 * company Drive). Used when a sheet was created by a browser sign-in the
 * company token cannot open (403), and for server-side sheet creation.
 */
export async function createCampaignSpreadsheetServer(
  token: string,
  title: string,
): Promise<{id: string; url: string}> {
  const res = await fetch(SHEETS_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {title},
      sheets: TABS.map((t) => ({properties: {title: t}})),
    }),
  });
  if (!res.ok) {
    throw new Error(`Could not create a Google Sheet in the company Drive (${res.status}).`);
  }
  const data = (await res.json()) as {spreadsheetId?: string; spreadsheetUrl?: string};
  if (!data.spreadsheetId) {
    throw new Error('Google did not return a spreadsheet id.');
  }
  return {
    id: data.spreadsheetId,
    url: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
  };
}

/**
 * Writes the Payouts, Logs, Rules, QAT and Test cases tabs with the company Drive's own token,
 * so syncing no longer depends on an admin's browser being open. Mirrors the
 * browser writer so both produce the same sheet.
 */
export async function writeCampaignToSpreadsheet(
  spreadsheetId: string,
  token: string,
  campaign: Campaign,
  summary: CampaignSummary,
  tabPrefix?: string,
): Promise<void> {
  const auth = {Authorization: `Bearer ${token}`};
  const tabs = tabsFor(tabPrefix);

  // Inspect existing tabs before writing (never assume fixed names blindly).
  const metaRes = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    {headers: auth},
  );
  if (!metaRes.ok) {
    throw new Error(`Could not open the linked Google Sheet (${metaRes.status}).`);
  }
  const meta = (await metaRes.json()) as {
    sheets?: Array<{properties?: {title?: string}}>;
  };
  const existingTitles = new Set(
    (meta.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  );

  const needed = tabs.filter((title) => !existingTitles.has(title));
  if (needed.length > 0) {
    const addRes = await fetch(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {...auth, 'Content-Type': 'application/json'},
        body: JSON.stringify({
          requests: needed.map((title) => ({addSheet: {properties: {title}}})),
        }),
      },
    );
    if (!addRes.ok) {
      throw new Error(`Could not add sheet tabs (${addRes.status}).`);
    }
  }

  const clearRes = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      headers: {...auth, 'Content-Type': 'application/json'},
      body: JSON.stringify({ranges: tabs.map((t) => tabRange(t, 'A:AZ'))}),
    },
  );
  if (!clearRes.ok) {
    throw new Error(`Could not clear the sheet before syncing (${clearRes.status}).`);
  }

  const {payoutsRows, logRows, rulesRows, qatRows, caseRows} = buildSheetValues(campaign, summary);
  const updateRes = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {...auth, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {range: tabRange(tabs[0]), values: payoutsRows},
          {range: tabRange(tabs[1]), values: logRows},
          {range: tabRange(tabs[2]), values: rulesRows},
          {range: tabRange(tabs[3]), values: qatRows},
          {range: tabRange(tabs[4]), values: caseRows},
        ],
      }),
    },
  );
  if (!updateRes.ok) {
    throw new Error(`Failed to write rows to the Google Sheet (${updateRes.status}).`);
  }
}

/**
 * Writes whole tabs (created when missing, cleared, then filled). Used by
 * Workpool's sheet, one set of tabs per board.
 */
export async function writeTabsToSpreadsheet(
  spreadsheetId: string,
  token: string,
  tabs: {title: string; rows: (string | number)[][]}[],
): Promise<void> {
  const auth = {Authorization: `Bearer ${token}`};
  const base = `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}`;
  const metaRes = await fetch(`${base}?fields=sheets.properties.title`, {headers: auth});
  if (!metaRes.ok) throw new Error(`Could not open the Workpool Google Sheet (${metaRes.status}).`);
  const meta = (await metaRes.json()) as {sheets?: Array<{properties?: {title?: string}}>};
  const existing = new Set((meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[]);
  const missing = tabs.map((t) => t.title).filter((t) => !existing.has(t));
  if (missing.length) {
    const r = await fetch(`${base}:batchUpdate`, {
      method: 'POST',
      headers: {...auth, 'Content-Type': 'application/json'},
      body: JSON.stringify({requests: missing.map((title) => ({addSheet: {properties: {title}}}))}),
    });
    if (!r.ok) throw new Error(`Could not add sheet tabs (${r.status}).`);
  }
  const clear = await fetch(`${base}/values:batchClear`, {
    method: 'POST',
    headers: {...auth, 'Content-Type': 'application/json'},
    body: JSON.stringify({ranges: tabs.map((t) => tabRange(t.title, 'A:AZ'))}),
  });
  if (!clear.ok) throw new Error(`Could not clear the sheet before writing (${clear.status}).`);
  const write = await fetch(`${base}/values:batchUpdate`, {
    method: 'POST',
    headers: {...auth, 'Content-Type': 'application/json'},
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: tabs.map((t) => ({range: tabRange(t.title), values: t.rows})),
    }),
  });
  if (!write.ok) throw new Error(`Failed to write the Workpool Google Sheet (${write.status}).`);
}
