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
- [x] Linux sysfs GPU inventory (device IDs and VRAM where exposed); other platforms report unavailable
- [x] Linux sysfs battery status and capacity; other platforms report unavailable
- [x] Native directory usage analyzer with explicit path entry, symlink skipping, depth and entry caps; web reports unsupported
- [ ] OS-managed persistent sampling service (background execution remains platform-specific)

## Milestone 2 — System management
- [x] Read-only process detail inspection
- [x] Process inventory search by name/PID and CPU, memory or name sorting
- [ ] Safe process termination with confirmation and audit trail (intentionally excluded from the read-only MVP)
- [x] Linux read-only systemd unit-file inventory (runtime state is not inferred)
- [x] Windows read-only Service Control Manager inventory and Run-key startup entries
- [x] macOS read-only launchctl loaded-job and LaunchAgent/LaunchDaemon inventory
- [ ] Service control (intentionally excluded from the read-only MVP)
- [x] Linux user/system XDG autostart entry inventory
- [ ] File explorer and disk analyzer
- [x] Local app-event audit trail (not an OS security log; no privileged actions exist)

## Milestone 3 — Automation and extensibility
- [x] Foreground local threshold rules for CPU, memory and storage; evaluated on snapshots (no background scheduler)
- [ ] Signed plugin manifests and capability declarations
- [x] Clipboard JSON export for resource history and settings; schema-checked settings import
- [x] Keyboard shortcuts for refresh and page navigation; Urdu navigation labels and accessible input labels
- [ ] Full-screen Urdu localization and target-by-target accessibility audit

## Milestone 4 — Release
- [ ] Platform-specific CI runners and SDK setup
- [ ] Native screenshots and UI review in light/dark appearances
- [ ] Installers and signed packages
- [ ] Security review and release checklist
