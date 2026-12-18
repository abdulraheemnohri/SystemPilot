import { mount, signal, Text as NativeText, View, Scroll, effect, cleanup, lifecycle, Clipboard, keymap, Storage } from "nsh";
import { Window } from "nsh/desktop";
import { Button as BaseButton, Input } from "nsh/base";
import { SystemInfo } from "systempilot-native";

const LANGUAGE_CODES = ["en", "ur", "ar", "es", "fr"] as const;
type LanguageCode = typeof LANGUAGE_CODES[number];
let activeLanguage: LanguageCode = "en";

const TRANSLATIONS: Record<Exclude<LanguageCode, "en">, Record<string, string>> = {
  ur: {
    "SystemPilot": "سسٹم پائلٹ", "NATIVE CONTROL CENTER": "مقامی سسٹم کنٹرول سینٹر", "WORKSPACE": "ورک اسپیس", "DEVICE": "ڈیوائس", "● Local-only session": "● صرف مقامی سیشن", "↻ Refresh": "↻ ریفریش",
    "Overview": "جائزہ", "Processes": "پروسیسز", "Hardware": "ہارڈویئر", "Storage": "اسٹوریج", "Network": "نیٹ ورک", "History": "ہسٹری", "Services": "سروسز", "Automation": "آٹومیشن", "Security": "سیکیورٹی", "Settings": "ترتیبات",
    "Top processes": "زیادہ استعمال کرنے والے پروسیسز", "View all →": "سب دیکھیں →", "PROCESS": "پروسیس", "PID": "پی آئی ڈی", "CPU": "سی پی یو", "MEMORY": "میموری", "No process details are available on this target.": "اس پلیٹ فارم پر پروسیس کی تفصیلات دستیاب نہیں۔",
    "Capability status": "صلاحیتوں کی صورتحال", "Process termination: Disabled in MVP": "پروسیس ختم کرنا: MVP میں بند", "Service control: Disabled in MVP": "سروس کنٹرول: MVP میں بند", "SystemPilot is read-only by default. Unsupported platform capabilities are never simulated.": "SystemPilot ڈیفالٹ طور پر صرف معلومات پڑھتا ہے۔ غیر معاون صلاحیتوں کی نقل نہیں کی جاتی۔",
    "Process inventory · read only": "پروسیس فہرست · صرف مطالعہ", "Search by process name or PID. Ending processes is intentionally unavailable in this MVP.": "پروسیس نام یا PID سے تلاش کریں۔ اس MVP میں پروسیس ختم کرنے کی سہولت موجود نہیں۔",
    "Sort: CPU": "ترتیب: CPU", "Sort: Memory": "ترتیب: میموری", "Sort: Name": "ترتیب: نام", "Process details": "پروسیس کی تفصیلات", "Clear": "صاف کریں", "Read-only inspection. No process signals or termination controls are exposed.": "صرف مطالعہ۔ پروسیس ختم کرنے یا سگنل بھیجنے کے کنٹرول موجود نہیں۔",
    "No process entries are exposed by this platform.": "یہ پلیٹ فارم پروسیس کی فہرست فراہم نہیں کرتا۔", "No matching processes. Try another name or PID.": "کوئی مماثل پروسیس نہیں ملا۔ دوسرا نام یا PID آزمائیں۔",
    "CPU cores": "CPU کورز", "Per-core telemetry is unavailable on this target.": "اس پلیٹ فارم پر فی کور معلومات دستیاب نہیں۔", "GPU devices · best effort": "GPU ڈیوائسز · دستیابی کے مطابق", "GPU inventory is not exposed by this platform adapter. Utilization is not reported.": "اس پلیٹ فارم پر GPU فہرست دستیاب نہیں۔ استعمال کی شرح رپورٹ نہیں کی جاتی۔",
    "Battery status": "بیٹری کی صورتحال", "Battery telemetry is unavailable on this platform or device.": "اس پلیٹ فارم یا ڈیوائس پر بیٹری کی معلومات دستیاب نہیں۔", "Temperature sensors": "درجہ حرارت سینسرز", "No temperature sensors were exposed by the operating system.": "آپریٹنگ سسٹم نے درجہ حرارت سینسرز فراہم نہیں کیے۔",
    "Mounted volumes": "ماؤنٹ شدہ ڈرائیوز", "Volume inventory is unavailable on this target.": "اس پلیٹ فارم پر ڈرائیوز کی فہرست دستیاب نہیں۔", "Directory usage analyzer · bounded scan": "فولڈر استعمال تجزیہ · محدود اسکین", "Analyze directory": "فولڈر کا تجزیہ کریں",
    "Resource sample history": "وسائل کے نمونوں کی ہسٹری", "Samples": "نمونے", "Window": "مدت", "30 max": "زیادہ سے زیادہ 30", "Resource trends · last 12 samples": "وسائل کا رجحان · آخری 12 نمونے", "Each bar represents one saved sample. Bar height is percentage utilization.": "ہر بار ایک محفوظ نمونہ دکھاتا ہے۔ بار کی اونچائی استعمال کی شرح ہے۔",
    "Memory": "میموری", "Record sample": "نمونہ محفوظ کریں", "Clear history": "ہسٹری صاف کریں", "Export JSON": "JSON برآمد کریں", "Network interfaces": "نیٹ ورک انٹرفیسز", "↓ Received": "↓ موصول", "↑ Transmitted": "↑ ارسال",
    "Network interface counters are unavailable on this target.": "اس پلیٹ فارم پر نیٹ ورک کاؤنٹرز دستیاب نہیں۔", "Socket inventory · read only": "ساکٹ فہرست · صرف مطالعہ", "Kernel-reported TCP/UDP endpoints. Process ownership and packet contents are not collected.": "کرنل کی فراہم کردہ TCP/UDP معلومات۔ پروسیس کی ملکیت اور پیکٹ کا مواد جمع نہیں کیا جاتا۔",
    "Socket inventory is unavailable or not exposed by this platform.": "اس پلیٹ فارم پر ساکٹ فہرست دستیاب نہیں۔", "Installed service units · read only": "انسٹال شدہ سروسز · صرف مطالعہ", "Service inventory unavailable or no unit files found.": "سروس فہرست دستیاب نہیں یا کوئی یونٹ فائل نہیں ملی۔",
    "Startup application entries": "اسٹارٹ اپ ایپلیکیشنز", "Startup entry inventory unavailable or empty.": "اسٹارٹ اپ فہرست دستیاب نہیں یا خالی ہے۔", "Local resource rules": "مقامی وسائل کے قواعد", "CPU utilization ≥ 80%": "CPU استعمال ≥ 80%", "Memory utilization ≥ 85%": "میموری استعمال ≥ 85%", "Storage utilization ≥ 90%": "اسٹوریج استعمال ≥ 90%", "Evaluate now": "ابھی جانچیں",
    "Local activity audit": "مقامی سرگرمی لاگ", "No app activity recorded yet.": "ابھی تک ایپ کی کوئی سرگرمی ریکارڈ نہیں ہوئی۔", "Clear audit history": "سرگرمی لاگ صاف کریں", "Automatic monitoring": "خودکار نگرانی", "Off": "بند", "5 seconds": "5 سیکنڈ", "15 seconds": "15 سیکنڈ", "30 seconds": "30 سیکنڈ", "Refresh now": "ابھی ریفریش کریں",
    "Settings backup": "ترتیبات کا بیک اپ", "Export settings": "ترتیبات برآمد کریں", "Import from clipboard": "کلپ بورڈ سے درآمد کریں", "Navigation language": "نیویگیشن کی زبان", "English": "English", "اردو": "اردو", "Keyboard shortcuts": "کی بورڈ شارٹ کٹس",
    "No mock data · No background telemetry upload · No automatic elevation": "فرضی ڈیٹا نہیں · پس منظر میں ڈیٹا اپ لوڈ نہیں · خودکار ایلیویشن نہیں"
  },
  ar: {
    "SystemPilot": "طيار النظام", "NATIVE CONTROL CENTER": "مركز التحكم الأصلي", "WORKSPACE": "مساحة العمل", "DEVICE": "الجهاز", "● Local-only session": "● جلسة محلية فقط", "↻ Refresh": "↻ تحديث",
    "Overview": "نظرة عامة", "Processes": "العمليات", "Hardware": "الأجهزة", "Storage": "التخزين", "Network": "الشبكة", "History": "السجل", "Services": "الخدمات", "Automation": "الأتمتة", "Security": "الأمان", "Settings": "الإعدادات",
    "Top processes": "أكثر العمليات استهلاكاً", "View all →": "عرض الكل →", "PROCESS": "العملية", "PID": "معرّف العملية", "CPU": "المعالج", "MEMORY": "الذاكرة",
    "Capability status": "حالة الإمكانات", "Process termination: Disabled in MVP": "إنهاء العمليات: معطّل في الإصدار الأولي", "Service control: Disabled in MVP": "التحكم بالخدمات: معطّل في الإصدار الأولي",
    "Process inventory · read only": "قائمة العمليات · للقراءة فقط", "Search by process name or PID. Ending processes is intentionally unavailable in this MVP.": "ابحث باسم العملية أو PID. إنهاء العمليات غير متاح عمداً في هذا الإصدار.",
    "Sort: CPU": "ترتيب: المعالج", "Sort: Memory": "ترتيب: الذاكرة", "Sort: Name": "ترتيب: الاسم", "Process details": "تفاصيل العملية", "Clear": "مسح",
    "CPU cores": "أنوية المعالج", "GPU devices · best effort": "أجهزة GPU · حسب التوفر", "Battery status": "حالة البطارية", "Temperature sensors": "مستشعرات الحرارة",
    "Mounted volumes": "وحدات التخزين المركّبة", "Directory usage analyzer · bounded scan": "محلل استخدام المجلدات · فحص محدود", "Analyze directory": "تحليل المجلد",
    "Resource sample history": "سجل عينات الموارد", "Samples": "العينات", "Window": "الفترة", "30 max": "30 كحد أقصى", "Resource trends · last 12 samples": "اتجاه الموارد · آخر 12 عينة",
    "Memory": "الذاكرة", "Record sample": "تسجيل عينة", "Clear history": "مسح السجل", "Export JSON": "تصدير JSON",
    "Network interfaces": "واجهات الشبكة", "↓ Received": "↓ مستلم", "↑ Transmitted": "↑ مرسل", "Socket inventory · read only": "قائمة المقابس · للقراءة فقط",
    "Installed service units · read only": "وحدات الخدمة المثبتة · للقراءة فقط", "Startup application entries": "تطبيقات بدء التشغيل",
    "Local resource rules": "قواعد الموارد المحلية", "CPU utilization ≥ 80%": "استخدام المعالج ≥ 80%", "Memory utilization ≥ 85%": "استخدام الذاكرة ≥ 85%", "Storage utilization ≥ 90%": "استخدام التخزين ≥ 90%",
    "Evaluate now": "تقييم الآن", "Local activity audit": "سجل النشاط المحلي", "No app activity recorded yet.": "لم يتم تسجيل أي نشاط للتطبيق بعد.", "Clear audit history": "مسح سجل النشاط",
    "Automatic monitoring": "المراقبة التلقائية", "Off": "إيقاف", "5 seconds": "5 ثوانٍ", "15 seconds": "15 ثانية", "30 seconds": "30 ثانية", "Refresh now": "تحديث الآن",
    "Settings backup": "نسخ الإعدادات احتياطياً", "Export settings": "تصدير الإعدادات", "Import from clipboard": "استيراد من الحافظة", "Navigation language": "لغة التنقل", "English": "English", "اردو": "الأردية", "Keyboard shortcuts": "اختصارات لوحة المفاتيح",
    "No mock data · No background telemetry upload · No automatic elevation": "لا بيانات وهمية · لا رفع في الخلفية · لا صلاحيات مرتفعة تلقائياً"
  },
  es: {
    "SystemPilot": "SystemPilot", "NATIVE CONTROL CENTER": "CENTRO DE CONTROL NATIVO", "WORKSPACE": "ESPACIO DE TRABAJO", "DEVICE": "DISPOSITIVO", "● Local-only session": "● Sesión solo local", "↻ Refresh": "↻ Actualizar",
    "Overview": "Resumen", "Processes": "Procesos", "Hardware": "Hardware", "Storage": "Almacenamiento", "Network": "Red", "History": "Historial", "Services": "Servicios", "Automation": "Automatización", "Security": "Seguridad", "Settings": "Configuración",
    "Top processes": "Procesos principales", "View all →": "Ver todos →", "PROCESS": "PROCESO", "PID": "PID", "CPU": "CPU", "MEMORY": "MEMORIA",
    "Capability status": "Estado de capacidades", "Process termination: Disabled in MVP": "Finalización de procesos: desactivada en MVP", "Service control: Disabled in MVP": "Control de servicios: desactivado en MVP",
    "Process inventory · read only": "Lista de procesos · solo lectura", "Search by process name or PID. Ending processes is intentionally unavailable in this MVP.": "Busca por nombre o PID. Finalizar procesos no está disponible en esta versión.",
    "Sort: CPU": "Ordenar: CPU", "Sort: Memory": "Ordenar: memoria", "Sort: Name": "Ordenar: nombre", "Process details": "Detalles del proceso", "Clear": "Limpiar",
    "CPU cores": "Núcleos de CPU", "GPU devices · best effort": "Dispositivos GPU · según disponibilidad", "Battery status": "Estado de batería", "Temperature sensors": "Sensores de temperatura",
    "Mounted volumes": "Volúmenes montados", "Directory usage analyzer · bounded scan": "Analizador de directorios · análisis limitado", "Analyze directory": "Analizar directorio",
    "Resource sample history": "Historial de recursos", "Samples": "Muestras", "Window": "Periodo", "30 max": "Máximo 30", "Resource trends · last 12 samples": "Tendencias · últimas 12 muestras",
    "Memory": "Memoria", "Record sample": "Registrar muestra", "Clear history": "Borrar historial", "Export JSON": "Exportar JSON",
    "Network interfaces": "Interfaces de red", "↓ Received": "↓ Recibido", "↑ Transmitted": "↑ Enviado", "Socket inventory · read only": "Conexiones · solo lectura",
    "Installed service units · read only": "Servicios instalados · solo lectura", "Startup application entries": "Aplicaciones de inicio",
    "Local resource rules": "Reglas de recursos locales", "CPU utilization ≥ 80%": "Uso de CPU ≥ 80%", "Memory utilization ≥ 85%": "Uso de memoria ≥ 85%", "Storage utilization ≥ 90%": "Uso de almacenamiento ≥ 90%",
    "Evaluate now": "Evaluar ahora", "Local activity audit": "Registro de actividad local", "No app activity recorded yet.": "Aún no hay actividad registrada.", "Clear audit history": "Borrar registro",
    "Automatic monitoring": "Supervisión automática", "Off": "Desactivado", "5 seconds": "5 segundos", "15 seconds": "15 segundos", "30 seconds": "30 segundos", "Refresh now": "Actualizar ahora",
    "Settings backup": "Copia de seguridad", "Export settings": "Exportar configuración", "Import from clipboard": "Importar del portapapeles", "Navigation language": "Idioma de navegación", "English": "English", "اردو": "Urdu", "Keyboard shortcuts": "Atajos de teclado",
    "No mock data · No background telemetry upload · No automatic elevation": "Sin datos ficticios · Sin telemetría en segundo plano · Sin elevación automática"
  },
  fr: {
    "SystemPilot": "SystemPilot", "NATIVE CONTROL CENTER": "CENTRE DE CONTRÔLE NATIF", "WORKSPACE": "ESPACE DE TRAVAIL", "DEVICE": "APPAREIL", "● Local-only session": "● Session locale uniquement", "↻ Refresh": "↻ Actualiser",
    "Overview": "Vue d’ensemble", "Processes": "Processus", "Hardware": "Matériel", "Storage": "Stockage", "Network": "Réseau", "History": "Historique", "Services": "Services", "Automation": "Automatisation", "Security": "Sécurité", "Settings": "Paramètres",
    "Top processes": "Processus principaux", "View all →": "Tout voir →", "PROCESS": "PROCESSUS", "PID": "PID", "CPU": "CPU", "MEMORY": "MÉMOIRE",
    "Capability status": "État des fonctionnalités", "Process termination: Disabled in MVP": "Arrêt des processus : désactivé dans le MVP", "Service control: Disabled in MVP": "Contrôle des services : désactivé dans le MVP",
    "Process inventory · read only": "Liste des processus · lecture seule", "Search by process name or PID. Ending processes is intentionally unavailable in this MVP.": "Rechercher par nom ou PID. L’arrêt des processus n’est pas disponible dans cette version.",
    "Sort: CPU": "Trier : CPU", "Sort: Memory": "Trier : mémoire", "Sort: Name": "Trier : nom", "Process details": "Détails du processus", "Clear": "Effacer",
    "CPU cores": "Cœurs CPU", "GPU devices · best effort": "Périphériques GPU · selon disponibilité", "Battery status": "État de la batterie", "Temperature sensors": "Capteurs de température",
    "Mounted volumes": "Volumes montés", "Directory usage analyzer · bounded scan": "Analyseur de dossiers · analyse limitée", "Analyze directory": "Analyser le dossier",
    "Resource sample history": "Historique des ressources", "Samples": "Échantillons", "Window": "Période", "30 max": "30 maximum", "Resource trends · last 12 samples": "Tendances · 12 derniers échantillons",
    "Memory": "Mémoire", "Record sample": "Enregistrer un échantillon", "Clear history": "Effacer l’historique", "Export JSON": "Exporter JSON",
    "Network interfaces": "Interfaces réseau", "↓ Received": "↓ Reçu", "↑ Transmitted": "↑ Envoyé", "Socket inventory · read only": "Connexions · lecture seule",
    "Installed service units · read only": "Services installés · lecture seule", "Startup application entries": "Applications au démarrage",
    "Local resource rules": "Règles locales des ressources", "CPU utilization ≥ 80%": "Utilisation CPU ≥ 80%", "Memory utilization ≥ 85%": "Utilisation mémoire ≥ 85%", "Storage utilization ≥ 90%": "Utilisation stockage ≥ 90%",
    "Evaluate now": "Évaluer maintenant", "Local activity audit": "Journal d’activité local", "No app activity recorded yet.": "Aucune activité enregistrée pour le moment.", "Clear audit history": "Effacer le journal",
    "Automatic monitoring": "Surveillance automatique", "Off": "Désactivé", "5 seconds": "5 secondes", "15 seconds": "15 secondes", "30 seconds": "30 secondes", "Refresh now": "Actualiser maintenant",
    "Settings backup": "Sauvegarde des paramètres", "Export settings": "Exporter les paramètres", "Import from clipboard": "Importer depuis le presse-papiers", "Navigation language": "Langue de navigation", "English": "English", "اردو": "Ourdou", "Keyboard shortcuts": "Raccourcis clavier",
    "No mock data · No background telemetry upload · No automatic elevation": "Aucune donnée fictive · Aucun envoi en arrière-plan · Aucune élévation automatique"
  }
};

function localizedValue(value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    const translated = activeLanguage === "en" ? trimmed : TRANSLATIONS[activeLanguage][trimmed] || trimmed;
    return value === trimmed ? translated : value.replace(trimmed, translated);
  }
  if (Array.isArray(value)) return value.map(localizedValue);
  return value;
}

function Text(props: any) { return <NativeText {...props}>{localizedValue(props.children)}</NativeText>; }


type ProcessRow = {
  pid: number;
  name: string;
  cpu_percent: number;
  memory_bytes: number;
  status: string;
};

type CpuCore = { index: number; name: string; usage_percent: number; frequency_mhz: number };
type DiskRow = { name: string; mount_point: string; file_system: string; total_bytes: number; available_bytes: number; used_bytes: number };
type NetworkRow = { name: string; received_total_bytes: number; transmitted_total_bytes: number };
type SensorRow = { label: string; temperature_celsius: number | null; max_temperature_celsius: number | null };
type BatteryRow = { name: string; capacity_percent: number | null; status: string };
type GpuRow = { name: string; vendor_id: string; device_id: string; vram_bytes: number | null };
type ConnectionRow = { protocol: string; local_address: string; remote_address: string; state: string };
type ServiceRow = { name: string; source: string; state: string };
type StartupRow = { name: string; source: string; enabled: boolean };
type DirectoryReport = { supported: boolean; path: string; total_bytes: number; file_count: number; directory_count: number; truncated: boolean; error?: string };

type ResourceSample = {
  time: string;
  cpu_percent: number;
  memory_percent: number;
  storage_percent: number;
};

type Snapshot = {
  platform: string;
  hostname: string;
  uptime_seconds: number;
  cpu_percent: number;
  memory_total_bytes: number;
  memory_used_bytes: number;
  storage_total_bytes: number;
  storage_used_bytes: number;
  cpu_cores: CpuCore[];
  disks: DiskRow[];
  network_interfaces: NetworkRow[];
  temperature_sensors: SensorRow[];
  batteries: BatteryRow[];
  gpu_devices: GpuRow[];
  network_connections: ConnectionRow[];
  services: ServiceRow[];
  startup_entries: StartupRow[];
  processes: ProcessRow[];
  permission_diagnostics: { schema?: string; platform?: string; account?: Record<string, unknown>; checks?: Record<string, { status?: string; detail?: string }>; limitations?: string[] };
  capabilities: {
    system_metrics: boolean;
    process_inventory: boolean;
    process_termination: boolean;
    service_control: boolean;
    cpu_core_inventory: boolean;
    disk_inventory: boolean;
    network_inventory: boolean;
    temperature_sensors: boolean;
    battery_inventory: boolean;
    gpu_inventory: boolean;
    network_connection_inventory: boolean;
    service_inventory: boolean;
    startup_inventory: boolean;
  };
};

function readSnapshot(grants: PermissionMap): Snapshot {
  try {
    return JSON.parse(SystemInfo.snapshotWithPermissions(JSON.stringify(grants))) as Snapshot;
  } catch {
    return {
      platform: "unknown",
      hostname: "unavailable",
      uptime_seconds: 0,
      cpu_percent: 0,
      memory_total_bytes: 0,
      memory_used_bytes: 0,
      storage_total_bytes: 0,
      storage_used_bytes: 0,
      cpu_cores: [],
      disks: [],
      network_interfaces: [],
      temperature_sensors: [],
      batteries: [],
      gpu_devices: [],
      network_connections: [],
      services: [],
      startup_entries: [],
      processes: [],
      permission_diagnostics: { schema: "systempilot.permission-diagnostics.v1", platform: "unknown", checks: { host_permissions: { status: "error", detail: "Native diagnostics unavailable" } } },
      capabilities: { system_metrics: false, process_inventory: false, process_termination: false, service_control: false, cpu_core_inventory: false, disk_inventory: false, network_inventory: false, temperature_sensors: false, battery_inventory: false, gpu_inventory: false, network_connection_inventory: false, service_inventory: false, startup_inventory: false }
    };
  }
}


type PermissionId = "system_metrics" | "process_inventory" | "cpu_core_inventory" | "disk_inventory" | "network_inventory" | "network_connection_inventory" | "temperature_sensors" | "battery_inventory" | "gpu_inventory" | "service_inventory" | "startup_inventory" | "directory_analysis" | "local_history" | "automatic_monitoring" | "automation_rules" | "clipboard_export";
type PermissionMap = Record<PermissionId, boolean>;
const PERMISSION_DEFINITIONS: { id: PermissionId; label: string; description: string }[] = [
  { id: "system_metrics", label: "System metrics", description: "CPU, memory, hostname and uptime" },
  { id: "process_inventory", label: "Process inventory", description: "Read-only process names, IDs and resource use" },
  { id: "cpu_core_inventory", label: "CPU core details", description: "Per-core load and frequency" },
  { id: "disk_inventory", label: "Storage inventory", description: "Mounted volumes and capacity" },
  { id: "network_inventory", label: "Network interface details", description: "Interface names and cumulative byte counters" },
  { id: "network_connection_inventory", label: "Network connections", description: "Read-only TCP/UDP endpoint metadata" },
  { id: "temperature_sensors", label: "Temperature sensors", description: "OS-exposed thermal sensor readings" },
  { id: "battery_inventory", label: "Battery details", description: "Battery capacity and status" },
  { id: "gpu_inventory", label: "GPU inventory", description: "GPU identity and exposed VRAM metadata" },
  { id: "service_inventory", label: "Service inventory", description: "Read-only service metadata and state" },
  { id: "startup_inventory", label: "Startup inventory", description: "Read-only startup entry metadata" },
  { id: "directory_analysis", label: "Directory analysis", description: "User-selected bounded directory scan" },
  { id: "local_history", label: "Local history", description: "Persist resource samples on this device" },
  { id: "automatic_monitoring", label: "Automatic monitoring", description: "Periodic foreground refreshes" },
  { id: "automation_rules", label: "Local automation rules", description: "Evaluate local resource thresholds" },
  { id: "clipboard_export", label: "Clipboard export/import", description: "Explicit user-triggered settings/history transfer" }
];
const DEFAULT_PERMISSIONS: PermissionMap = {
  system_metrics: false,
  process_inventory: false,
  cpu_core_inventory: false,
  disk_inventory: false,
  network_inventory: false,
  network_connection_inventory: false,
  temperature_sensors: false,
  battery_inventory: false,
  gpu_inventory: false,
  service_inventory: false,
  startup_inventory: false,
  directory_analysis: false,
  local_history: false,
  automatic_monitoring: false,
  automation_rules: false,
  clipboard_export: false
};
function applyPermissionPreferences(value: Snapshot, permissions: PermissionMap): Snapshot {
  const next = { ...value };
  if (!permissions.system_metrics) { next.hostname = "permission not granted"; next.uptime_seconds = 0; next.cpu_percent = 0; next.memory_total_bytes = 0; next.memory_used_bytes = 0; }
  if (!permissions.process_inventory) next.processes = [];
  if (!permissions.cpu_core_inventory) next.cpu_cores = [];
  if (!permissions.disk_inventory) next.disks = [];
  if (!permissions.network_inventory) next.network_interfaces = [];
  if (!permissions.network_connection_inventory) next.network_connections = [];
  if (!permissions.temperature_sensors) next.temperature_sensors = [];
  if (!permissions.battery_inventory) next.batteries = [];
  if (!permissions.gpu_inventory) next.gpu_devices = [];
  if (!permissions.service_inventory) next.services = [];
  if (!permissions.startup_inventory) next.startup_entries = [];
  return next;
}

function bytes(value: number): string {
  if (!value) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
  return amount.toFixed(1) + " " + units[unit];
}

function percent(used: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, used / total * 100)) : 0;
}

function duration(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days + "d " + hours + "h " + minutes + "m";
}

function MetricCard(props: { title: string; value: string; detail: string; amount: number }) {
  const glyph = props.title === "CPU LOAD" ? "◉" : props.title === "MEMORY" ? "▥" : "▣";
  const safeAmount = Math.max(0, Math.min(100, props.amount));
  return (
    <View class="flex-1 rounded-2xl border border-border bg-card p-4" style={{ gap: 11, minWidth: 145 }}>
      <View class="flex-row items-center justify-between">
        <Text class="text-xs font-semibold tracking-wider text-muted-foreground">{props.title}</Text>
        <View class="h-8 w-8 items-center justify-center rounded-lg bg-primary/10"><Text class="font-semibold text-primary">{glyph}</Text></View>
      </View>
      <Text class="text-2xl font-bold tracking-tight text-foreground">{props.value}</Text>
      <View class="h-1.5 overflow-hidden rounded-full bg-muted">
        <View class="h-1.5 rounded-full bg-primary" style={{ width: `${safeAmount}%` as `${number}%` }} />
      </View>
      <View class="flex-row items-center justify-between" style={{ gap: 5 }}>
        <Text class="flex-1 text-xs text-muted-foreground">{props.detail}</Text>
        <Text class="text-xs font-semibold text-primary">{safeAmount.toFixed(0)}%</Text>
      </View>
    </View>
  );
}

const NAV_GLYPHS: Record<string, string> = {
  Overview: "◫", Processes: "▤", Hardware: "▦", Storage: "▣", Network: "⌁",
  History: "◷", Services: "⚙", Automation: "⌘", Security: "◇", Settings: "☷"
};

function NavItem(props: { title: string; active: boolean; onPress: () => void }) {
  const glyph = NAV_GLYPHS[props.title] || "·";
  return (
    <BaseButton onPress={props.onPress} class={props.active ? "w-full rounded-xl border border-primary/20 bg-primary/10 px-3 py-3 text-left" : "w-full rounded-xl px-3 py-3 text-left"}>
      <View class="flex-row items-center gap-3">
        <View class={props.active ? "h-8 w-8 items-center justify-center rounded-lg bg-primary" : "h-8 w-8 items-center justify-center rounded-lg bg-muted"}>
          <Text class={props.active ? "font-semibold text-primary-foreground" : "font-semibold text-muted-foreground"}>{glyph}</Text>
        </View>
        <Text class={props.active ? "font-semibold text-primary" : "text-foreground"}>{props.title}</Text>
        {props.active ? <View class="ml-auto h-1.5 w-1.5 rounded-full bg-primary" /> : null}
      </View>
    </BaseButton>
  );
}

function MobileNavItem(props: { title: string; active: boolean; onPress: () => void }) {
  const glyph = NAV_GLYPHS[props.title] || "·";
  return (
    <BaseButton onPress={props.onPress} class={props.active ? "w-1/3 rounded-xl border border-primary/20 bg-primary/10 px-2 py-2 text-center" : "w-1/3 rounded-xl px-2 py-2 text-center"}>
      <View class="items-center" style={{ gap: 3 }}>
        <Text class={props.active ? "font-semibold text-primary" : "text-muted-foreground"}>{glyph}</Text>
        <Text class={props.active ? "text-xs font-semibold text-primary" : "text-xs text-foreground"}>{props.title}</Text>
      </View>
    </BaseButton>
  );
}

function toResourceSample(value: Snapshot): ResourceSample {
  return {
    time: new Date().toLocaleTimeString(),
    cpu_percent: Math.min(100, Math.max(0, value.cpu_percent)),
    memory_percent: percent(value.memory_used_bytes, value.memory_total_bytes),
    storage_percent: percent(value.storage_used_bytes, value.storage_total_bytes)
  };
}

function HistoryBar(props: { label: string; value: number }) {
  return (
    <View style={{ gap: 5 }}>
      <View class="flex-row items-center justify-between">
        <Text class="text-xs text-muted-foreground">{props.label}</Text>
        <Text class="text-xs font-semibold text-foreground">{props.value.toFixed(1)}%</Text>
      </View>
      <View class="h-2 overflow-hidden rounded-full bg-muted">
        <View class="h-2 rounded-full bg-primary" style={{ width: `${props.value}%` as `${number}%` }} />
      </View>
    </View>
  );
}

function App() {
  const permissions = signal<PermissionMap>({ ...DEFAULT_PERMISSIONS });
  const initialSnapshot = applyPermissionPreferences(readSnapshot(permissions()), permissions());
  const snapshot = signal(initialSnapshot);
  const history = signal(permissions().local_history ? [toResourceSample(initialSnapshot)] : []);
  const historyReady = signal(false);
  const historyStatus = signal("Loading saved history…");
  const exportStatus = signal("");
  const auditLog = signal<string[]>([]);
  const directoryPath = signal("");
  const directoryReport = signal<DirectoryReport | null>(null);
  const directoryStatus = signal("Choose a directory path and run a bounded scan.");
  const automationEnabled = signal(false);
  const automationStatus = signal("Local threshold rules are off.");
  const lastAutomationFingerprint = signal("");
  const uiLanguage = signal<LanguageCode>("en");
  activeLanguage = uiLanguage();
  const page = signal("Overview");
  const permissionsReady = Storage.getItem("systempilot.permissions.v1").then((stored) => { try { const parsed = stored ? JSON.parse(stored) as Record<string, unknown> : {}; const next = { ...DEFAULT_PERMISSIONS }; for (const definition of PERMISSION_DEFINITIONS) if (typeof parsed[definition.id] === "boolean") next[definition.id] = parsed[definition.id] as boolean; permissions.set(next); const current = applyPermissionPreferences(readSnapshot(next), next); snapshot.set(current); if (next.local_history) history.set([toResourceSample(current)]); else history.set([]); } catch { permissions.set({ ...DEFAULT_PERMISSIONS }); } }).catch(() => { permissions.set({ ...DEFAULT_PERMISSIONS }); });
  Storage.getItem("systempilot.resource-history.v1").then(async (stored) => {
    await permissionsReady;
    try {
      const parsed = stored ? JSON.parse(stored) as ResourceSample[] : [];
      const safe = Array.isArray(parsed) ? parsed.filter((sample) =>
        sample && typeof sample.time === "string" &&
        Number.isFinite(sample.cpu_percent) &&
        Number.isFinite(sample.memory_percent) &&
        Number.isFinite(sample.storage_percent)
      ).slice(-30) : [];
      const permitted = permissions().local_history;
      history.set(permitted ? (safe.length ? safe : [toResourceSample(snapshot())]) : []);
      historyStatus.set(!permitted ? "Local history permission is disabled" : safe.length ? "History restored from this device" : "No saved samples yet");
    } catch {
      const permitted = permissions().local_history;
      history.set(permitted ? [toResourceSample(snapshot())] : []);
      historyStatus.set(!permitted ? "Local history permission is disabled" : "Saved history could not be read");
    }
    historyReady.set(true);
  }).catch(() => {
    historyStatus.set("Device storage unavailable — session-only mode");
    historyReady.set(true);
  });
  Storage.getItem("systempilot.audit.v1").then((stored) => { try { const parsed = stored ? JSON.parse(stored) as string[] : []; if (Array.isArray(parsed)) auditLog.set(parsed.filter((x) => typeof x === "string").slice(0, 100)); } catch {} }).catch(() => {});
  Storage.getItem("systempilot.automation.enabled.v1").then((stored) => automationEnabled.set(stored === "true")).catch(() => {});
  Storage.getItem("systempilot.ui-language.v1").then((stored) => { if (LANGUAGE_CODES.includes(stored as LanguageCode)) { activeLanguage = stored as LanguageCode; uiLanguage.set(activeLanguage); } }).catch(() => {});
  const recordAudit = (message: string) => { const next = [(new Date()).toLocaleString() + " · " + message, ...auditLog()].slice(0, 100); auditLog.set(next); Storage.setItem("systempilot.audit.v1", JSON.stringify(next)).catch(() => {}); };
  const selectedPid = signal<number | null>(null);
  const processQuery = signal("");
  const processSort = signal("cpu");
  const visibleProcesses = () => {
    const query = processQuery().trim().toLowerCase();
    return snapshot().processes
      .filter((item) => !query || item.name.toLowerCase().includes(query) || String(item.pid).includes(query))
      .slice()
      .sort((a, b) => processSort() === "memory" ? b.memory_bytes - a.memory_bytes : processSort() === "name" ? a.name.localeCompare(b.name) : b.cpu_percent - a.cpu_percent);
  };
  const selectedProcess = () => snapshot().processes.find((item) => item.pid === selectedPid());
  const evaluateAutomation = (value: Snapshot) => {
    if (!automationEnabled()) { automationStatus.set("Local threshold rules are off."); lastAutomationFingerprint.set(""); return; }
    const warnings: string[] = [];
    if (value.cpu_percent >= 80) warnings.push("CPU ≥ 80%");
    if (percent(value.memory_used_bytes, value.memory_total_bytes) >= 85) warnings.push("Memory ≥ 85%");
    if (percent(value.storage_used_bytes, value.storage_total_bytes) >= 90) warnings.push("Storage ≥ 90%");
    const fingerprint = warnings.join(" · ");
    automationStatus.set(fingerprint ? "Threshold alert: " + fingerprint : "All monitored resources are below alert thresholds.");
    if (fingerprint && fingerprint !== lastAutomationFingerprint()) recordAudit("Automation alert: " + fingerprint);
    lastAutomationFingerprint.set(fingerprint);
  };
  const setAutomation = (enabled: boolean) => { if (enabled && !permissions().automation_rules) { automationStatus.set("Grant Local automation rules permission in Settings first."); return; } automationEnabled.set(enabled); Storage.setItem("systempilot.automation.enabled.v1", String(enabled)).catch(() => {}); lastAutomationFingerprint.set(""); automationStatus.set(enabled ? "Rules enabled; evaluated on each refresh." : "Local threshold rules are off."); recordAudit("Automation rules " + (enabled ? "enabled" : "disabled")); if (enabled) evaluateAutomation(snapshot()); };
  const scanDirectory = () => {
    if (!permissions().directory_analysis) { directoryStatus.set("Grant Directory analysis permission in Settings first."); return; }
    const path = directoryPath().trim();
    if (!path) { directoryStatus.set("Enter an absolute directory path first."); return; }
    try { const result = JSON.parse(SystemInfo.directoryUsage(path, permissions().directory_analysis)) as DirectoryReport; directoryReport.set(result); directoryStatus.set(result.error ? result.error : result.supported ? (result.truncated ? "Scan reached its safety limit; totals are partial." : "Directory scan completed.") : "Directory analysis is not supported on this platform."); recordAudit("Directory scan: " + path + (result.error ? " (error)" : "")); }
    catch { directoryReport.set(null); directoryStatus.set("Directory scan failed; check the path and permissions."); }
  };
  const setPermission = (id: PermissionId, enabled: boolean) => { const next = { ...permissions(), [id]: enabled }; permissions.set(next); Storage.setItem("systempilot.permissions.v1", JSON.stringify(next)).catch(() => {}); const filtered = applyPermissionPreferences(readSnapshot(next), next); snapshot.set(filtered); recordAudit("Permission " + id + " " + (enabled ? "granted" : "revoked")); if (id === "local_history" && !enabled) { history.set([]); historyStatus.set("Local history permission is disabled"); Storage.setItem("systempilot.resource-history.v1", "[]").catch(() => {}); } if (id === "local_history" && enabled) { history.set([toResourceSample(filtered)]); historyStatus.set("Local history permission granted"); } if (id === "automatic_monitoring" && !enabled) setAutoRefresh(0); if (id === "automation_rules" && !enabled) setAutomation(false); };
  const refresh = () => {
    const next = applyPermissionPreferences(readSnapshot(permissions()), permissions());
    evaluateAutomation(next);
    snapshot.set(next);
    if (historyReady()) {
      if (!permissions().local_history) return;
      const updated = [...history(), toResourceSample(next)].slice(-30);
      history.set(updated);
      Storage.setItem("systempilot.resource-history.v1", JSON.stringify(updated)).then(() => {
        historyStatus.set("Saved on this device");
      }).catch(() => {
        historyStatus.set("Could not save history — using session memory");
      });
    }
  };
  const exportHistory = async () => {
    if (!permissions().clipboard_export) { exportStatus.set("Clipboard permission is disabled in Settings"); return; }
    if (!permissions().local_history) { exportStatus.set("Grant Local history permission before exporting history"); return; }
    try { await Clipboard.writeText(JSON.stringify({ schema: "systempilot.history.v1", exported_at: new Date().toISOString(), samples: history() }, null, 2)); exportStatus.set("History JSON copied to clipboard"); recordAudit("Resource history exported to clipboard"); }
    catch { exportStatus.set("Clipboard access denied or unavailable"); }
  };
  const exportSettings = async () => {
    if (!permissions().clipboard_export) { exportStatus.set("Clipboard permission is disabled in Settings"); return; }
    try { await Clipboard.writeText(JSON.stringify({ schema: "systempilot.settings.v1", auto_refresh_seconds: autoRefreshSeconds(), automation_enabled: automationEnabled(), ui_language: uiLanguage(), permissions: permissions() }, null, 2)); exportStatus.set("Settings JSON copied to clipboard"); recordAudit("Settings exported to clipboard"); }
    catch { exportStatus.set("Clipboard access denied or unavailable"); }
  };
  const importSettings = async () => {
    if (!permissions().clipboard_export) { exportStatus.set("Clipboard permission is disabled in Settings"); return; }
    try {
      const raw = await Clipboard.readText();
      const parsed = JSON.parse(raw) as { schema?: string; auto_refresh_seconds?: number; automation_enabled?: boolean; ui_language?: string; permissions?: Record<string, unknown> };
      if (parsed.schema !== "systempilot.settings.v1" || ![0, 5, 15, 30].includes(Number(parsed.auto_refresh_seconds)) || (parsed.ui_language !== undefined && !LANGUAGE_CODES.includes(parsed.ui_language as LanguageCode)) || (parsed.automation_enabled !== undefined && typeof parsed.automation_enabled !== "boolean")) { exportStatus.set("Clipboard does not contain valid SystemPilot settings"); return; }
      if (parsed.permissions && typeof parsed.permissions === "object") { const imported = { ...DEFAULT_PERMISSIONS }; for (const definition of PERMISSION_DEFINITIONS) if (typeof parsed.permissions[definition.id] === "boolean") imported[definition.id] = parsed.permissions[definition.id] as boolean; permissions.set(imported); Storage.setItem("systempilot.permissions.v1", JSON.stringify(imported)).catch(() => {}); const current = applyPermissionPreferences(readSnapshot(imported), imported); snapshot.set(current); if (!imported.local_history) { history.set([]); historyStatus.set("Local history permission is disabled"); Storage.setItem("systempilot.resource-history.v1", "[]").catch(() => {}); } else { history.set([toResourceSample(current)]); historyStatus.set("Local history permission granted"); } if (!imported.automatic_monitoring) setAutoRefresh(0); if (!imported.automation_rules) setAutomation(false); }
      setAutoRefresh(Number(parsed.auto_refresh_seconds));
      if (typeof parsed.automation_enabled === "boolean") setAutomation(parsed.automation_enabled);
      if (parsed.ui_language) { activeLanguage = parsed.ui_language as LanguageCode; uiLanguage.set(activeLanguage); Storage.setItem("systempilot.ui-language.v1", activeLanguage).catch(() => {}); }
      exportStatus.set("Settings imported and saved on this device"); recordAudit("Settings imported from clipboard");
    } catch { exportStatus.set("Could not read valid settings from clipboard"); }
  };
  const clearHistory = () => {
    const empty: ResourceSample[] = [];
    history.set(empty);
    recordAudit("Resource history cleared");
    Storage.setItem("systempilot.resource-history.v1", JSON.stringify(empty)).then(() => {
      historyStatus.set("History cleared on this device");
    }).catch(() => {
      historyStatus.set("History cleared for this session; device storage could not be updated");
    });
  };
  const autoRefreshSeconds = signal(0);
  const setAutoRefresh = (seconds: number) => {
    const safeSeconds = [0, 5, 15, 30].includes(seconds) ? seconds : 0;
    const allowed = safeSeconds === 0 || permissions().automatic_monitoring;
    autoRefreshSeconds.set(allowed ? safeSeconds : 0);
    Storage.setItem("systempilot.auto-refresh-seconds.v1", String(allowed ? safeSeconds : 0)).catch(() => {});
    recordAudit("Automatic monitoring interval set to " + (allowed ? safeSeconds : 0) + " seconds");
  };
  effect(() => {
    const seconds = autoRefreshSeconds();
    const appState = lifecycle();
    if (seconds <= 0 || appState === "background") return;
    const timer = setInterval(() => refresh(), seconds * 1000);
    cleanup(() => clearInterval(timer));
  });
  Storage.getItem("systempilot.auto-refresh-seconds.v1").then((stored) => {
    const saved = Number(stored);
    if ([5, 15, 30].includes(saved) && permissions().automatic_monitoring) setAutoRefresh(saved);
  }).catch(() => {});
  const pages = ["Overview", "Processes", "Hardware", "Storage", "Network", "History", "Services", "Automation", "Security", "Settings"];
  const pageLabel = (name: string) => String(localizedValue(name));
  const disposeShortcuts = keymap.bind({ "mod+r": () => refresh(), "mod+1": () => page.set("Overview"), "mod+2": () => page.set("Processes"), "mod+3": () => page.set("Hardware"), "mod+4": () => page.set("Storage"), "mod+5": () => page.set("Network"), "mod+6": () => page.set("History"), "mod+7": () => page.set("Services"), "mod+8": () => page.set("Automation"), "mod+9": () => page.set("Security"), "mod+0": () => page.set("Settings") }, { when: "notEditing" });
  cleanup(() => disposeShortcuts());
  const mem = () => percent(snapshot().memory_used_bytes, snapshot().memory_total_bytes);
  const disk = () => percent(snapshot().storage_used_bytes, snapshot().storage_total_bytes);

  return (
    <View class="flex-1 bg-background" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <View class="flex-1 flex-col md:flex-row" style={{ gap: 0 }}>
        <View class="hidden border-r border-border bg-card p-3 md:flex" style={{ width: 248, gap: 10 }}>
          <View class="flex-row items-center gap-3 px-2 py-4">
            <View class="h-11 w-11 items-center justify-center rounded-2xl bg-primary">
              <Text class="text-lg font-bold text-primary-foreground">SP</Text>
            </View>
            <View style={{ gap: 2 }}>
              <Text class="text-base font-bold tracking-tight text-foreground">SystemPilot</Text>
              <Text class="text-xs font-semibold tracking-widest text-muted-foreground">SYSTEM CONSOLE</Text>
            </View>
          </View>
          <View class="px-2 pb-1"><Text class="text-xs font-bold tracking-widest text-muted-foreground">WORKSPACE</Text></View>
          <Each of={pages}>{(item) => <NavItem title={pageLabel(item())} active={page() === item()} onPress={() => page.set(item())} />}</Each>
          <View class="mt-auto rounded-2xl border border-border bg-background p-3" style={{ gap: 7 }}>
            <View class="flex-row items-center gap-2">
              <View class="h-2 w-2 rounded-full bg-green-500" />
              <Text class="text-xs font-semibold text-green-500">LOCAL SESSION</Text>
            </View>
            <Text class="text-sm font-semibold text-foreground" numberOfLines={1}>{snapshot().hostname}</Text>
            <Text class="text-xs text-muted-foreground">{snapshot().platform} · Read-only mode</Text>
          </View>
        </View>

        <View class="flex-row flex-wrap gap-1 border-b border-border p-2 md:hidden">
          <Each of={pages}>{(item) => <MobileNavItem title={pageLabel(item())} active={page() === item()} onPress={() => page.set(item())} />}</Each>
        </View>

        <View class="flex-1" style={{ minWidth: 0 }}>
          <View class="flex-row items-center justify-between border-b border-border bg-card/70 px-5 py-4" style={{ gap: 12 }}>
            <View style={{ gap: 4, flex: 1 }}>
              <Text class="text-xl font-bold tracking-tight text-foreground">{pageLabel(page())}</Text>
              <Text class="text-xs text-muted-foreground">{snapshot().hostname} · Uptime {duration(snapshot().uptime_seconds)}</Text>
            </View>
            <View class="flex-row items-center gap-2">
              <View class="hidden rounded-full border border-green-500/20 bg-green-500/10 px-3 py-2 sm:flex-row sm:items-center" style={{ gap: 6 }}>
                <View class="h-1.5 w-1.5 rounded-full bg-green-500" />
                <Text class="text-xs font-semibold text-green-500">LOCAL ONLY</Text>
              </View>
              <BaseButton onPress={refresh} class="rounded-xl bg-primary px-4 py-2">
                <Text class="font-semibold text-primary-foreground">↻ Refresh</Text>
              </BaseButton>
            </View>
          </View>

          <Scroll contentStyle={{ padding: 20, gap: 16 }}>
            {page() === "Overview" ? (
              <>
                <View class="overflow-hidden rounded-3xl border border-primary/20 bg-card p-5" style={{ gap: 14 }}>
                  <View class="flex-row items-center justify-between" style={{ gap: 10 }}>
                    <View style={{ gap: 5, flex: 1 }}>
                      <Text class="text-xs font-bold tracking-widest text-primary">SYSTEM OVERVIEW</Text>
                      <Text class="text-2xl font-bold tracking-tight text-foreground">Your device, at a glance.</Text>
                      <Text class="text-sm text-muted-foreground">A live, local snapshot of system health and resource usage.</Text>
                    </View>
                    <View class="h-12 w-12 items-center justify-center rounded-2xl bg-primary/10"><Text class="text-xl font-bold text-primary">◈</Text></View>
                  </View>
                  <View class="flex-row flex-wrap items-center gap-2">
                    <View class="rounded-full border border-green-500/20 bg-green-500/10 px-3 py-1.5"><Text class="text-xs font-semibold text-green-500">● READ-ONLY</Text></View>
                    <View class="rounded-full border border-border bg-background px-3 py-1.5"><Text class="text-xs font-semibold text-muted-foreground">{snapshot().platform.toUpperCase()}</Text></View>
                    <View class="rounded-full border border-border bg-background px-3 py-1.5"><Text class="text-xs font-semibold text-muted-foreground">{PERMISSION_DEFINITIONS.filter((item) => permissions()[item.id]).length}/16 PERMISSIONS</Text></View>
                  </View>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                  <MetricCard title="CPU LOAD" value={snapshot().cpu_percent.toFixed(1) + "%"} detail="Current aggregate utilization" amount={snapshot().cpu_percent} />
                  <MetricCard title="MEMORY" value={bytes(snapshot().memory_used_bytes)} detail={bytes(snapshot().memory_total_bytes) + " total · " + mem().toFixed(0) + "% used"} amount={mem()} />
                  <MetricCard title="STORAGE" value={bytes(snapshot().storage_used_bytes)} detail={bytes(snapshot().storage_total_bytes) + " total · " + disk().toFixed(0) + "% used"} amount={disk()} />
                </View>
                <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                  <View class="flex-row items-center justify-between">
                    <Text class="font-semibold text-foreground">Top processes</Text>
                    <BaseButton onPress={() => page.set("Processes")} class="rounded-lg px-3 py-2"><Text class="text-sm text-primary">View all →</Text></BaseButton>
                  </View>
                  <View class="flex-row border-b border-border pb-2">
                    <Text class="flex-1 text-xs text-muted-foreground">PROCESS</Text>
                    <Text class="w-16 text-xs text-muted-foreground">PID</Text>
                    <Text class="w-16 text-xs text-muted-foreground">CPU</Text>
                    <Text class="w-20 text-xs text-muted-foreground">MEMORY</Text>
                  </View>
                  <Each of={snapshot().processes.slice(0, 6)}>{(proc) => (
                    <View class="flex-row items-center border-b border-border py-2">
                      <Text class="flex-1 text-sm text-foreground">{proc().name}</Text>
                      <Text class="w-16 text-xs text-muted-foreground">{proc().pid}</Text>
                      <Text class="w-16 text-xs text-foreground">{proc().cpu_percent.toFixed(1)}%</Text>
                      <Text class="w-20 text-xs text-muted-foreground">{bytes(proc().memory_bytes)}</Text>
                    </View>
                  )}</Each>
                  {snapshot().processes.length === 0 ? <Text class="text-sm text-muted-foreground">No process details are available on this target.</Text> : null}
                </View>
                <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 8 }}>
                  <Text class="font-semibold text-foreground">Capability status</Text>
                  <Text class="text-sm text-muted-foreground">System metrics: {snapshot().capabilities.system_metrics ? "Available" : "Unavailable"}</Text>
                  <Text class="text-sm text-muted-foreground">Process inventory: {snapshot().capabilities.process_inventory ? "Available" : "Unavailable"}</Text>
                  <Text class="text-sm text-muted-foreground">Process termination: Disabled in MVP</Text>
                  <Text class="text-sm text-muted-foreground">Service control: Disabled in MVP</Text>
                  <Text class="text-xs text-muted-foreground">SystemPilot is read-only by default. Unsupported platform capabilities are never simulated.</Text>
                </View>
              </>
            ) : page() === "Processes" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Process inventory · read only</Text>
                <Text class="text-xs text-muted-foreground">Search by process name or PID. Ending processes is intentionally unavailable in this MVP.</Text>
                <Input value={processQuery()} onChange={({ value }) => processQuery.set(value)} placeholder="Search processes or PID…" accessibilityLabel="Search processes by name or PID" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 12, padding: 12 }} />
                <View class="flex-row flex-wrap gap-2">
                  <BaseButton onPress={() => processSort.set("cpu")} class={processSort() === "cpu" ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}><Text class={processSort() === "cpu" ? "text-primary-foreground text-xs" : "text-foreground text-xs"}>Sort: CPU</Text></BaseButton>
                  <BaseButton onPress={() => processSort.set("memory")} class={processSort() === "memory" ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}><Text class={processSort() === "memory" ? "text-primary-foreground text-xs" : "text-foreground text-xs"}>Sort: Memory</Text></BaseButton>
                  <BaseButton onPress={() => processSort.set("name")} class={processSort() === "name" ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}><Text class={processSort() === "name" ? "text-primary-foreground text-xs" : "text-foreground text-xs"}>Sort: Name</Text></BaseButton>
                </View>
                <Text class="text-xs text-muted-foreground">Showing {visibleProcesses().length} of {snapshot().processes.length} processes</Text>
                <Each of={visibleProcesses()}>{(proc) => (
                  <BaseButton onPress={() => selectedPid.set(proc().pid)} class="w-full rounded-lg border-b border-border py-3 text-left">
                    <View class="flex-row items-center">
                      <View class="flex-1" style={{ gap: 3 }}>
                        <Text class="text-sm font-semibold text-foreground">{proc().name}</Text>
                        <Text class="text-xs text-muted-foreground">PID {proc().pid} · {proc().status}</Text>
                      </View>
                      <View style={{ width: 72, gap: 3 }}>
                        <Text class="text-xs text-foreground">{proc().cpu_percent.toFixed(1)}% CPU</Text>
                        <Text class="text-xs text-muted-foreground">{bytes(proc().memory_bytes)}</Text>
                      </View>
                    </View>
                  </BaseButton>
                )}</Each>
                {selectedProcess() ? (
                  <View class="rounded-xl border border-border bg-muted p-4" style={{ gap: 8 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="font-semibold text-foreground">Process details</Text>
                      <BaseButton onPress={() => selectedPid.set(null)} class="rounded-lg px-2 py-1">
                        <Text class="text-xs text-primary">Clear</Text>
                      </BaseButton>
                    </View>
                    <Text class="text-sm text-foreground">{selectedProcess()!.name}</Text>
                    <Text class="text-xs text-muted-foreground">PID: {selectedProcess()!.pid}</Text>
                    <Text class="text-xs text-muted-foreground">State: {selectedProcess()!.status}</Text>
                    <Text class="text-xs text-muted-foreground">CPU usage: {selectedProcess()!.cpu_percent.toFixed(2)}%</Text>
                    <Text class="text-xs text-muted-foreground">Memory: {bytes(selectedProcess()!.memory_bytes)}</Text>
                    <Text class="text-xs text-muted-foreground">Read-only inspection. No process signals or termination controls are exposed.</Text>
                  </View>
                ) : null}
                {snapshot().processes.length === 0 ? <Text class="text-sm text-muted-foreground">No process entries are exposed by this platform.</Text> : visibleProcesses().length === 0 ? <Text class="text-sm text-muted-foreground">No matching processes. Try another name or PID.</Text> : null}
              </View>
            ) : page() === "Hardware" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">CPU cores</Text>
                <Each of={snapshot().cpu_cores}>{(core) => (
                  <View class="border-b border-border py-2" style={{ gap: 5 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-sm text-foreground">{core().name || "Core " + core().index}</Text>
                      <Text class="text-xs text-muted-foreground">{core().usage_percent.toFixed(1)}% · {core().frequency_mhz} MHz</Text>
                    </View>
                    <View class="h-2 overflow-hidden rounded-full bg-muted">
                      <View class="h-2 rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, core().usage_percent))}%` }} />
                    </View>
                  </View>
                )}</Each>
                {snapshot().cpu_cores.length === 0 ? <Text class="text-sm text-muted-foreground">Per-core telemetry is unavailable on this target.</Text> : null}
                <Text class="font-semibold text-foreground">GPU devices · best effort</Text>
                <Each of={snapshot().gpu_devices}>{(gpu) => (
                  <View class="border-b border-border py-2" style={{ gap: 4 }}>
                    <Text class="text-sm font-semibold text-foreground">{gpu().name}</Text>
                    <Text class="text-xs text-muted-foreground">Vendor {gpu().vendor_id} · Device {gpu().device_id} · VRAM {gpu().vram_bytes == null ? "Unavailable" : bytes(gpu().vram_bytes ?? 0)}</Text>
                  </View>
                )}</Each>
                {snapshot().gpu_devices.length === 0 ? <Text class="text-xs text-muted-foreground">GPU inventory is not exposed by this platform adapter. Utilization is not reported.</Text> : null}
                <Text class="font-semibold text-foreground">Battery status</Text>
                <Each of={snapshot().batteries}>{(battery) => (
                  <View class="flex-row items-center justify-between border-b border-border py-2">
                    <Text class="text-sm text-foreground">{battery().name} · {battery().status}</Text>
                    <Text class="text-sm text-muted-foreground">{battery().capacity_percent == null ? "Unavailable" : battery().capacity_percent + "%"}</Text>
                  </View>
                )}</Each>
                {snapshot().batteries.length === 0 ? <Text class="text-xs text-muted-foreground">Battery telemetry is unavailable on this platform or device.</Text> : null}
                <Text class="font-semibold text-foreground">Temperature sensors</Text>
                <Each of={snapshot().temperature_sensors}>{(sensor) => (
                  <View class="flex-row items-center justify-between border-b border-border py-2">
                    <Text class="text-sm text-foreground">{sensor().label}</Text>
                    <Text class="text-sm text-muted-foreground">{sensor().temperature_celsius == null ? "Unavailable" : (sensor().temperature_celsius ?? 0).toFixed(1) + " °C"}</Text>
                  </View>
                )}</Each>
                {snapshot().temperature_sensors.length === 0 ? <Text class="text-sm text-muted-foreground">No temperature sensors were exposed by the operating system.</Text> : null}
              </View>
            ) : page() === "Storage" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Mounted volumes</Text>
                <Each of={snapshot().disks}>{(disk) => (
                  <View class="border-b border-border py-3" style={{ gap: 5 }}>
                    <Text class="text-sm font-semibold text-foreground">{disk().name || disk().mount_point}</Text>
                    <Text class="text-xs text-muted-foreground">{disk().mount_point} · {disk().file_system || "Unknown filesystem"}</Text>
                    <View class="h-2 overflow-hidden rounded-full bg-muted">
                      <View class="h-2 rounded-full bg-primary" style={{ width: `${percent(disk().used_bytes, disk().total_bytes)}%` }} />
                    </View>
                    <Text class="text-xs text-muted-foreground">{bytes(disk().used_bytes)} used · {bytes(disk().available_bytes)} free · {bytes(disk().total_bytes)} total</Text>
                  </View>
                )}</Each>
                {snapshot().disks.length === 0 ? <Text class="text-sm text-muted-foreground">Volume inventory is unavailable on this target.</Text> : null}
                <View class="mt-3 rounded-xl border border-border bg-muted p-3" style={{ gap: 10 }}>
                  <Text class="font-semibold text-foreground">Directory usage analyzer · bounded scan</Text>
                  <Text class="text-xs text-muted-foreground">Native adapter (unavailable in browser). Enter an absolute path you can read. Symlinks are skipped; traversal is limited to 5,000 entries and depth 5. No files are changed or deleted.</Text>
                  <Input value={directoryPath()} onChange={({ value }) => directoryPath.set(value)} placeholder="/home/username/Documents" accessibilityLabel="Absolute directory path to analyze" style={{ borderWidth: 1, borderColor: "var(--color-border)", borderRadius: 12, padding: 12 }} />
                  <BaseButton onPress={scanDirectory} class="self-start rounded-xl bg-primary px-4 py-2"><Text class="font-semibold text-primary-foreground">Analyze directory</Text></BaseButton>
                  <Text class="text-xs text-muted-foreground">{directoryStatus()}</Text>
                  {directoryReport() ? <View style={{ gap: 5 }}><Text class="text-sm text-foreground">Path: {directoryReport()!.path}</Text><Text class="text-sm text-foreground">Total size: {bytes(directoryReport()!.total_bytes)}</Text><Text class="text-sm text-foreground">Files: {directoryReport()!.file_count} · Directories: {directoryReport()!.directory_count}</Text><Text class="text-xs text-muted-foreground">{directoryReport()!.truncated ? "Partial result: safety limit reached." : directoryReport()!.supported ? "Complete within configured scan bounds." : "Not supported on this platform."}</Text></View> : null}
                </View>
              </View>
            ) : page() === "History" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 14 }}>
                <View style={{ gap: 4 }}>
                  <Text class="font-semibold text-foreground">Resource sample history</Text>
                  <Text class="text-xs text-muted-foreground">Up to 30 resource samples, saved locally on this device. Samples are recorded by manual refresh or your selected automatic interval.</Text>
                  <Text class="text-xs text-muted-foreground">{historyStatus()}</Text>
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <View class="rounded-xl bg-muted p-3" style={{ minWidth: 90, gap: 3 }}>
                    <Text class="text-xs text-muted-foreground">Samples</Text>
                    <Text class="text-xl font-semibold text-foreground">{history().length}</Text>
                  </View>
                  <View class="rounded-xl bg-muted p-3" style={{ minWidth: 90, gap: 3 }}>
                    <Text class="text-xs text-muted-foreground">Window</Text>
                    <Text class="text-xl font-semibold text-foreground">30 max</Text>
                  </View>
                </View>
                <View class="rounded-xl border border-border bg-muted p-3" style={{ gap: 12 }}>
                  <View style={{ gap: 3 }}>
                    <Text class="font-semibold text-foreground">Resource trends · last 12 samples</Text>
                    <Text class="text-xs text-muted-foreground">Each bar represents one saved sample. Bar height is percentage utilization.</Text>
                  </View>
                  <View style={{ gap: 5 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-xs font-semibold text-foreground">CPU</Text>
                      <Text class="text-xs text-muted-foreground">{history().length ? history()[history().length - 1].cpu_percent.toFixed(1) + "% latest" : "No data"}</Text>
                    </View>
                    <View class="flex-row items-end" style={{ height: 76, gap: 4 }}>
                      <Each of={history().slice(-12)}>{(sample) => (
                        <View class="flex-1 rounded-t bg-primary" style={{ height: Math.max(3, Math.min(100, sample().cpu_percent) * 0.7) }} />
                      )}</Each>
                    </View>
                  </View>
                  <View style={{ gap: 5 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-xs font-semibold text-foreground">Memory</Text>
                      <Text class="text-xs text-muted-foreground">{history().length ? history()[history().length - 1].memory_percent.toFixed(1) + "% latest" : "No data"}</Text>
                    </View>
                    <View class="flex-row items-end" style={{ height: 76, gap: 4 }}>
                      <Each of={history().slice(-12)}>{(sample) => (
                        <View class="flex-1 rounded-t bg-primary/70" style={{ height: Math.max(3, Math.min(100, sample().memory_percent) * 0.7) }} />
                      )}</Each>
                    </View>
                  </View>
                  <View style={{ gap: 5 }}>
                    <View class="flex-row items-center justify-between">
                      <Text class="text-xs font-semibold text-foreground">Storage</Text>
                      <Text class="text-xs text-muted-foreground">{history().length ? history()[history().length - 1].storage_percent.toFixed(1) + "% latest" : "No data"}</Text>
                    </View>
                    <View class="flex-row items-end" style={{ height: 76, gap: 4 }}>
                      <Each of={history().slice(-12)}>{(sample) => (
                        <View class="flex-1 rounded-t bg-primary/40" style={{ height: Math.max(3, Math.min(100, sample().storage_percent) * 0.7) }} />
                      )}</Each>
                    </View>
                  </View>
                </View>
                <Each of={history().slice().reverse()}>{(sample) => (
                  <View class="border-b border-border py-3" style={{ gap: 9 }}>
                    <Text class="text-xs font-semibold text-muted-foreground">{sample().time}</Text>
                    <HistoryBar label="CPU" value={sample().cpu_percent} />
                    <HistoryBar label="Memory" value={sample().memory_percent} />
                    <HistoryBar label="Storage" value={sample().storage_percent} />
                  </View>
                )}</Each>
                <View class="flex-row flex-wrap gap-2">
                  <BaseButton onPress={refresh} class="self-start rounded-xl bg-primary px-4 py-2">
                    <Text class="font-semibold text-primary-foreground">Record sample</Text>
                  </BaseButton>
                  <BaseButton onPress={clearHistory} class="self-start rounded-xl border border-border px-4 py-2">
                    <Text class="font-semibold text-foreground">Clear history</Text>
                  </BaseButton>
                  <BaseButton onPress={exportHistory} class="self-start rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Export JSON</Text></BaseButton>
                  <Text class="text-xs text-muted-foreground">{exportStatus()}</Text>
                </View>
              </View>
            ) : page() === "Network" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Network interfaces</Text>
                <Text class="text-xs text-muted-foreground">Cumulative interface counters since the operating system started tracking them. These are not live throughput rates.</Text>
                <Each of={snapshot().network_interfaces}>{(network) => (
                  <View class="border-b border-border py-3" style={{ gap: 5 }}>
                    <Text class="text-sm font-semibold text-foreground">{network().name}</Text>
                    <View class="flex-row justify-between">
                      <Text class="text-xs text-muted-foreground">↓ Received</Text>
                      <Text class="text-xs text-foreground">{bytes(network().received_total_bytes)}</Text>
                    </View>
                    <View class="flex-row justify-between">
                      <Text class="text-xs text-muted-foreground">↑ Transmitted</Text>
                      <Text class="text-xs text-foreground">{bytes(network().transmitted_total_bytes)}</Text>
                    </View>
                  </View>
                )}</Each>
                {snapshot().network_interfaces.length === 0 ? <Text class="text-sm text-muted-foreground">Network interface counters are unavailable on this target.</Text> : null}
                <Text class="font-semibold text-foreground">Socket inventory · read only</Text>
                <Text class="text-xs text-muted-foreground">Kernel-reported TCP/UDP endpoints. Process ownership and packet contents are not collected.</Text>
                <Each of={snapshot().network_connections}>{(connection) => (<View class="border-b border-border py-2" style={{ gap: 3 }}><Text class="text-xs font-semibold text-foreground">{connection().protocol.toUpperCase()} · {connection().state}</Text><Text class="text-xs text-muted-foreground">{connection().local_address} → {connection().remote_address}</Text></View>)}</Each>
                {snapshot().network_connections.length === 0 ? <Text class="text-xs text-muted-foreground">Socket inventory is unavailable or not exposed by this platform.</Text> : null}
              </View>
            ) : page() === "Services" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Installed service units · read only</Text>
                <Text class="text-xs text-muted-foreground">Linux systemd unit-file inventory only. Presence does not mean active state. No service is started, stopped, enabled or disabled.</Text>
                <Each of={snapshot().services}>{(service) => (<View class="border-b border-border py-2" style={{ gap: 4 }}><Text class="text-sm font-semibold text-foreground">{service().name}</Text><Text class="text-xs text-muted-foreground">{service().state} · {service().source}</Text></View>)}</Each>
                {snapshot().services.length === 0 ? <Text class="text-sm text-muted-foreground">Service inventory unavailable or no unit files found.</Text> : null}
                <Text class="font-semibold text-foreground">Startup application entries</Text>
                <Text class="text-xs text-muted-foreground">User/system XDG autostart entries. Configured entries do not prove an app launched successfully.</Text>
                <Each of={snapshot().startup_entries}>{(entry) => (<View class="border-b border-border py-2" style={{ gap: 4 }}><Text class="text-sm font-semibold text-foreground">{entry().name}</Text><Text class="text-xs text-muted-foreground">{entry().enabled ? "Enabled entry" : "Hidden/disabled entry"} · {entry().source}</Text></View>)}</Each>
                {snapshot().startup_entries.length === 0 ? <Text class="text-sm text-muted-foreground">Startup entry inventory unavailable or empty.</Text> : null}
              </View>
            ) : page() === "Automation" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Local resource rules</Text>
                <Text class="text-xs text-muted-foreground">Rules run only when SystemPilot takes a snapshot. No background service, network call or remote notification.</Text>
                <View class="rounded-xl bg-muted p-3" style={{ gap: 4 }}><Text class="text-sm font-semibold text-foreground">{automationEnabled() ? "Automation enabled" : "Automation disabled"}</Text><Text class="text-xs text-muted-foreground">{automationStatus()}</Text></View>
                <BaseButton onPress={() => setAutomation(!automationEnabled())} class="self-start rounded-xl bg-primary px-4 py-2"><Text class="font-semibold text-primary-foreground">{automationEnabled() ? "Disable rules" : "Enable rules"}</Text></BaseButton>
                <Text class="text-sm text-foreground">CPU utilization ≥ 80%</Text><Text class="text-sm text-foreground">Memory utilization ≥ 85%</Text><Text class="text-sm text-foreground">Storage utilization ≥ 90%</Text>
                <BaseButton onPress={() => { evaluateAutomation(snapshot()); recordAudit("Automation rules evaluated manually"); }} class="self-start rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Evaluate now</Text></BaseButton>
              </View>
            ) : page() === "Security" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 12 }}>
                <Text class="font-semibold text-foreground">Local activity audit</Text>
                <Text class="text-xs text-muted-foreground">Up to 100 app-level events are stored locally. This is not an OS security log and excludes activity outside SystemPilot.</Text>
                <Text class="text-xs text-muted-foreground">{auditLog().length} recorded events</Text>
                <Each of={auditLog()}>{(entry) => <Text class="border-b border-border py-2 text-xs text-foreground">{entry()}</Text>}</Each>
                {auditLog().length === 0 ? <Text class="text-sm text-muted-foreground">No app activity recorded yet.</Text> : null}
                <BaseButton onPress={() => { auditLog.set([]); Storage.setItem("systempilot.audit.v1", "[]").catch(() => {}); }} class="self-start rounded-xl border border-border px-4 py-2"><Text class="font-semibold text-foreground">Clear audit history</Text></BaseButton>
              </View>
            ) : page() === "Settings" ? (
              <View class="rounded-2xl border border-border bg-card p-4" style={{ gap: 14 }}>
                <View style={{ gap: 4 }}>
                  <Text class="font-semibold text-foreground">Automatic monitoring</Text>
                  <Text class="text-xs text-muted-foreground">Choose how often SystemPilot reads a fresh native snapshot. Every automatic refresh also records a local resource-history sample.</Text>
                </View>
                <View class="rounded-xl bg-muted p-3" style={{ gap: 4 }}>
                  <Text class="text-sm font-semibold text-foreground">{autoRefreshSeconds() === 0 ? "Automatic refresh is off" : "Refreshing every " + autoRefreshSeconds() + " seconds"}</Text>
                  <Text class="text-xs text-muted-foreground">Opt-in · local-only · no telemetry upload. {autoRefreshSeconds() > 0 && lifecycle() === "background" ? "Paused while the app is in the background." : autoRefreshSeconds() > 0 ? "Monitoring while the app is active." : "No monitoring timer is running."}</Text>
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <BaseButton onPress={() => setAutoRefresh(0)} class={autoRefreshSeconds() === 0 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 0 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>Off</Text>
                  </BaseButton>
                  <BaseButton onPress={() => setAutoRefresh(5)} class={autoRefreshSeconds() === 5 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 5 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>5 seconds</Text>
                  </BaseButton>
                  <BaseButton onPress={() => setAutoRefresh(15)} class={autoRefreshSeconds() === 15 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 15 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>15 seconds</Text>
                  </BaseButton>
                  <BaseButton onPress={() => setAutoRefresh(30)} class={autoRefreshSeconds() === 30 ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg bg-muted px-3 py-2"}>
                    <Text class={autoRefreshSeconds() === 30 ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>30 seconds</Text>
                  </BaseButton>
                </View>
                <BaseButton onPress={refresh} class="self-start rounded-xl bg-primary px-4 py-2">
                  <Text class="font-semibold text-primary-foreground">Refresh now</Text>
                </BaseButton>
                <View style={{ gap: 8 }}><Text class="font-semibold text-foreground">Settings backup</Text><View class="flex-row flex-wrap gap-2"><BaseButton onPress={exportSettings} class="rounded-xl border border-border px-3 py-2"><Text class="text-xs text-foreground">Export settings</Text></BaseButton><BaseButton onPress={importSettings} class="rounded-xl border border-border px-3 py-2"><Text class="text-xs text-foreground">Import from clipboard</Text></BaseButton></View><Text class="text-xs text-muted-foreground">{exportStatus()}</Text></View>
                <View style={{ gap: 8 }}><Text class="font-semibold text-foreground">Navigation language</Text><View class="flex-row flex-wrap gap-2">{LANGUAGE_CODES.map((code) => <BaseButton onPress={() => { activeLanguage = code; uiLanguage.set(code); Storage.setItem("systempilot.ui-language.v1", code).catch(() => {}); recordAudit("Interface language changed to " + code); }} class={uiLanguage() === code ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg border border-border px-3 py-2"}><Text class={uiLanguage() === code ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>{({ en: "English", ur: "اردو", ar: "العربية", es: "Español", fr: "Français" } as Record<LanguageCode, string>)[code]}</Text></BaseButton>)}</View><Text class="text-xs text-muted-foreground">English is the default. Language preference is saved locally and included in settings backup.</Text></View>
                <View style={{ gap: 10 }}>
                  <Text class="font-semibold text-foreground">Permission Center</Text>
                  <Text class="text-xs text-muted-foreground">{PERMISSION_DEFINITIONS.filter((item) => permissions()[item.id]).length} of {PERMISSION_DEFINITIONS.length} permissions granted · all optional permissions default to denied.</Text>
                  <Text class="text-xs text-muted-foreground">Current runtime: {snapshot().platform}. These switches are SystemPilot app-consent settings only. OS authorization is reported separately below; no diagnostic requests permissions or elevates the process.</Text>
                  <View class="rounded-xl border border-border p-3" style={{ gap: 6 }}>
                    <Text class="text-sm font-semibold text-foreground">Operating-system diagnostics · read only</Text>
                    <Text class="text-xs text-muted-foreground">Schema: {snapshot().permission_diagnostics?.schema || "unavailable"} · Platform: {snapshot().permission_diagnostics?.platform || snapshot().platform}</Text>
                    {Object.entries((snapshot().permission_diagnostics?.checks || {}) as Record<string, { status?: string; detail?: string }>).map(([name, check]) => (
                      <View class="flex-row items-start justify-between" style={{ gap: 8 }}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text class="text-xs font-semibold text-foreground">{name.replace(/_/g, " ")}</Text>
                          <Text class="text-xs text-muted-foreground">{check.detail || "No detail supplied"}</Text>
                        </View>
                        <Text class="text-xs font-semibold text-foreground">{check.status || "not_checked"}</Text>
                      </View>
                    ))}
                    {(snapshot().permission_diagnostics?.limitations || []).map((item) => <Text class="text-xs text-muted-foreground">• {item}</Text>)}
                  </View>
                  {PERMISSION_DEFINITIONS.map((definition) => (
                    <View class="rounded-xl border border-border p-3" style={{ gap: 6 }}>
                      <View class="flex-row items-center justify-between">
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text class="text-sm font-semibold text-foreground">{definition.label}</Text>
                          <Text class="text-xs text-muted-foreground">{definition.description}</Text>
                        </View>
                        <BaseButton onPress={() => setPermission(definition.id, !permissions()[definition.id])} class={permissions()[definition.id] ? "rounded-lg bg-primary px-3 py-2" : "rounded-lg border border-border px-3 py-2"}>
                          <Text class={permissions()[definition.id] ? "text-xs text-primary-foreground" : "text-xs text-foreground"}>{permissions()[definition.id] ? "Allowed" : "Denied"}</Text>
                        </BaseButton>
                      </View>
                      <Text class="text-xs text-muted-foreground">App consent: {permissions()[definition.id] ? "Granted" : "Denied"} · OS authorization: Not checked</Text>
                    </View>
                  ))}
                  <Text class="font-semibold text-foreground">Platform permission availability</Text>
                  <Text class="text-xs text-muted-foreground">Linux reports effective UID, capability mask and procfs/sysfs readability. Windows reports current token integrity. Android/iOS runtime prompts and file-picker grants still require native UI bridges; macOS TCC requires app-specific public authorization APIs. Web remains sandboxed. GPUI/TUI inherit the host adapter.</Text>
                  <Text class="text-xs text-muted-foreground">A diagnostic status is not a grant. SystemPilot never requests root, administrator elevation, jailbreak access or changes to OS security settings.</Text>
                  <Text class="font-semibold text-foreground">Never grantable</Text>
                  <Text class="text-xs text-muted-foreground">Process termination · service start/stop/enable/disable · startup modification · firewall mutation · automatic elevation · remote telemetry upload.</Text>
                </View>
                <View style={{ gap: 5 }}><Text class="font-semibold text-foreground">Keyboard shortcuts</Text><Text class="text-xs text-muted-foreground">{keymap.label("mod+r")} Refresh · {keymap.label("mod+1")}–{keymap.label("mod+0")} Navigate pages (disabled while editing text).</Text></View>
              </View>
            ) : (
              <View class="rounded-2xl border border-border bg-card p-5" style={{ gap: 8 }}>
                <Text class="text-lg font-semibold text-foreground">{page()}</Text>
                <Text class="text-sm text-muted-foreground">This module is planned for a later milestone. Controls remain unavailable until a real, permission-aware native adapter is implemented for this platform.</Text>
                <Text class="text-xs text-muted-foreground">No mock data · No background telemetry upload · No automatic elevation</Text>
              </View>
            )}
            <Text class="text-xs text-muted-foreground">SYSTEMPILOT · LOCAL-FIRST · READ-ONLY · {autoRefreshSeconds() === 0 ? "Manual monitoring" : "Auto refresh · " + autoRefreshSeconds() + "s"}</Text>
          </Scroll>
        </View>
      </View>
    </View>
  );
}

mount(() => <Window id="main">{App}</Window>);
