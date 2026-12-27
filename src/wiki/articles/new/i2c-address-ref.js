export default {
  id: 'i2c-address-ref',
  toolId: 'i2c-address-ref',
  category: 'reference',
  title: 'I2C Address Reference & Scan Identifier — bus chart, part lookup and address planner',
  summary: 'Paste an I2C scan to mark it on a 16 by 8 address chart, identify parts by their ID registers, convert 7-bit and 8-bit addresses and plan a bus without clashes. Offline; it never touches a bus.',
  tags: ['I2C', 'I2C address', 'i2cdetect', 'i2c.scan', 'scan', 'address map', '7-bit', '8-bit', 'conflict', 'ID register'],
  readTime: '6 min read',
  content: `
# I2C Address Reference & Scan Identifier

This tool is a bus scanner's address chart and a parts reference in one screen. You paste the output of a scan, the found addresses light up on a 16 by 8 chart, and each address lists the parts that use it with the ID register that tells them apart. It stands in for the printed address table and the pile of datasheets next to a bench.

It never opens a serial, USB or I2C connection. To scan a real bus, use **i2cdetect**, a scanner sketch, \`i2c.scan()\`, or the **I2C & SPI Bus Explorer** tool in this app.

## What you need

- Any modern browser, including on a phone or in Firefox. No Web Serial or WebUSB is needed.
- For the scan features, the text output of a scan. **Load example scan** provides a made-up one.

## Identify what is on your bus

1. Open the tool. The chart shows every 7-bit address. A small count such as **13p** means 13 parts in the database can use that address. Hatched amber cells are reserved by the I2C specification.

![The chart before any scan](/wiki/shots/i2c-address-ref-start.png)

2. Paste your scan into **Paste scan result**. The chart updates as you type, and the header of the box says how the text was read. A bracketed list from \`i2c.scan()\` holds **decimal** numbers, so \`[60, 104, 118]\` means 0x3C, 0x68 and 0x76.

![A pasted i2c.scan() list marking three addresses](/wiki/shots/i2c-address-ref-paste.png)

3. No scan yet? Press **Load example scan**. The status lamp reads **SAMPLE** and a banner says the data is made up. Found addresses turn solid, and a yellow **UU** cell is an address that a Linux kernel driver already holds. **Copy table** copies each address with its candidates and advice as tab-separated text.

![The example scan marked on the chart](/wiki/shots/i2c-address-ref-loaded.png)

4. Click an address on the chart, or a row in **Found on bus**. The right pane shows the 7-bit address, the write and read bytes, and every candidate part.

![Candidate parts at 0x76](/wiki/shots/i2c-address-ref-address.png)

## Tell parts apart with an ID register

1. Note the registers in the **ID match** strip. Read one of them from the real device, for example with the I2C & SPI Bus Explorer.
2. Type the value next to that register. Parts that expect this value move to the top with a tick. Parts that expect another value on the same register are dimmed with a cross. Parts with no ID register, or with a different register, are left as they are.

![Register 0xD0 reading 0x60 picks out the BME280](/wiki/shots/i2c-address-ref-idmatch.png)

For a 16-bit ID, type all four hex digits in the order shown.

## Narrow by part type

1. Choose a **Part type**. Addresses with no part of that type go dim, the counts change, and the candidate list shows only that type.

![Only motion sensors shown](/wiki/shots/i2c-address-ref-filter.png)

## Look up a part

1. Open **Parts** and search by name, maker, function or address (for example \`oled\` or \`0x68\`). The part type filter applies here too. Click a row to see its first address on the chart.

![Searching the parts table for OLED controllers](/wiki/shots/i2c-address-ref-parts.png)

## Convert between 7-bit and 8-bit addresses

1. Open **7-bit / 8-bit**. Type a 7-bit address on the left to see the write and read bytes and their bits. Type a byte from a datasheet on the right to get the 7-bit address and the direction. **Show on chart** jumps to it.

![0x68 and the bus byte 0xD1](/wiki/shots/i2c-address-ref-convert.png)

## Check parts before you wire them

1. Open **Conflict checker** and tick the parts that will share one bus. Use **+** for a second copy of the same part.

![Two sensors that share both addresses](/wiki/shots/i2c-address-ref-plan-pick.png)

2. Read the verdict. When a solution exists, **Address plan** gives an address for every part and says how that part selects it. **Shared addresses** lists what would collide if you left the pins alone.

![An address plan for five parts](/wiki/shots/i2c-address-ref-plan.png)

3. If no solution exists, the part that cannot be placed reads **no free address**. Change a part, or put one behind a multiplexer such as the TCA9548A or on a second bus.

![Two fixed-address parts that clash](/wiki/shots/i2c-address-ref-plan-clash.png)

## Scan formats

| Format | Example |
| --- | --- |
| i2cdetect grid (Linux i2c-tools) | the table with rows \`00:\` to \`70:\` |
| Arduino scanner | \`I2C device found at address 0x3C\` or \`Found address: 60 (0x3C)\` |
| \`i2c.scan()\` (MicroPython, CircuitPython) | \`[60, 104]\` (decimal) or \`['0x3c', '0x68']\` |
| Hex list | \`0x3C, 0x68, 0x76\` (hex even without 0x) |

Tokens that are not 7-bit addresses are listed as ignored, and scanner "Unknown error" lines are listed separately.

## Where the data comes from

Addresses come from the [Adafruit I2C address list](https://learn.adafruit.com/i2c-addresses/the-list); parts it does not list come from vendor datasheets. Each candidate says which. **ID register values come from datasheets and are not checked against hardware by this app**, so treat them as the value to expect.

## Limits

- Nothing is read from or written to a bus.
- The database is a selection of common parts. "Not in database" does not mean the part does not exist.
- 10-bit addresses are not covered.
- The conflict checker assumes every listed alternate can be selected on your board. Many breakout boards fix the address or expose only some choices, and some alternates are only available as a different order code.
- A few entries are marked to be verified. For example, the Adafruit list prints 0x66 for the IS31FL3731, which is probably a typo for 0x76.

On a narrow window the two panes stack, and the chart drops the part counts.

![The tool in a narrow window](/wiki/shots/i2c-address-ref-narrow.png)

## Troubleshooting

- **A found address has no candidates.** The part is not in the database. Check the marking on the board, then its datasheet.
- **Numbers are read as the wrong address.** A plain list is hex. Keep the square brackets around \`i2c.scan()\` output so it is read as decimal.
- **A pasted grid marks fewer addresses than you expect.** Paste the rows with their \`00:\` to \`70:\` labels. If your editor collapsed the spaces, check the \`UU\` cells against the original.
- **A reserved address answers.** Check the wiring, pull-up resistors and power.
`,
};
