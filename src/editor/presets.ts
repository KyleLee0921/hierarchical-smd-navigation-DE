/// <reference types="vite/client" />
/** "Load Preset" choices: Member A's fixtures/*.json. */
import type { ExternalGraphInput } from '../types/graph';
import { openExternalGraph, type OpenedDocument } from './session';

export interface Preset {
  name: string;
  data: unknown;
}

const fixtureModules = import.meta.glob('../../fixtures/*.json', { eager: true, import: 'default' });
export const presets: Preset[] = Object.entries(fixtureModules).map(([path, data]) => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  data,
}));

export function openPreset(preset: Preset): OpenedDocument {
  // A fixture that already carries a finished layout is restored, not re-laid out.
  return openExternalGraph(preset.data as ExternalGraphInput);
}

export const demoIndex = presets.findIndex(preset => preset.name === 'order-workspace.json');
export const presetLabels: Record<string, string> = {
  'order-workspace.json': '訂單處理 · 三層示範',
  'hierarchical-navigation-3-level.json': '身分驗證 · 巢狀導覽',
  'order-processing-3-level.json': '訂單處理 · 自動排版',
  'cycles-feedback.json': '循環與回饋',
  'high-crossing.json': '複雜連線',
  'linear-branch.json': '線性與分支',
  'nested-regions.json': '巢狀區域',
};
