import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from "@playwright/test/reporter";

export interface QAOfficeReporterOptions {
  /** Base URL of your QA Office backend (e.g. "http://127.0.0.1:8008"). Defaults to QA_OFFICE_API_URL env var. */
  apiUrl?: string;
  /** Optional alias for apiUrl. */
  endpoint?: string;
  /** Project-specific integration token. Prefer setting QA_OFFICE_TOKEN in .env instead of hardcoding here. */
  token?: string;
  /** Enable or disable reporting. Defaults to true (or QA_OFFICE_REPORTER_ENABLED env var). */
  enabled?: boolean;
  /** HTTP request timeout in milliseconds. Defaults to 10000. */
  timeoutMs?: number;
  /** Upload screenshots and trace zips for failing tests. Defaults to true. */
  uploadArtifacts?: boolean;
  /** Maximum size in bytes per uploaded attachment. Defaults to 4 MB. */
  maxArtifactBytes?: number;
  /** Path to an optional .env file to read QA_OFFICE_* variables from. */
  envFile?: string;
  /** Suppress reporter status messages to stderr. Defaults to false. */
  silent?: boolean;
}

export declare class QAOfficePlaywrightReporter implements Reporter {
  constructor(options?: QAOfficeReporterOptions);
  printsToStdio(): boolean;
  onBegin(config: FullConfig, suite: Suite): void;
  onTestEnd(test: TestCase, result: TestResult): void;
  onEnd(result: FullResult): Promise<void>;
}

export default QAOfficePlaywrightReporter;
