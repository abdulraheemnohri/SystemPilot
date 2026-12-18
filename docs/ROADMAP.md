# Delivery roadmap

## Milestone 0 — MVP
- [x] NSH TSX application shell and responsive navigation
- [x] Rust native module
- [x] CPU, memory, storage, uptime, hostname and process snapshot on non-WASM targets
- [x] Explicit web unsupported capability response
- [x] Read-only process inventory
- [x] Rust and NSH headless test scaffolds
- [ ] Run NSH checks and tests on a real build host
- [ ] Verify Android, iOS, Windows, Linux, macOS, GPUI and TUI independently

## Milestone 1 — Monitoring
- [x] Opt-in 5/15/30-second refresh cadence with cancellation and lifecycle-aware pause/resume
- [x] Persistent on-device resource sample history (manual capture, last 30 samples)
- [x] Local CPU, memory and storage trend charts (last 12 of up to 30 saved samples) with persistent storage
- [x] Clear local resource history with persistence
- [x] CPU core inventory and frequencies
- [x] Temperature sensor inventory (best-effort OS sensor API)
- [x] Network interfaces and cumulative traffic counters
- [x] Storage volume inventory and capacity breakdown
- [x] Linux sysfs GPU inventory (device IDs and VRAM where exposed); other platforms report unavailable\n- [x] Linux sysfs battery status and capacity; other platforms report unavailable
- [ ] Directory usage analyzer (requires scoped directory-picker and traversal policy)
- [ ] OS-managed persistent sampling service (background execution remains platform-specific)

## Milestone 2 — System management
- [x] Read-only process detail inspection
- [x] Process inventory search by name/PID and CPU, memory or name sorting
- [ ] Safe process termination with confirmation and audit trail
- [ ] Service inventory and service control with OS permissions
- [ ] Startup application inventory
- [ ] File explorer and disk analyzer
- [ ] Audit trail for every privileged action

## Milestone 3 — Automation and extensibility
- [ ] Local scheduler and rules engine
- [ ] Signed plugin manifests and capability declarations
- [x] Clipboard JSON export for resource history and settings; schema-checked settings import
- [ ] Accessibility, keyboard shortcuts and localization

## Milestone 4 — Release
- [ ] Platform-specific CI runners and SDK setup
- [ ] Native screenshots and UI review in light/dark appearances
- [ ] Installers and signed packages
- [ ] Security review and release checklist
