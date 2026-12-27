export default {
  id: 'bit-converter',
  toolId: 'bit-converter',
  category: 'analysis',
  title: 'Bits & Numbers: a programmer\'s calculator for registers, floats and raw bytes',
  summary: 'Step-by-step how-to for the offline programmer\'s calculator: hex, decimal, octal and binary at once, C-style expressions, a clickable bit grid, named bit fields and C macros, IEEE floats, Q format, a byte inspector and arithmetic with carry and overflow flags.',
  tags: ['Bits', 'Binary', 'Hex', 'Programmer calculator', 'Two\'s complement', 'Bitfield', 'Register', 'C macro', 'Float', 'IEEE 754', 'bfloat16', 'Fixed-point', 'Q15', 'Bitwise', 'Carry', 'Overflow', 'Data inspector', 'Endianness', 'Unix timestamp'],
  readTime: '9 min read',
  content: `
# Bits & Numbers

**Bits & Numbers** (model plate PROG-CALC) stands in for the programmer's calculator you keep beside a datasheet: a large readout in four radixes, a bit grid, word-size and sign switches, and views that explain the same value as bit fields, floats, fixed-point or bytes.

## What you need

- A current web browser. No hardware, driver or permission prompt.
- Nothing is uploaded or saved. Reloading the page or closing the tool starts over.

## The screen

![The calculator when it opens](/wiki/shots/bit-converter-start.png)

| Area | What it does |
|---|---|
| Header | Status lamp and **Copy hex**, which copies the display value |
| Toolbar | **Word** size (8, 16, 32, 64 bits), **Sign** (Unsigned or Signed), **Load example**, **Reset** |
| Display | Entry line, then HEX, DEC, OCT and BIN of one value, each with a copy button |
| Bit grid | One button per bit, 16 to a row, most significant first |
| Keys | NOT, NEG, << 1, >> 1, ROL, ROR, +1, -1, SWAP (byte order), << 8, SET, CLR |
| Right side | Tabs: Number, Bits & fields, Float, Fixed-point, Data view, Calculate |

Drag the divider between the two halves to resize them. In a narrow window the tabs move below the calculator; scroll down to reach them.

| Lamp | Meaning |
|---|---|
| READY | The entry is valid |
| BAD ENTRY | The entry cannot be read; the readouts show dashes and the keys are disabled |
| TRUNCATED | The value does not fit the word size; only the low bits are shown |
| SAMPLE | The made-up example is loaded. It stays until you press **Reset** |

## Convert a number or work out an expression

1. Click the **Entry** line and type a number or an expression. The display follows as you type. Here \`(1<<20) | (0x1B << 8) | 0x17\` gives 0x00101B17.

![An expression in the entry line](/wiki/shots/bit-converter-expression.png)

Numbers can be \`0x\` hex, \`0b\` binary, \`0o\` octal or plain decimal, with single underscores between digits (\`0xDEAD_BEEF\`). Expressions accept \`| ^ & << >> + - * / % ~\` and parentheses with C precedence. The sum is computed exactly and only then cut to the word size. \`/\` and \`%\` truncate toward zero, shift counts go from 0 to 64, and the result must lie between -2^63 and 2^64-1.

2. Pick the **Word** size and switch **Sign** to **Signed** to read DEC as two's complement. Below, -40 at 16 bits is 0xFFD8. The **Number** tab lists the same value at all four widths, both byte orders, the byte-swapped value, an ASCII view, the number of ones, leading and trailing zeros and the next power of two.

![A negative number at 16 bits, signed](/wiki/shots/bit-converter-signed.png)

## Set bits by hand

1. Press **CLR** (or type 0), then click bits in the grid. Each click flips one bit and updates every view. Here bits 31, 4 and 0 are set.

![Three bits set in the grid](/wiki/shots/bit-converter-toggled.png)

2. Use the keys for whole-register changes. **>> 1** shifts arithmetically when **Sign** is Signed and logically when it is Unsigned. +1 and -1 wrap around.

## Decode a register into named fields

1. Press **Load example** to try it with a made-up UART control register. A banner says the data is simulated. The **Bits & fields** tab opens.

![The example register split into fields](/wiki/shots/bit-converter-example.png)

2. For your own register, edit the description box: \`NAME[bit]\`, \`NAME[msb:lsb]\` or \`NAME[msb..lsb]\`, separated by spaces, commas or semicolons. The layout strip draws each field with its bits and current value, unused ranges are dashed, and the bit grid takes the field colours. Then type your register value in the Entry line.

3. Change a value in the **Value (edit)** column to insert it into the register without touching other bits. Below, BAUDDIV is set to 651. A value too large for the field is marked red and ignored.

![Editing one field value](/wiki/shots/bit-converter-field-edit.png)

4. Scroll to **C macros**, set a prefix and press the copy button. Each field gets \`_MASK\`, \`_SHIFT\`, \`_SET(v)\` and \`_GET(r)\`. Registers up to 32 bits use \`uint32_t\`; 64-bit registers use \`uint64_t\`. Include \`<stdint.h>\`.

![Generated C macros](/wiki/shots/bit-converter-macros.png)

## Encode or decode a floating-point number

1. Open **Float** and choose a format. Type a decimal in the **Decimal** box. You see the value actually stored, its sign, exponent and mantissa bits, its exact decimal expansion, and the error against what you typed. 0.1 is not exact in any of the formats.

![0.1 as a float32](/wiki/shots/bit-converter-float.png)

2. To decode instead, use the **Bit pattern** box, or paste **Bytes** and pick little-endian or big-endian. The box with the violet border is the one in use.

![Four little-endian bytes decoded](/wiki/shots/bit-converter-float-bytes.png)

**From display** decodes the low bits of the calculator value; **To display** sends the pattern back and sets the word size to match. **Specials** loads zeros, ones, infinities, NaN and the format limits.

| Format | Exponent bits | Mantissa bits | Bias |
|---|---|---|---|
| IEEE 754 half (float16) | 5 | 10 | 15 |
| bfloat16 | 8 | 7 | 127 |
| IEEE 754 single (float32) | 8 | 23 | 127 |
| IEEE 754 double (float64) | 11 | 52 | 1023 |

## Convert fixed-point (Q format)

1. Open **Fixed-point** and enter the format: \`Qm.n\` is signed (m counts the sign bit), \`UQm.n\` is unsigned, and \`Qn\` means Q1.n. Type a real value, or switch **Convert** to "raw to real value" and type the raw pattern. Rounding is nearest (ties to even) or truncate; overflow saturates or wraps. In Q1.15, -0.375 is 0xD000.

![A real value converted to Q1.15](/wiki/shots/bit-converter-fixed.png)

## Read raw bytes

1. Open **Data view** and paste hex bytes, or press **From display**. Separate groups with spaces, commas, colons, semicolons, dashes or underscores. Each group needs two digits per byte, except that a \`0x\` group may have one (\`0xA\` is 0A). The table reads from the offset as integers, floats, text and Unix time in both byte orders.

![Example bytes read from offset 0](/wiki/shots/bit-converter-data.png)

2. Click any byte to move the offset there. At offset 9 the example holds a 32-bit Unix time.

![Reading from offset 9](/wiki/shots/bit-converter-data-offset.png)

Text stops at the first zero byte. The list shows the first 256 bytes; type a larger offset to inspect further in.

## Calculate with CPU flags

1. Open **Calculate**, enter A and B and pick an operation: add, subtract, multiply, divide, remainder, AND, OR, XOR, NOT, the three shifts or the two rotates. **A = display** copies the calculator value into A and **Result to display** sends the answer back. Operands are cut to the word size.

![An addition that overflows a signed 32-bit number](/wiki/shots/bit-converter-calculate.png)

| Flag | Set when |
|---|---|
| CF | Add carries out, subtract borrows, the unsigned product does not fit, or a shift pushes a 1 out last |
| OF | The signed result does not fit (add, subtract, multiply, signed divide) |
| ZF | The result is zero |
| SF | The top bit of the result is set |

A dash means the operation does not define that flag. Real processors differ on some flags (multiply and shifts especially), so check your core's reference manual before relying on them.

## On a narrow screen

![The calculator on a phone-width window](/wiki/shots/bit-converter-narrow.png)

## Limits

- It never reads or writes hardware registers. It only works on what you type.
- Integers are limited to 64 bits.
- Decimal float input is first read as a double, so a half or single value very close to a halfway point can round differently from a direct conversion. The exact and error lines compare against your typed text.
- Fixed-point real values are doubles: formats with more than about 53 significant bits lose precision in the real value, though the raw integer stays exact.
- There is no undo, history or stored memory register.

## Troubleshooting

- **"FF" is not a number**: hex needs the \`0x\` prefix. A leading 0 on its own is decimal, not octal.
- **The lamp says TRUNCATED**: pick a larger word size.
- **A field is rejected**: check for overlapping ranges and bits at or above the word size. A narrower word can invalidate fields that worked before.
- **"Odd number of hex digits"**: write each byte as two digits, so \`0A 0B\`, not \`A B\`.
- **A copy button does nothing**: the browser blocked clipboard access. Select the text and copy it yourself.

## Related tools in this app

- **Electronics Calculators** for resistor, UART baud and pull-up sums.
- **Hash & HMAC Calculator** for digests of the same bytes.
`,
};
