/**
 * How each kind of offline entry is sent once the connection is back.
 * Files kept on the device are uploaded first, then the log is submitted with
 * the device's clientRef (so a resend can't create a second log).
 */
import {submitLogApi, uploadEvidenceApi, uploadWorkFileApi} from './api.ts';
import {registerOutboxSender, startOutbox} from './offline.ts';
import {type LogInput, workApi} from './workApi.ts';
import type {TestLog} from '../types/testpool.ts';
import type {WorkEvidence} from '../types/work.ts';

const asFile = (f: {name: string; type: string; blob: Blob}) => new File([f.blob], f.name, {type: f.type});

registerOutboxSender('qa-log', async (e) => {
  const p = e.payload as {
    campaignId: string;
    date: string;
    body: Partial<TestLog> & {campaignId: string; testerName: string};
    fileIds: string[];
    useCompanyDrive: boolean;
  };
  const ids = [...p.fileIds];
  for (const f of e.files ?? []) {
    ids.push((await uploadEvidenceApi(p.campaignId, asFile(f), p.date)).fileId);
  }
  await submitLogApi({
    ...p.body,
    clientRef: e.id,
    ...(p.useCompanyDrive && ids.length ? {evidenceFileId: ids[0], evidenceFileIds: ids, screenshotUrl: ''} : {}),
  });
});

registerOutboxSender('work-log', async (e) => {
  const p = e.payload as {boardId: string; input: LogInput; editId?: string};
  const uploaded: WorkEvidence[] = [];
  for (const f of e.files ?? []) {
    const {fileId} = await uploadWorkFileApi(p.boardId, asFile(f));
    uploaded.push({url: `https://drive.google.com/file/d/${fileId}/view`, fileId, label: f.name, mimeType: f.type});
  }
  const input: LogInput = {...p.input, evidence: [...(p.input.evidence ?? []), ...uploaded]};
  try {
    if (p.editId) await workApi.editLog(p.boardId, p.editId, input);
    else await workApi.log(p.boardId, {...input, clientRef: e.id});
  } catch (err) {
    // Logged already (e.g. from another device): nothing left to send.
    if (err instanceof Error && /already logged/i.test(err.message)) return;
    throw err;
  }
});

startOutbox();
