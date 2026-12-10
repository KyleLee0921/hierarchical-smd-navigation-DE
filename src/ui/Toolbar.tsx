import { useRef, useState } from 'react';
import { demoIndex, presetLabels } from '../editor/presets';
import type { Mode } from '../editor/useDiagramInteraction';

export interface ToolbarProps {
  presetNames: string[];
  hasDocument: boolean;
  mode: Mode;
  onLoadPreset: (index: number) => void;
  onImportExternal: (file: File) => void;
  onSave: () => void;
  onLoadSaved: (file: File) => void;
  onAutoLayout: () => void;
  onModeChange: (mode: Mode) => void;
  hierarchyDepth: 1 | 2 | 3;
  onHierarchyDepthChange: (depth: 1 | 2 | 3) => void;
  focusedSubmachine: boolean;
  showExternalConnections: boolean;
  onToggleExternalConnections: () => void;
}

function FileButton({ label, text, onFile }: { label: string; text: string; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" title={label} onClick={() => input.current?.click()}>
        {text}
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label={label}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ''; // so that picking the same file again still fires
          if (file) onFile(file);
        }}
      />
    </>
  );
}

export function Toolbar(props: Omit<ToolbarProps, 'onImportExternal' | 'onLoadSaved' | 'onSave'>) {
  const [preset, setPreset] = useState(demoIndex);
  const toggle = (mode: Mode) => props.onModeChange(props.mode === mode ? 'select' : mode);

  return (
    <nav className="toolbar" aria-label="工具列">
      <div className="toolbar-group">
        <select aria-label="範例" value={preset} onChange={event => setPreset(Number(event.target.value))}>
          {props.presetNames.map((name, index) => (
            <option key={name} value={index}>{presetLabels[name] ?? name}</option>
          ))}
        </select>
        <button type="button" aria-label="Load Preset" onClick={() => props.onLoadPreset(preset)}>載入範例</button>
      </div>
      <div className="toolbar-group">
        <button type="button" aria-pressed={props.mode === 'add-state'} onClick={() => toggle('add-state')} disabled={!props.hasDocument}>＋ 新增狀態</button>
        <button type="button" aria-pressed={props.mode === 'add-transition'} onClick={() => toggle('add-transition')} disabled={!props.hasDocument}>↗ 建立連線</button>
        <button type="button" title="Auto Layout / Reset Layout" onClick={props.onAutoLayout} disabled={!props.hasDocument}>自動排版</button>
      </div>
      <div className="toolbar-group depth" role="group" aria-label="階層深度">
        <span>階層深度</span>
        {([1, 2, 3] as const).map(depth => (
          <button key={depth} type="button" aria-label={`Hierarchy ${depth}`} aria-pressed={props.hierarchyDepth === depth}
            onClick={() => props.onHierarchyDepthChange(depth)} disabled={!props.hasDocument}>{depth}</button>
        ))}
      </div>
      {props.focusedSubmachine && (
        <button type="button" aria-label={props.showExternalConnections ? 'Hide External Connections' : 'Show External Connections'}
          aria-pressed={props.showExternalConnections} onClick={props.onToggleExternalConnections}>
          {props.showExternalConnections ? '隱藏外部連線' : '顯示外部連線'}
        </button>
      )}
    </nav>
  );
}

export function FileTools(props: Pick<ToolbarProps, 'onImportExternal' | 'onLoadSaved' | 'onSave' | 'hasDocument'>) {
  return <div className="file-tools">
    <FileButton text="匯入 JSON" label="Import External JSON" onFile={props.onImportExternal} />
    <FileButton text="開啟存檔" label="Load Saved JSON" onFile={props.onLoadSaved} />
    <button className="primary" type="button" aria-label="Save JSON" onClick={props.onSave} disabled={!props.hasDocument}>儲存 JSON</button>
  </div>;
}
