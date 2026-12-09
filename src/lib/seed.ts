import type {PointsConfig, VisibleFieldsConfig} from '../types/testpool.ts';

export const DEFAULT_POINTS_CONFIG: PointsConfig = {
  minorFull: 10,
  minorDup: 5,
  majorFull: 40,
  majorDup: 20,
  criticalFull: 100,
  criticalDup: 50,
  improvementFull: 20,
  improvementDup: 10,
  pass: 0,
};

export const DEFAULT_VISIBLE_FIELDS: VisibleFieldsConfig = {
  scenarioId: true,
  priority: true,
  prerequisite: true,
  steps: true,
  inputs: true,
  expectedOutput: true,
  actualOutput: true,
  device: true,
  screenshot: true,
  comments: true,
  moduleName: true,
  releaseVersion: true,
  designedMeta: true,
  dependencies: true,
  testTitle: true,
  postCondition: true,
};

const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function randomSegment(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export function generateInviteCode(_seedName?: string): string {
  return `${randomSegment(3)}-${randomSegment(4)}-${randomSegment(3)}`;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
