import { CpuMonitor } from "./watchdog.js";

export {
  CpuMonitor,
  CpuMonitor as CpuWatchdog,
  type CpuMonitorOptions,
  type ClosableServer,
  type ThresholdExceededCallback,
} from "./watchdog.js";

export default CpuMonitor;
