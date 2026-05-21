import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";

type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

interface Circuit {
  failures: number;
  openedAt: number;
  state: CircuitState;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

interface ResilientRequestConfig extends InternalAxiosRequestConfig {
  retryCount?: number;
}

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 350;
const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 10_000;
const RATE_LIMIT_CAPACITY = 12;
const RATE_LIMIT_REFILL_PER_SECOND = 6;

const circuits = new Map<string, Circuit>();
const buckets = new Map<string, Bucket>();

const httpClient: AxiosInstance = axios.create({
  timeout: 8_000,
});

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function getRequestKey(config: AxiosRequestConfig) {
  const rawUrl = `${config.baseURL ?? ""}${config.url ?? ""}`;
  try {
    return new URL(rawUrl, window.location.origin).origin;
  } catch {
    return "default";
  }
}

function getCircuit(key: string): Circuit {
  const circuit = circuits.get(key) ?? {
    failures: 0,
    openedAt: 0,
    state: "CLOSED" as CircuitState,
  };
  circuits.set(key, circuit);
  return circuit;
}

function assertCircuitAllowsRequest(key: string) {
  const circuit = getCircuit(key);
  if (circuit.state !== "OPEN") {
    return;
  }

  if (Date.now() - circuit.openedAt >= CIRCUIT_OPEN_MS) {
    circuit.state = "HALF_OPEN";
    return;
  }

  throw new Error("Circuit breaker is open. Please try again shortly.");
}

function recordSuccess(key: string) {
  const circuit = getCircuit(key);
  circuit.failures = 0;
  circuit.state = "CLOSED";
  circuit.openedAt = 0;
}

function recordFailure(key: string) {
  const circuit = getCircuit(key);
  circuit.failures += 1;

  if (circuit.failures >= CIRCUIT_FAILURE_THRESHOLD || circuit.state === "HALF_OPEN") {
    circuit.state = "OPEN";
    circuit.openedAt = Date.now();
  }
}

async function waitForRateLimitToken(key: string) {
  while (true) {
    const now = Date.now();
    const bucket = buckets.get(key) ?? {
      tokens: RATE_LIMIT_CAPACITY,
      updatedAt: now,
    };

    const elapsedSeconds = (now - bucket.updatedAt) / 1000;
    bucket.tokens = Math.min(
      RATE_LIMIT_CAPACITY,
      bucket.tokens + elapsedSeconds * RATE_LIMIT_REFILL_PER_SECOND,
    );
    bucket.updatedAt = now;

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      buckets.set(key, bucket);
      return;
    }

    buckets.set(key, bucket);
    await wait(150);
  }
}

function shouldRetry(error: AxiosError) {
  const status = error.response?.status;
  const method = error.config?.method?.toUpperCase();
  const retryableMethod = method === "GET" || method === "PUT" || method === "DELETE" || method === "POST";

  return retryableMethod && (!status || status === 429 || status >= 500);
}

function shouldCountAsCircuitFailure(error: AxiosError) {
  const status = error.response?.status;
  return !status || status === 429 || status >= 500;
}

httpClient.interceptors.request.use(async (config) => {
  const key = getRequestKey(config);
  assertCircuitAllowsRequest(key);
  await waitForRateLimitToken(key);
  return config;
});

httpClient.interceptors.response.use(
  (response: AxiosResponse) => {
    recordSuccess(getRequestKey(response.config));
    return response;
  },
  async (error: AxiosError) => {
    const config = error.config as ResilientRequestConfig | undefined;
    const key = getRequestKey(config ?? {});

    if (config && shouldRetry(error)) {
      config.retryCount = config.retryCount ?? 0;

      if (config.retryCount < MAX_RETRIES) {
        config.retryCount += 1;
        await wait(RETRY_DELAY_MS * config.retryCount);
        return httpClient.request(config);
      }
    }

    if (shouldCountAsCircuitFailure(error)) {
      recordFailure(key);
    }

    return Promise.reject(error);
  },
);

export default httpClient;
