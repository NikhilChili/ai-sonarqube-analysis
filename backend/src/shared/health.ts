/** Which external integrations have credentials configured on the backend. Values are never exposed. */
export interface IntegrationStatus {
  github: boolean;
  sonarqube: boolean;
  anthropic: boolean;
}

/** Response body of `GET /api/health`. */
export interface HealthResponse {
  status: 'ok';
  service: string;
  /** Process uptime in seconds. */
  uptime: number;
  /** ISO-8601 timestamp of when the check ran. */
  timestamp: string;
  integrations: IntegrationStatus;
}
