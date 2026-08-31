import os from "node:os";
import fs from "node:fs";

export interface ClosableServer {
  close?: ((callback?: (err?: Error) => void) => unknown) | (() => Promise<unknown>);
  stop?: ((callback?: (err?: Error) => void) => unknown) | (() => Promise<unknown>);
  shutdown?: ((callback?: (err?: Error) => void) => unknown) | (() => Promise<unknown>);
  getHttpServer?: () => any;
  server?: any;
  [key: string]: any;
}

export interface CpuMonitorOptions {
  /**
   * CPU threshold percentage (0-100) to trigger breach detection.
   * @default 70
   */
  threshold?: number;

  /**
   * Interval in milliseconds between CPU checks.
   * @default 3000
   */
  intervalMs?: number;

  /**
   * Maximum number of consecutive breaches before triggering restart/callback.
   * @default 3
   */
  maxSustainedBreaches?: number;

  /**
   * Enable or disable automatic server/process restart on sustained CPU breach.
   * Set to `false` for monitor-only mode (monitoring without closing server or exiting process).
   * @default true
   */
  autoRestart?: boolean;

  /**
   * Optional server instance (Express, Fastify, NestJS, HTTP/HTTPS, Net, or Custom Server) to close gracefully upon breach.
   */
  server?: ClosableServer;

  /**
   * Timeout in milliseconds for graceful server shutdown before forcing exit.
   * @default 5000
   */
  shutdownTimeoutMs?: number;

  /**
   * File path to touch (`fs.utimesSync`) to trigger dev orchestrator (e.g. nodemon) restart.
   * Defaults to entry file `process.argv[1]`.
   */
  touchFilePath?: string;

  /**
   * Exit code to exit the process with when triggering a restart.
   * @default 1
   */
  exitCode?: number;
}

export type ThresholdExceededCallback = (cpuUsage: number) => void;

export class CpuMonitor {
  public threshold: number;
  public intervalMs: number;
  public maxSustainedBreaches: number;
  public autoRestart: boolean;
  public server: ClosableServer | null = null;
  public shutdownTimeoutMs: number;
  public touchFilePath: string | null = null;
  public exitCode: number;

  private consecutiveBreaches: number = 0;
  private lastUsage: NodeJS.CpuUsage;
  private lastTime: bigint;
  private intervalId: NodeJS.Timeout | null = null;

  constructor(options: CpuMonitorOptions = {}) {
    this.threshold = options.threshold ?? 70;
    this.intervalMs = options.intervalMs ?? 3000;
    this.maxSustainedBreaches = options.maxSustainedBreaches ?? 3;
    this.autoRestart = options.autoRestart ?? true;
    this.server = options.server ?? null;
    this.shutdownTimeoutMs = options.shutdownTimeoutMs ?? 5000;
    this.touchFilePath = options.touchFilePath ?? null;
    this.exitCode = options.exitCode ?? 1;

    this.lastUsage = process.cpuUsage();
    this.lastTime = process.hrtime.bigint();
  }

  /**
   * Calculates real-time CPU utilization percentage across all CPU cores.
   */
  public calculateCpuPercent(): number {
    const currentUsage = process.cpuUsage();
    const currentTime = process.hrtime.bigint();

    const elapsedTimeUs = Number(currentTime - this.lastTime) / 1000;

    const userDelta = currentUsage.user - this.lastUsage.user;
    const systemDelta = currentUsage.system - this.lastUsage.system;
    const totalCpuTimeUs = userDelta + systemDelta;

    const numCpus = os.cpus().length || 1;

    this.lastUsage = currentUsage;
    this.lastTime = currentTime;

    if (elapsedTimeUs <= 0) return 0;

    const cpuPercent = (totalCpuTimeUs / (elapsedTimeUs * numCpus)) * 100;
    return parseFloat(cpuPercent.toFixed(2));
  }

  /**
   * Starts real-time CPU monitoring.
   * Accepts either a callback, a server instance, or both.
   */
  public start(
    onThresholdExceeded?: ThresholdExceededCallback | ClosableServer,
    targetServer?: ClosableServer
  ): void {
    let callback: ThresholdExceededCallback | undefined;
    let serverToClose: ClosableServer | null = this.server;

    if (typeof onThresholdExceeded === "function") {
      callback = onThresholdExceeded;
      if (targetServer) {
        serverToClose = targetServer;
      }
    } else if (onThresholdExceeded && typeof onThresholdExceeded === "object") {
      serverToClose = onThresholdExceeded;
    }

    this.intervalId = setInterval(() => {
      const cpuUsage = this.calculateCpuPercent();
      console.log(`[CPU Monitor] Real-time CPU Utilization: ${cpuUsage}%`);

      if (cpuUsage >= this.threshold) {
        this.consecutiveBreaches++;
        if (this.consecutiveBreaches >= this.maxSustainedBreaches) {
          if (callback) {
            callback(cpuUsage);
          } else if (this.autoRestart && serverToClose) {
            this.stop();
            void this.handleServerRestart(serverToClose, cpuUsage);
          } else if (!this.autoRestart) {
            console.warn(
              `[CPU Monitor] Sustained CPU breach detected (${cpuUsage}%). Monitor-only mode active (autoRestart: false).`
            );
          } else {
            console.warn(
              `[CPU Monitor] Sustained CPU breach (${cpuUsage}%) detected. No server or callback provided.`
            );
          }
        }
      } else {
        this.consecutiveBreaches = 0;
      }
    }, this.intervalMs);
  }

  /**
   * Dynamically closes any server instance (Express, Fastify, NestJS, HTTP/HTTPS, Net, or Custom Server).
   */
  private async closeServerInstance(targetServer: ClosableServer): Promise<void> {
    if (!targetServer) return;

    // NestJS application instance
    if (typeof targetServer.getHttpServer === "function") {
      try {
        const httpServer = targetServer.getHttpServer();
        if (httpServer) {
          return await this.closeServerInstance(httpServer);
        }
      } catch {
        // Fallback to direct method on targetServer
      }
    }

    // Fastify instance with underlying server
    if (targetServer.server && typeof targetServer.server.close === "function") {
      return await this.closeServerInstance(targetServer.server);
    }

    // Identify close/stop/shutdown method
    const closeFn = targetServer.close || targetServer.stop || targetServer.shutdown;

    if (typeof closeFn === "function") {
      if (closeFn.length > 0) {
        // Callback-based close method (Node http/https/net/express server)
        return new Promise<void>((resolve) => {
          try {
            closeFn.call(targetServer, () => resolve());
          } catch {
            resolve();
          }
        });
      } else {
        // Async or sync parameterless close method
        try {
          const res = closeFn.call(targetServer);
          if (res && typeof (res as Promise<unknown>).then === "function") {
            await res;
          }
        } catch {
          // Continue execution to exit process
        }
      }
    }
  }

  /**
   * Handles graceful server shutdown and process restart when threshold breaches occur.
   */
  public async handleServerRestart(server: ClosableServer, cpuUsage: number): Promise<void> {
    console.warn(
      `[CPU Monitor] High sustained CPU usage detected (${cpuUsage}%). Initiating graceful server restart...`
    );

    const touchFile = () => {
      const fileToTouch = this.touchFilePath || (process.argv && process.argv[1]);
      if (fileToTouch) {
        try {
          const now = new Date();
          fs.utimesSync(fileToTouch, now, now);
        } catch (err) {
          // Silently ignore if file touch fails
        }
      }
    };

    const exitProcess = () => {
      touchFile();
      setTimeout(() => {
        process.exit(this.exitCode);
      }, 100);
    };

    // Force exit timer in case server connections do not close within timeout
    const forceExitTimer = setTimeout(() => {
      console.error(
        `[Server] Forced exit triggered due to shutdown timeout (${this.shutdownTimeoutMs}ms).`
      );
      exitProcess();
    }, this.shutdownTimeoutMs);

    try {
      await this.closeServerInstance(server);
      clearTimeout(forceExitTimer);
      console.log("[Server] Server closed gracefully. Triggering process restart...");
      exitProcess();
    } catch (err) {
      clearTimeout(forceExitTimer);
      console.error("[Server] Error closing server instance:", err);
      exitProcess();
    }
  }

  /**
   * Stops the CPU monitor interval.
   */
  public stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}

export default CpuMonitor;
