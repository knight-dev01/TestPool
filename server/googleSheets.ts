import {buildSheetValues} from '../src/lib/sheetValues.ts';
import type {Campaign, CampaignSummary} from '../src/types/testpool.ts';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const TABS = ['Payouts', 'Logs', 'Rules'];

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
 * Writes the Payouts, Logs and Rules tabs with the company Drive's own token,
 * so syncing no longer depends on an admin's browser being open. Mirrors the
 * browser writer so both produce the same sheet.
 */
export async function writeCampaignToSpreadsheet(
  spreadsheetId: string,
  token: string,
  campaign: Campaign,
  summary: CampaignSummary,
): Promise<void> {
  const auth = {Authorization: `Bearer ${token}`};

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

  const needed = TABS.filter((title) => !existingTitles.has(title));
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
      body: JSON.stringify({ranges: TABS.map((t) => `${t}!A:Z`)}),
    },
  );
  if (!clearRes.ok) {
    throw new Error(`Could not clear the sheet before syncing (${clearRes.status}).`);
  }

  const {payoutsRows, logRows, rulesRows} = buildSheetValues(campaign, summary);
  const updateRes = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {...auth, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {range: 'Payouts!A1', values: payoutsRows},
          {range: 'Logs!A1', values: logRows},
          {range: 'Rules!A1', values: rulesRows},
        ],
      }),
    },
  );
  if (!updateRes.ok) {
    throw new Error(`Failed to write rows to the Google Sheet (${updateRes.status}).`);
  }
}
