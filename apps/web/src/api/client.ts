import type {
  PaperSnapshot,
  OpenPaperArbitragePositionParams as OpenPaperPositionPayload,
  ClosePaperPositionPairParams as ClosePaperPositionsPayload
} from "@funding-arbitrage-console/core";
import type {
  AgentMode,
  AgentResponse,
  MiningResponse,
  FundingSettlement,
  OpportunitiesResponse,
  PaperAccount,
  PaperPosition,
  PaperTrade
} from "../types";

type OpportunitiesParams = {
  sort: "spread" | "netEdge";
  threshold?: number;
  includeLowLiquidity?: boolean;
};

type MiningParams = {
  threshold?: number;
  limit?: number;
  includeTraps?: boolean;
};

export async function explainWithAgent(
  mode: AgentMode,
  payload: Record<string, unknown>
): Promise<AgentResponse> {
  const response = await request<AgentResponse>(
    "/api/agent/explain",
    jsonRequest({ mode, payload })
  );

  if (!response.ok) {
    throw new Error(response.error ?? "请求失败：agent API 返回错误");
  }

  return response;
}

export async function fetchOpportunities(
  params: OpportunitiesParams
): Promise<OpportunitiesResponse> {
  const searchParams = new URLSearchParams({
    sort: params.sort
  });

  if (params.threshold !== undefined) {
    searchParams.set("threshold", String(params.threshold));
  }

  if (params.includeLowLiquidity !== undefined) {
    searchParams.set("includeLowLiquidity", String(params.includeLowLiquidity));
  }

  return request<OpportunitiesResponse>(`/api/opportunities?${searchParams}`);
}

export async function fetchMiningOpportunities(params: MiningParams = {}): Promise<MiningResponse> {
  const searchParams = new URLSearchParams();

  if (params.threshold !== undefined) {
    searchParams.set("threshold", String(params.threshold));
  }

  if (params.limit !== undefined) {
    searchParams.set("limit", String(params.limit));
  }

  if (params.includeTraps !== undefined) {
    searchParams.set("includeTraps", String(params.includeTraps));
  }

  const query = searchParams.toString();
  return request<MiningResponse>(`/api/mining/opportunities${query ? `?${query}` : ""}`);
}

type ApiResponse<T> = {
  ok: boolean;
  data: T;
  error?: string;
};

export function fetchPaperSnapshot() {
  return requestData<PaperSnapshot>("/api/paper/snapshot");
}

type SettlePaperFundingPayload = {
  positionId?: string;
  fundingTime?: number;
  rate?: number;
};

export async function resetPaperAccount() {
  return requestData<{
    account: PaperAccount;
    positions: PaperPosition[];
    trades: PaperTrade[];
    fundingSettlements: FundingSettlement[];
  }>("/api/paper/reset", { method: "POST" });
}

export async function fetchOpenPaperPositions(): Promise<PaperPosition[]> {
  return requestData<PaperPosition[]>("/api/paper/positions/open");
}

export async function openPaperPosition(payload: OpenPaperPositionPayload) {
  return requestData<{
    account: PaperAccount;
    positions: PaperPosition[];
    trades: PaperTrade[];
  }>("/api/paper/open", jsonRequest(payload));
}

export async function closePaperPositions(payload: ClosePaperPositionsPayload) {
  return requestData<{
    account: PaperAccount;
    positions: PaperPosition[];
    trades: PaperTrade[];
  }>("/api/paper/close", jsonRequest(payload));
}

export async function settlePaperFunding(payload: SettlePaperFundingPayload = {}) {
  return requestData<unknown>("/api/paper/settle", jsonRequest(payload));
}

export async function refreshPaperPrices() {
  return requestData<unknown>("/api/paper/refresh-prices", { method: "POST" });
}

export async function checkPaperLiquidations() {
  return requestData<unknown>("/api/paper/check-liquidations", { method: "POST" });
}

async function requestData<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await request<ApiResponse<T>>(url, init);

  if (!response.ok) {
    throw new Error(response.error ?? "请求失败：paper API 返回错误");
  }

  return response.data;
}

function jsonRequest(payload: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  };
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, init);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Network error";
    throw new Error(`请求失败：${message}`);
  }

  if (!response.ok) {
    let message = `请求失败：HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) {
        message = body.error;
      }
    } catch {
      // Keep the HTTP status message when the error body is not JSON.
    }
    throw new Error(message);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new Error("请求失败：响应不是有效 JSON");
  }
}
