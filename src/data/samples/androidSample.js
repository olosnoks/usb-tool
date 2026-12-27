/**
 * Static sample data for the Android tool's labelled "Sample device" mode.
 * Everything here is made up and generic: nothing was read from a phone, and no
 * serial number is real. The UI shows a DemoNotice the whole time it is in use.
 */
import { encodePng } from '../../utils/adbTools';

export const SAMPLE_SERIAL = 'SAMPLE000000';

export const SAMPLE_PROPS = {
  'ro.product.manufacturer': 'Example', 'ro.product.model': 'Sample Phone', 'ro.product.device': 'sample',
  'ro.build.version.release': '14', 'ro.build.version.sdk': '34', 'ro.build.version.security_patch': '2024-06-05',
  'ro.build.display.id': 'SAMPLE.240605.001', 'ro.build.fingerprint': 'example/sample/sample:14/SAMPLE.240605.001/1:user/release-keys',
  'ro.product.cpu.abi': 'arm64-v8a', 'ro.hardware': 'samplesoc', 'ro.serialno': SAMPLE_SERIAL, 'ro.bootloader': 'sample-1.0',
  'ro.boot.verifiedbootstate': 'green', 'ro.boot.flash.locked': '1', 'ro.debuggable': '0', 'ro.boot.slot_suffix': '_a',
  'ro.treble.enabled': 'true', 'ro.boot.dynamic_partitions': 'true', 'gsm.version.baseband': 'sample-modem-1',
  'persist.sys.timezone': 'Etc/UTC', 'ro.sf.lcd_density': '420'
};

export const SAMPLE_BATTERY = { level: 76, status: 'charging', health: 'good', plugged: 'USB', temperature: 29.1, voltage: 4.012 };
export const SAMPLE_SCREEN_SIZE = { width: 1080, height: 2400 };

export const SAMPLE_TERMINAL = `sample:/ $ getprop ro.build.version.release
14
sample:/ $ df -h /data /system
Filesystem      Size  Used Avail Use% Mounted on
/dev/block/dm-6 113G   41G   72G  37% /data
/dev/block/dm-0 3.0G  2.9G   90M  98% /system
sample:/ $ ip -4 addr show wlan0
    inet 192.0.2.24/24 brd 192.0.2.255 scope global wlan0
sample:/ $ `;

export const SAMPLE_ONE_SHOT = {
  command: 'ps -A | head',
  output: `USER       PID  PPID     VSZ    RSS WCHAN            S NAME
root         1     0 2231412   5200 do_epoll_wait    S init
root       512     1 2310020  11984 poll_schedule    S logd
system     840     1 2189760   6216 binder_wait      S servicemanager
system    1420   731 9821300 342180 do_epoll_wait    S system_server
u0_a12    2204   731 8120444 188020 do_epoll_wait    S com.android.systemui
u0_a137   4242   731 7604120  96212 do_epoll_wait    S com.example.notes
`
};

const dir = (name) => ({ name, isDir: true, isLink: false, size: 4096, mtime: 1717581600 });
const file = (name, size, mtime = 1717581600) => ({ name, isDir: false, isLink: false, size, mtime });

export const SAMPLE_FILES = {
  '/sdcard/': [dir('Android'), dir('DCIM'), dir('Documents'), dir('Download'), dir('Movies'), dir('Music'), dir('Pictures'),
    file('backup-notes.txt', 2180), file('wifi-survey.csv', 48211, 1717495200)],
  '/sdcard/DCIM/': [dir('Camera')],
  '/sdcard/DCIM/Camera/': [file('IMG_0001.jpg', 3481220), file('IMG_0002.jpg', 3902114), file('VID_0001.mp4', 5368709120)],
  '/sdcard/Download/': [file('example-app.apk', 18874368), file('manual.pdf', 911204), file('ota-sample.zip', 1288490188)],
  '/sdcard/Documents/': [file('inventory.xlsx', 22016)]
};

export const SAMPLE_PACKAGES = [
  'com.example.camera', 'com.example.launcher', 'com.example.maps', 'com.example.music', 'com.example.notes',
  'com.example.scanner', 'com.example.weather', 'org.example.terminal'
].map((name) => ({ name, apk: `/data/app/${name}-1/base.apk` }));

export const SAMPLE_PACKAGE_DETAILS = {
  versionName: '2.4.1', versionCode: '241', targetSdk: '34', firstInstall: '2024-05-17 12:30:00', lastUpdate: '2024-06-01 09:00:00',
  permissions: [
    { name: 'android.permission.ACCESS_FINE_LOCATION', granted: false },
    { name: 'android.permission.CAMERA', granted: true },
    { name: 'android.permission.INTERNET', granted: true },
    { name: 'android.permission.POST_NOTIFICATIONS', granted: true },
    { name: 'android.permission.READ_CONTACTS', granted: false },
    { name: 'android.permission.WAKE_LOCK', granted: true }
  ]
};

const line = (ms, pid, level, tag, message) => ({ date: '06-05', time: `10:15:${ms}`, pid, tid: pid, level, tag, message, raw: `06-05 10:15:${ms}  ${pid}  ${pid} ${level} ${tag}: ${message}` });
export const SAMPLE_LOGCAT = [
  line('02.114', 1420, 'I', 'ActivityManager', 'Start proc 4242:com.example.notes/u0a137 for top-activity'),
  line('02.180', 4242, 'D', 'NotesApp', 'onCreate: restoring 3 drafts'),
  line('02.402', 4242, 'V', 'ViewRootImpl', 'first frame in 212ms'),
  line('03.017', 812, 'D', 'WifiService', 'RSSI changed: -61 dBm'),
  line('03.551', 4242, 'W', 'NotesSync', 'no network, sync postponed 30s'),
  line('04.002', 901, 'I', 'BatteryService', 'level=76 status=charging temp=291'),
  line('04.778', 4242, 'E', 'NotesSync', 'java.net.UnknownHostException: sync.example.com'),
  line('05.120', 1420, 'I', 'WindowManager', 'Focus moved to com.example.notes/.MainActivity'),
  line('05.903', 2204, 'D', 'SystemUI', 'notification posted id=17'),
  line('06.240', 901, 'W', 'BatteryStats', 'wake lock held 62s by com.example.music'),
  line('07.015', 812, 'I', 'ConnectivityService', 'network 101 validated'),
  line('07.480', 4242, 'F', 'DEBUG', 'signal 11 (SIGSEGV) in librender.so (sample crash)')
];

/** A drawn home screen (rectangles only), as a data: URL. */
export function sampleScreenUrl() {
  const width = 216;
  const height = 480;
  const px = new Uint8Array(width * height * 4);
  const fill = (x0, y0, w, h, r, g, b) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) px.set([r, g, b, 255], (y * width + x) * 4);
  };
  for (let y = 0; y < height; y++) fill(0, y, width, 1, 14, 30 + Math.floor(y / 9), 48 + Math.floor(y / 12));
  fill(0, 0, width, 18, 4, 10, 16);
  fill(10, 6, 34, 6, 210, 220, 230);
  fill(176, 6, 30, 6, 52, 211, 153);
  fill(22, 44, 172, 64, 24, 60, 76);
  fill(36, 58, 90, 10, 230, 240, 245);
  fill(36, 80, 130, 8, 140, 170, 185);
  const colors = [[52, 211, 153], [34, 211, 238], [251, 191, 36], [244, 114, 182], [129, 140, 248], [248, 113, 113], [163, 230, 53], [232, 121, 249]];
  colors.forEach((c, i) => fill(20 + (i % 4) * 48, 140 + Math.floor(i / 4) * 60, 32, 32, ...c));
  colors.slice(0, 4).forEach((c, i) => fill(20 + i * 48, 414, 32, 32, ...c));
  fill(78, 466, 60, 4, 220, 230, 235);
  const png = encodePng(width, height, px);
  let bin = '';
  for (let i = 0; i < png.length; i += 8192) bin += String.fromCharCode(...png.subarray(i, i + 8192));
  return `data:image/png;base64,${btoa(bin)}`;
}

export const SAMPLE_FASTBOOT_VARS = {
  product: 'sample', variant: 'SAMPLE', serialno: SAMPLE_SERIAL, 'version-bootloader': 'sample-1.0', 'version-baseband': 'sample-modem-1',
  secure: 'yes', unlocked: 'no', 'current-slot': 'a', 'slot-count': '2', 'is-userspace': 'no', 'max-download-size': '0x10000000',
  'battery-voltage': '4012', 'has-slot:boot': 'yes', 'has-slot:system': 'yes', 'has-slot:vendor': 'yes', 'has-slot:userdata': 'no',
  'slot-successful:a': 'yes', 'slot-successful:b': 'no', 'slot-unbootable:a': 'no', 'slot-unbootable:b': 'no',
  'slot-retry-count:a': '6', 'slot-retry-count:b': '7',
  'partition-type:boot_a': 'raw', 'partition-type:boot_b': 'raw', 'partition-type:vbmeta_a': 'raw', 'partition-type:dtbo_a': 'raw',
  'partition-type:system_a': 'ext4', 'partition-type:vendor_a': 'ext4', 'partition-type:metadata': 'ext4', 'partition-type:userdata': 'f2fs',
  'partition-size:boot_a': '0x6000000', 'partition-size:boot_b': '0x6000000', 'partition-size:vbmeta_a': '0x10000',
  'partition-size:dtbo_a': '0x800000', 'partition-size:system_a': '0x80000000', 'partition-size:vendor_a': '0x28000000',
  'partition-size:metadata': '0x1000000', 'partition-size:userdata': '0x1C00000000'
};
