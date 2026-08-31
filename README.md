# node-cpu-watchdog

> A production-ready, type-safe CPU watchdog and automatic graceful server restart package for Node.js. Works seamlessly with Express, Fastify, NestJS, HTTP/HTTPS, custom servers, PM2, Docker, and Kubernetes.

[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-blue.svg)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## Key Features

- ⚡ **Universal Framework Compatibility**: Out-of-the-box support for **Express**, **Fastify**, **NestJS**, **Node HTTP/HTTPS**, **Net**, and **Custom Servers**.
- 🚀 **Orchestrator Friendly**: Fully compatible with **PM2**, **Docker**, and **Kubernetes** restart policies.
- 📦 **Dual Output Build**: Distributes ESM (`dist/index.js`) and CommonJS (`dist/index.cjs`) with auto-generated TypeScript declarations (`dist/*.d.ts`).
- 📊 **Multi-Core CPU Monitoring**: Precision CPU load tracking via `process.cpuUsage()` and high-resolution bigint timers.

---

## Installation

```bash
npm install node-cpu-watchdog
```

---

## Framework Integration Examples

### 1. Express Framework

#### TypeScript (`server.ts`)
```typescript
import express from "express";
import { CpuMonitor } from "node-cpu-watchdog";

const app = express();

app.get("/", (req, res) => {
  res.send("Express Server Running");
});

const server = app.listen(3000, () => {
  console.log("Express server running on port 3000");
});

// Attach CPU Monitor with server reference
const cpuMonitor = new CpuMonitor({
  threshold: 70,           // Trigger restart at 70% CPU
  intervalMs: 3000,        // Measure every 3 seconds
  maxSustainedBreaches: 3, // Requires 3 consecutive breaches
  server,                  // Closes HTTP server gracefully before exit
});

cpuMonitor.start();
```

#### JavaScript (`server.js`)
```javascript
const express = require("express");
const { CpuMonitor } = require("node-cpu-watchdog");

const app = express();
const server = app.listen(3000);

const cpuMonitor = new CpuMonitor({
  threshold: 70,
  intervalMs: 3000,
  maxSustainedBreaches: 3,
  server,
});

cpuMonitor.start();
```

---

### 2. Fastify Framework

#### TypeScript (`server.ts`)
```typescript
import Fastify from "fastify";
import { CpuMonitor } from "node-cpu-watchdog";

const fastify = Fastify({ logger: true });

async function start() {
  await fastify.listen({ port: 3000 });

  const cpuMonitor = new CpuMonitor({
    threshold: 70,
    intervalMs: 3000,
    maxSustainedBreaches: 3,
    server: fastify, // Fastify instance automatically resolves underlying server
  });

  cpuMonitor.start();
}

start();
```

#### JavaScript (`server.js`)
```javascript
const Fastify = require("fastify");
const { CpuMonitor } = require("node-cpu-watchdog");

const fastify = Fastify();

fastify.listen({ port: 3000 }).then(() => {
  const cpuMonitor = new CpuMonitor({
    threshold: 70,
    intervalMs: 3000,
    maxSustainedBreaches: 3,
    server: fastify,
  });

  cpuMonitor.start();
});
```

---

### 3. NestJS Framework

#### TypeScript (`main.ts`)
```typescript
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { CpuMonitor } from "node-cpu-watchdog";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await app.listen(3000);

  const cpuMonitor = new CpuMonitor({
    threshold: 75,
    intervalMs: 3000,
    maxSustainedBreaches: 3,
    server: app, // NestJS application reference
  });

  cpuMonitor.start();
}

bootstrap();
```

---

### 4. Node.js Native HTTP / HTTPS Server

#### TypeScript / JavaScript
```typescript
import http from "node:http";
import { CpuMonitor } from "node-cpu-watchdog";

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end("OK");
}).listen(3000);

const cpuMonitor = new CpuMonitor({
  threshold: 70,
  intervalMs: 3000,
  maxSustainedBreaches: 3,
  server,
});

cpuMonitor.start();
```

---

### 5. Custom Server / Custom Handler

#### Custom Close Method Object
```typescript
import { CpuMonitor } from "node-cpu-watchdog";

const customServer = {
  shutdown: async () => {
    console.log("Cleaning up DB connections and queues...");
  }
};

const cpuMonitor = new CpuMonitor({
  threshold: 80,
  intervalMs: 2000,
  maxSustainedBreaches: 2,
  server: customServer,
});

cpuMonitor.start();
```

#### Custom Callback Function
```typescript
import { CpuMonitor } from "node-cpu-watchdog";

const cpuMonitor = new CpuMonitor({
  threshold: 75,
  intervalMs: 3000,
  maxSustainedBreaches: 3,
});

cpuMonitor.start((cpuUsage) => {
  console.warn(`[Alert] High CPU breach (${cpuUsage}%). Custom action executed!`);
});
```

---

## Process Orchestrator Setup (PM2, Docker, Kubernetes)

When `CpuMonitor` detects sustained CPU overload, it closes the server gracefully and executes `process.exit(1)`. Here is how process restarters automatically restart your application:

### PM2
When running under PM2, exiting with code `1` triggers PM2's process restarter:
```bash
pm2 start dist/server.js --name "my-app"
```

### Docker
Ensure your `docker-compose.yml` or container run command sets a restart policy:
```yaml
version: '3.8'
services:
  app:
    build: .
    restart: unless-stopped # or restart: always
```

### Kubernetes (K8s)
Kubernetes pods automatically replace terminated containers when `restartPolicy` is `Always` (default):
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: my-app
spec:
  template:
    spec:
      containers:
        - name: my-app
          image: my-app-image:latest
      restartPolicy: Always
```

---

## Options API Reference

### `new CpuMonitor(options?: CpuMonitorOptions)`

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `threshold` | `number` | `70` | CPU threshold percentage (0-100) to trigger breach. |
| `intervalMs` | `number` | `3000` | Frequency in milliseconds between CPU checks. |
| `maxSustainedBreaches` | `number` | `3` | Number of consecutive breaches required before triggering shutdown. |
| `server` | `ClosableServer` | `null` | Express, Fastify, NestJS, HTTP/HTTPS, or Custom server instance. |
| `shutdownTimeoutMs` | `number` | `5000` | Timeout in ms for graceful shutdown before forcing `process.exit()`. |
| `touchFilePath` | `string` | `null` | File path to touch (`fs.utimesSync`) to trigger dev reloaders like nodemon. |
| `exitCode` | `number` | `1` | Exit code to pass to `process.exit()`. |

---

## Development & Build Commands

```bash
# Type check TypeScript files
npm run type-check

# Build ESM & CommonJS outputs + TypeScript types
npm run build

# Watch mode for active development
npm run dev
```

---

## License

[MIT](LICENSE) © Sunil Kumar Mishra
