import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchOpportunities } from "../api/client";
import { DashboardMetricCard } from "../components/DashboardMetricCard";
import { DataSourceBadge } from "../components/DataSourceBadge";
import { MiniTrendCard } from "../components/MiniTrendCard";
import { OpportunityTable } from "../components/OpportunityTable";
import { RightRail } from "../components/RightRail";
import { Tooltip } from "../components/Tooltip";
import { EducationPanel } from "../edu/EducationPanel";
import { scannerEducation } from "../edu/copy";
import type { ApiSource, ArbOpportunity } from "../types";

type SortMode = "spread" | "netEdge";

const AUTO_REFRESH_MS = 30_000;

type ScannerScreenProps = {
  onCalculate: (opportunity: ArbOpportunity) => void;
  onLiquidation: (opportunity: ArbOpportunity) => void;
  onPaperTrade: (opportunity: ArbOpportunity) => void;
};

export function ScannerScreen({ onCalculate, onLiquidation, onPaperTrade }: ScannerScreenProps) {
  const [sort, setSort] = useState<SortMode>("spread");
  const [includeLowLiquidity, setIncludeLowLiquidity] = useState(false);
  const [source, setSource] = useState<ApiSource>("mock");
  const [updatedAt, setUpdatedAt] = useState<string>("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [opportunities, setOpportunities] = useState<ArbOpportunity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const requestId = useRef(0);
  const loadOpportunities = useCallback(
    async (mode: "initial" | "refresh" = "refresh") => {
      const current = ++requestId.current;
      setErrorMessage(null);
      if (mode === "initial") {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }

      try {
        const response = await fetchOpportunities({
          sort,
          includeLowLiquidity
        });
        if (current !== requestId.current) return;
        setSource(response.source);
        setUpdatedAt(response.updatedAt);
        setErrors(response.errors);
        setOpportunities(response.data);
      } catch (error) {
        if (current !== requestId.current) return;
        setErrorMessage(error instanceof Error ? error.message : "无法加载套利机会");
      } finally {
        if (current === requestId.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [includeLowLiquidity, sort]
  );

  useEffect(() => {
    void loadOpportunities("initial");
  }, [loadOpportunities]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadOpportunities();
    }, AUTO_REFRESH_MS);

    return () => window.clearInterval(timer);
  }, [loadOpportunities]);

  const stats = useMemo(() => {
    const fakeCount = opportunities.filter((item) => item.fakeOpportunity).length;
    const averageSpread = opportunities.length
      ? opportunities.reduce((total, item) => total + item.spread, 0) / opportunities.length
      : 0;

    return {
      averageSpread,
      opportunityCount: opportunities.length,
      fakeCount
    };
  }, [opportunities]);

  return (
    <main className="scanner-screen dashboard-screen">
      <section className="dashboard-hero">
        <div>
          <span className="section-kicker">标准教学</span>
          <h2>标准教学 · Standard Learning</h2>
          <p>
            同一标的的两边费率统一折算至 8
            小时。净费差扣除双腿开平仓手续费，滑点在收益计算页单独估算。
          </p>
        </div>
      </section>

      <section className="dashboard-metric-grid">
        <DashboardMetricCard
          detail="跨交易所平均值"
          label="平均费差"
          tone="positive"
          value={formatPercent(stats.averageSpread, 4)}
        />
        <DashboardMetricCard
          detail="USDT 永续合约"
          label="市场范围"
          value={includeLowLiquidity ? "全部流动性" : "中高流动性"}
        />
        <DashboardMetricCard
          detail={`${stats.fakeCount} 个扣费后非正`}
          label="机会数量"
          tone={stats.opportunityCount > 0 ? "positive" : "warning"}
          value={stats.opportunityCount}
        />
        <DashboardMetricCard
          detail={updatedAt ? `更新于 ${formatDateTime(updatedAt)}` : "等待中"}
          label="数据来源"
          value={updatedAt ? <DataSourceBadge source={source} /> : "等待报价"}
        />
      </section>

      {errorMessage ? <div className="error-banner">{errorMessage}</div> : null}

      {source === "partial" && Object.keys(errors).length > 0 ? (
        <div className="notice notice--partial">
          <strong>部分交易所实时数据可用，部分交易所暂时超时。</strong>
          <p>当前仍会使用可用数据生成机会榜，超时交易所会列在下方。</p>
          <ul>
            {Object.entries(errors).map(([exchange, message]) => (
              <li key={exchange}>
                <span>{exchange}</span>
                <p>{message}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {updatedAt && source === "mock" ? (
        <div className="notice notice--mock">未取得有效公开报价，当前仅展示样例数据。</div>
      ) : null}

      <section className="dashboard-body-grid">
        <div className="dashboard-main-column">
          <section className="table-panel opportunities-panel">
            <div className="panel-heading dashboard-panel-heading">
              <div>
                <h3>机会排行榜</h3>
                <span>{isLoading ? "加载中" : "30 秒自动刷新"}</span>
              </div>
              <div className="toolbar-actions compact-actions">
                <div className="segmented-control" aria-label="排序方式">
                  <button
                    className={sort === "spread" ? "active" : ""}
                    onClick={() => setSort("spread")}
                    type="button"
                  >
                    按费差排序
                  </button>
                  <button
                    className={sort === "netEdge" ? "active" : ""}
                    onClick={() => setSort("netEdge")}
                    type="button"
                  >
                    按净费差排序
                  </button>
                </div>
                <label className="toggle-control">
                  <input
                    checked={includeLowLiquidity}
                    onChange={(event) => setIncludeLowLiquidity(event.currentTarget.checked)}
                    type="checkbox"
                  />
                  <span>包含低流动性</span>
                </label>
                <button
                  className="refresh-button"
                  disabled={isRefreshing}
                  onClick={() => void loadOpportunities()}
                  type="button"
                >
                  {isRefreshing ? "刷新中" : "手动刷新"}
                </button>
              </div>
            </div>
            {isLoading ? (
              <div className="loading-state">正在加载标准教学数据...</div>
            ) : (
              <OpportunityTable
                onCalculate={onCalculate}
                onLiquidation={onLiquidation}
                onPaperTrade={onPaperTrade}
                opportunities={opportunities}
              />
            )}
          </section>
        </div>
        <RightRail fakeCount={stats.fakeCount} source={source} />
      </section>

      <MiniTrendCard />

      <EducationPanel defaultCollapsed title={scannerEducation.title}>
        <ul>
          {scannerEducation.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <p>
          <Tooltip
            label="比较窗口"
            text="资金费率结算间隔，常见为 8 小时，也可能因交易所或品种而不同。"
          />
          折算值用于比较，不代表两边会在同一时刻结算。
        </p>
      </EducationPanel>
    </main>
  );
}

function formatPercent(value: number, digits: number): string {
  return `${(value * 100).toFixed(digits)}%`;
}

function formatDateTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}
