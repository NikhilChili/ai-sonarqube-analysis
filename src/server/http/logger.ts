/** Minimal context-prefixed logger for server code. Never pass secrets to it. */
export class Logger {
  constructor(private readonly context: string) {}

  log(message: string): void {
    console.log(`[${this.context}] ${message}`);
  }

  warn(message: string): void {
    console.warn(`[${this.context}] ${message}`);
  }

  error(message: string): void {
    console.error(`[${this.context}] ${message}`);
  }
}
