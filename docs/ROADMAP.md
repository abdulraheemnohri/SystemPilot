# Delivery roadmap

## Milestone 0 — MVP and verification
- [x] NSH TSX application shell and responsive navigation
- [x] Rust native module and read-only telemetry snapshots
- [x] Explicit browser/WASM unsupported capability response
- [x] Read-only process inventory and detail inspection
- [x] Rust and NSH headless test scaffolds
- [ ] Verify CI on the latest commit and fix all failures (Android bindgen target/sysroot and UI viewport fixes committed; latest run 50495878624 failed because of an escaped newline in the native module declaration; correction committed, rerun pending)
- [ ] Verify Android, iOS, Windows, Linux, macOS, GPUI and TUI builds independently (current CI contains Rust host tests and Android/iOS/WASM cross-checks, not complete native app builds)

## Milestone 1 — Monitoring
- [x] Opt-in 5/15/30/60-second foreground refresh with lifecycle-aware pause/resume
- [x] Local resource history capped at 30 samples and user-controlled persistence
- [x] CPU, memory and storage trend visualization
- [x] Retained-window trend statistics (average/minimum/maximum/latest and first-to-latest percentage-point change)
- [x] Physical RAM used/available/total and swap/pagefile used/total telemetry
- [x] Virtual-memory backing capacity/usage summary (physical RAM + swap; distinguished from process address-space and commit limit)
- [x] Linux cache, buffers, commit accounting, active swap-device inventory (including zram when exposed), and PSI memory-stall pressure metrics
- [x] GPU dedicated VRAM capacity/used/free where driver APIs expose it; AMD GTT/shared GPU memory separately
- [x] Windows adapter-memory capacity and macOS System Profiler GPU memory labels, with unsupported live usage explicitly unavailable
- [x] CPU core inventory and frequencies where exposed
- [x] Best-effort temperature sensor inventory
- [x] Network interface counters and mounted volume capacity
- [x] Linux GPU identity/VRAM, best-effort NPU/TPU/DSP/FPGA accelerator identification, battery and TCP/UDP endpoint inventory
- [x] Windows read-only Win32_Battery and Win32_VideoController inventory, independently gated by battery/GPU grants
- [x] macOS read-only pmset battery state and System Profiler display adapter inventory, independently gated by battery/GPU grants
- [x] Regression coverage for Windows command argument ownership and macOS discharging-state parsing
- [x] Separate accelerator hardware detection from unverified runtime and unavailable utilization status
- [x] Bounded directory usage analysis with symlink skipping and traversal limits
- [ ] OS-managed background sampling service, subject to platform lifecycle rules

## Milestone 2 — Read-only system inventory
- [x] Process search, sorting and detail inspection
- [x] Linux systemd unit-file inventory
- [x] Windows Service Control Manager state inventory (read-only)
- [x] macOS launchctl loaded-job inventory (read-only)
- [x] Linux, Windows and macOS startup-entry inventory (read-only)
- [x] Local app-event audit history
- [ ] Expand native GPU, AI accelerator, battery, service and startup adapters on iOS; validate on real devices
- [x] Android read-only SoC identity inference for known integrated accelerator families
- [x] macOS Apple Neural Engine capability inference from Apple M-series identity, separated from device enumeration/runtime validation
- [x] Best-effort Windows PnP/CIM accelerator discovery with runtime-not-checked status
- [x] Cross-platform unit coverage for Windows accelerator classification and unknown-device rejection
- [x] Read-only direct-child file explorer with native permission enforcement, symlink skipping and 200-entry cap
- [x] Client-side file explorer search, filters and stable name/size sorting without extra filesystem reads
- [x] Per-volume used/free percentages, filesystem type, media kind and removable status where exposed

## Milestone 3 — Automation and extensibility
- [x] English-only interface; translation and language-selection layers removed
- [x] Foreground local CPU/memory/storage threshold rules with user-adjustable 50–99% limits, local persistence and settings backup/restore
- [x] Clipboard JSON export and schema-checked settings import
- [x] Privacy-filtered diagnostics bundle export (platform/capabilities/permission diagnostics/accelerator metadata/safety invariants; excludes process and socket inventories)
- [x] Keyboard shortcuts and accessible input labels
- [x] Ed25519 signed-manifest verification, explicit trust-key map, revocation checks, bounded capability allow-list and fail-closed policy evaluator (plugin execution intentionally remains disabled)
- [x] Local plugin trust-root and signing-key revocation management UI with native fail-closed manifest evaluation
- [ ] Protected trust-root provisioning and independent publisher identity verification
- [ ] Runtime sandbox and execution enforcement; no plugin code is loaded or executed by the current evaluator
- [ ] Accessibility audit on every target

## Milestone 4 — Permissions and platform coverage
- [x] Central catalog of 16 user-configurable app capabilities
- [x] Deny-by-default app consent, individual grant/revoke and local persistence
- [x] Permission profile included in settings backup/restore
- [x] Native collector enforcement for OS telemetry inventories
- [x] Directory scanner rejects calls without an explicit app grant
- [x] Destructive capabilities are not grantable
- [x] Permission Center explains app consent versus OS authorization
- [x] Platform limitation guidance for Android, iOS, Windows, macOS, Linux, Web, GPUI and TUI
- [x] Android SAF picker uses NSH Activity-result bridge and persists read-only URI grants in app-private storage
- [x] Android SAF metadata-only direct-child enumeration capped at 200 results
- [x] Android SAF nested folder navigation and saved-grant restoration in Files page
- [x] Android SAF explicit grant revocation and local grant-record removal
- [ ] Validate SAF behavior, revoked-grant recovery and provider compatibility on Android devices (OS persisted-grant verification and guaranteed cursor cleanup implemented; physical-device validation pending)
- [ ] Implement iOS privacy usage descriptions, authorization status and security-scoped document access (requires native Swift/Xcode app target and NSH bridge)
- [ ] Implement macOS TCC status/request integration through public framework APIs (requires signed app target and entitlement configuration)
- [x] Read-only Windows token-integrity reporting; per-key registry access remains unchecked
- [x] Read-only Linux effective UID, capability-mask and procfs/sysfs readability diagnostics
- [x] Versioned OS diagnostic schema and status vocabulary: granted, denied, restricted, not_required, unsupported, not_checked, error
- [ ] Add Android/iOS/macOS permission integration tests on physical/emulated targets
- [ ] Extend accelerator detection through supported OS APIs/vendor SDKs where available; no mandatory runtime dependencies
- [x] Native-boundary directory-consent regression test proves denied scans do not resolve/read the requested path
- [x] Native collector-gate regression tests prove denied source closures are never invoked
- [ ] Add platform-specific OS-source instrumentation tests

## Milestone 5 — Release engineering
- [ ] Platform-specific CI runners, SDK setup and native application artifact builds
- [ ] Native screenshots and light/dark UI review
- [ ] Installers, package signing and update strategy
- [ ] Threat model, dependency audit and independent security review
- [ ] Release checklist and documented platform support matrix

## Verification notes
- The iOS Rust target cross-check is not an iOS application build and does not provide Swift privacy prompts, security-scoped access or Core ML integration.
- The Android Rust target cross-check compiles native Rust dependencies; it does not validate the SAF bridge on a physical device or emulator.
- macOS TCC authorization must use each framework's public authorization APIs in a signed app target. Reading private TCC databases is not an acceptable substitute.
- Windows token integrity is not proof of access to a specific registry key, service or file. Diagnostics must remain resource-specific and must never elevate.
- Accelerator identity and vendor/driver signatures do not prove runtime availability, utilization, TOPS or memory capacity. Unsupported values remain absent.
- GPU memory telemetry is driver/OS dependent. Linux DRM may expose dedicated VRAM and AMD GTT usage; Windows WMI is capacity-only and may be width-limited; macOS System Profiler is capacity metadata only. Shared/unified memory is not double-counted as dedicated VRAM.
- Foreground lifecycle-aware sampling is not an OS-managed background service.
- Plugin execution remains disabled. Ed25519 signature verification, configured trust-key lookup, revocation checks and a strict capability allow-list are implemented as a policy evaluator, but protected trust-root provisioning, persistent revocation management and platform sandbox enforcement remain pending.
- Release artifacts remain unverified until each target has a native build, signing configuration, install test and artifact-retention workflow.

## Security invariants
- All optional app capabilities default to denied.
- App consent is not represented as an operating-system permission grant.
- Native collection is gated at the Rust boundary; missing or malformed grants are denied.
- Directory scans require an explicit grant on every native call.
- No automatic privilege escalation, process termination, service mutation, startup mutation, firewall mutation or remote telemetry upload.
- Unsupported platform capabilities are reported honestly, never simulated.
