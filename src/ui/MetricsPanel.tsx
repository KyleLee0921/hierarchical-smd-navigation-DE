import type { LayoutComparison, LayoutMetrics } from '../types/graph';

export interface MetricsPanelProps {
  current: LayoutMetrics | null;
  comparison: LayoutComparison | null;
}

const ROWS: { key: keyof LayoutMetrics; label: string }[] = [
  { key: 'edgeCrossings', label: '邊交叉數' },
  { key: 'nodeOverlaps', label: '節點重疊數' },
  { key: 'totalEdgeLength', label: '總邊長' },
  { key: 'totalBends', label: '轉折點數' },
];

function reductionSummary({ crossingReductionCount: count, crossingReductionPercent: percent }: LayoutComparison) {
  const direction = count < 0 ? '增加' : '減少';
  return `交叉${direction} ${Math.abs(count)}（${Math.abs(percent).toFixed(1)}%）`;
}

export function MetricsPanel({ current, comparison }: MetricsPanelProps) {
  return (
    <aside className="metrics-panel" aria-label="排版數據">
      <h2>完整圖形指標</h2>
      {current ? (
        <table>
          <tbody>
            {ROWS.map(({ key, label }) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td data-metric={key}>{Math.round(current[key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="hint">尚未載入圖形。</p>
      )}

      <h2>排版比較</h2>
      {comparison ? (
        <>
          <table>
            <thead>
              <tr>
                <th />
                <th scope="col">原始</th>
                <th scope="col">最佳化</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(({ key, label }) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>{Math.round(comparison.baseline[key])}</td>
                  <td>{Math.round(comparison.optimized[key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="reduction">{reductionSummary(comparison)}</p>
          <p className="hint">這是排版當下的比較，之後的手動調整不計入。</p>
        </>
      ) : (
        <p className="hint">按「自動排版」可比較結果。載入儲存檔不會執行排版。</p>
      )}
    </aside>
  );
}
