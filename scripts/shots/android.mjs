// Android Device Manager (ADB + fastboot). Populated states use the labelled sample device.
const W = '[data-window="android"]';
const sample = { clickText: 'Load sample device' };
const adb = (...steps) => [sample, ...steps];
const fb = (...steps) => [{ clickText: 'Fastboot' }, sample, ...steps];
const go = (label) => ({ clickText: label });

export default {
  tool: 'android',
  shots: [
    { name: 'connect', steps: [] },
    { name: 'info', steps: adb() },
    { name: 'dumpsys', steps: adb({ eval: `document.querySelector('${W} select').closest('label').scrollIntoView({ block: 'center' })` }) },
    { name: 'shell', steps: adb(go('Shell')) },
    { name: 'files', steps: adb(go('Files')) },
    { name: 'files-camera', steps: adb(go('Files'), go('DCIM/'), go('Camera/'), go('VID_0001.mp4')) },
    { name: 'apps', steps: adb(go('Apps')) },
    { name: 'app-details', steps: adb(go('Apps'), go('com.example.notes')) },
    { name: 'logcat', steps: adb(go('Logcat')) },
    { name: 'logcat-filter', steps: adb(go('Logcat'), { type: { selector: `${W} input[aria-label="Filter log"]`, text: 'NotesSync' } }) },
    { name: 'screen', steps: adb(go('Screen'), { wait: 400 }) },
    { name: 'wireless', steps: adb(go('Wireless')) },
    { name: 'sideload', steps: adb(go('Sideload'), { upload: { selector: `${W} input[aria-label="OTA package"]`, file: 'tests/fixtures/android/example-ota.zip' } }) },
    { name: 'fastboot-connect', steps: [{ clickText: 'Fastboot' }] },
    { name: 'fastboot-info', steps: fb() },
    { name: 'flash', steps: fb(go('Flash')) },
    { name: 'flash-image', steps: fb(go('Flash'), { upload: { selector: `${W} input[type="file"]`, file: 'tests/fixtures/android/example-boot.img' } }, { wait: 300 }) },
    { name: 'factory', steps: fb(go('Factory')) },
    { name: 'factory-loaded', steps: fb(go('Factory'), { upload: { selector: `${W} input[type="file"]`, file: 'tests/fixtures/android/sample-factory.zip' } }, { wait: 800 }) },
    { name: 'slots', steps: fb(go('Slots')) },
    { name: 'unlock', steps: fb(go('Unlock')) },
    { name: 'reboot', steps: fb(go('Reboot')) },
    { name: 'narrow', width: 420, height: 900, steps: adb(go('Files')) }
  ].map((s) => ({ height: 900, ...s }))
};
