// Static, made-up MicroPython board filesystem for the MicroPython Files tool.
// Nothing here comes from hardware; the tool labels it as sample data.

export const SAMPLE_FILES = {
  '/boot.py': `# boot.py: runs first on every reset
import gc

gc.collect()
`,
  '/main.py': `"""Sample sketch: blink an LED and report a sensor."""
from machine import Pin, I2C
import time

from lib.blink import Blinker
from lib import config

led = Blinker(Pin(config.LED_PIN, Pin.OUT))
i2c = I2C(0, scl=Pin(9), sda=Pin(8), freq=400_000)


def report(count):
    # print() goes to the REPL
    print("tick", count, "devices:", [hex(a) for a in i2c.scan()])


count = 0
while True:
    led.toggle()
    report(count)
    count += 1
    time.sleep(config.PERIOD_S)
`,
  '/settings.json': `{
  "ssid": "example-network",
  "interval_s": 1,
  "units": "metric"
}
`,
  '/lib/blink.py': `class Blinker:
    """Toggle an output pin."""

    def __init__(self, pin):
        self.pin = pin
        self.state = 0

    def toggle(self):
        self.state ^= 1
        self.pin.value(self.state)
`,
  '/lib/config.py': `LED_PIN = 2
PERIOD_S = 1
`,
  '/lib/umqtt/simple.py': `# Placeholder standing in for an installed MQTT client.
class MQTTClient:
    def __init__(self, client_id, server, port=1883):
        self.client_id = client_id
        self.server = server
        self.port = port
`,
};

export const SAMPLE_INFO = {
  platform: 'sample',
  name: 'micropython',
  release: '0.0.0',
  machine: 'Sample board (not a real device)',
  total: 2 * 1024 * 1024,
  free: 1612 * 1024,
  mem: 148 * 1024,
};

const encoder = new TextEncoder();

/** The same { folder: entries } shape a scanned board produces. */
export function sampleTree() {
  const tree = { '/': [] };
  const add = (dir, entry) => {
    if (!tree[dir].some((e) => e.name === entry.name)) tree[dir].push(entry);
  };
  for (const [path, content] of Object.entries(SAMPLE_FILES)) {
    const parts = path.split('/').filter(Boolean);
    let dir = '/';
    for (const part of parts.slice(0, -1)) {
      add(dir, { name: part, isDir: true, size: null });
      dir = `${dir === '/' ? '' : dir}/${part}`;
      tree[dir] ||= [];
    }
    add(dir, { name: parts.at(-1), isDir: false, size: encoder.encode(content).length });
  }
  for (const list of Object.values(tree)) list.sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name));
  return tree;
}
