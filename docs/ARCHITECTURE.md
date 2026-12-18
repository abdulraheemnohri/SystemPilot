# SystemPilot architecture

```text
NSH App Shell (App.tsx)
  ├── Overview
  ├── Processes (read-only)
  └── Planned feature routes
          │ typed NSH module call
          ▼
systempilot-native (Rust nshm)
  ├── SystemInfo.snapshot()
  ├── sysinfo adapter (non-WASM)
  └── explicit unsupported capability report (WASM)
          │
          ▼
Host operating system APIs
```

## Ownership

- TSX owns navigation and ephemeral screen state.
- Rust owns system inspection and capability reporting.
- The native module returns a point-in-time JSON snapshot. Refresh is user initiated in the MVP.
- The browser adapter reports unavailable capabilities rather than pretending it can inspect the host OS.

## Platform policy

| Target | MVP behavior | Boundary |
|---|---|---|
| Windows | CPU, memory, disks, process inventory | No elevation or process termination |
| Linux | CPU, memory, disks, process inventory | No privileged procfs or service writes |
| macOS | Best-effort CPU, memory, disks, process inventory | Public APIs and user permissions |
| Android | Best-effort telemetry permitted by Android APIs | Sandboxed; no cross-app process control |
| iOS | Best-effort telemetry permitted by iOS APIs | Sandboxed; no arbitrary process inventory |
| Web | Explicitly unavailable host telemetry | Browser sandbox |
| GPUI | Inherits host platform adapter | Validate on each desktop host |
| TUI | Text UI where supported | Limited display/input capabilities |

## Security invariants

- Never elevate automatically.
- Never terminate processes or mutate services in MVP.
- Never report success before the OS confirms an operation.
- Keep telemetry local.
- Gate each future operation behind a capability and permission check.
