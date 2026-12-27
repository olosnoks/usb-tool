/**
 * Sample device for the JTAG programmer: a made-up two-device chain, a made-up
 * BSDL part and a tiny SVF script. None of it describes real silicon
 * (manufacturer code 0x7FF is not assigned to anyone).
 */
import { decodeIdcode } from '../../utils/jtagDriver';

const demo = (index, idcode, part, family, irlen) => ({
  ...decodeIdcode(idcode), index, mfr: 'Example Silicon', family, part, irlen, known: true
});

// Index 0 is the TDO end, as a real chain scan lists it.
export const SAMPLE_CHAIN = [
  demo(0, 0x1c002fff, 'DEMO-MCU', 'Demo microcontroller', 4),
  demo(1, 0x2d001fff, 'DEMO-FPGA', 'Demo FPGA', 6)
];

export const SAMPLE_PROBE = { product: 'Sample CMSIS-DAP probe', firmware: 'sample', transport: 'usb', packetSize: 64 };

export const SAMPLE_PINS = { TCK: false, TMS: false, TDI: true, TDO: true, nTRST: true, nRESET: true };

export const SAMPLE_SVF_NAME = 'sample-idcode.svf';

export const SAMPLE_SVF = `! Sample script for a made-up chain: DEMO-MCU (TDO end), then DEMO-FPGA
FREQUENCY 1E6 HZ;
TRST OFF;
ENDIR IDLE;
ENDDR IDLE;
STATE RESET IDLE;

! Bits for the other device: its IR in BYPASS and its 1-bit data register
HIR 4 TDI (F);
HDR 1 TDI (0);
TIR 0;
TDR 0;

! Read the FPGA's IDCODE, ignoring the version nibble
SIR 6 TDI (09);
SDR 32 TDI (00000000)
       TDO (2D001FFF)
       MASK (0FFFFFFF);

RUNTEST IDLE 100 TCK;
SIR 6 TDI (3F);
RUNTEST 1.0E-3 SEC;
STATE RESET;
`;

export const SAMPLE_BSDL = `
entity DEMO_FPGA is
  generic (PHYSICAL_PIN_MAP : string := "DEMO32");
  port (LED : out bit_vector(0 to 2); BTN : in bit_vector(0 to 1); GPIO : inout bit_vector(0 to 1); CLK : in bit; TCK, TMS, TDI : in bit; TDO : out bit);
  use STD_1149_1_2001.all;
  attribute PIN_MAP of DEMO_FPGA : entity is PHYSICAL_PIN_MAP;
  constant DEMO32 : PIN_MAP_STRING :=
    "LED : (3, 4, 5), BTN : (8, 9), GPIO : (12, 13), CLK : 16, TCK : 20, TMS : 21, TDI : 22, TDO : 23";
  attribute INSTRUCTION_LENGTH of DEMO_FPGA : entity is 6;
  attribute INSTRUCTION_OPCODE of DEMO_FPGA : entity is
    "BYPASS (111111), EXTEST (000000), SAMPLE (000001), IDCODE (001001)";
  attribute IDCODE_REGISTER of DEMO_FPGA : entity is
    "XXXX" & "1101000000000001" & "11111111111" & "1";
  attribute BOUNDARY_LENGTH of DEMO_FPGA : entity is 16;
  attribute BOUNDARY_REGISTER of DEMO_FPGA : entity is
    "0 (BC_1, CLK, clock, X), " &
    "1 (BC_1, BTN(0), input, X), " &
    "2 (BC_1, BTN(1), input, X), " &
    "3 (BC_1, *, control, 0), " &
    "4 (BC_1, LED(0), output3, X, 3, 0, Z), " &
    "5 (BC_1, *, control, 0), " &
    "6 (BC_1, LED(1), output3, X, 5, 0, Z), " &
    "7 (BC_1, *, control, 0), " &
    "8 (BC_1, LED(2), output3, X, 7, 0, Z), " &
    "9 (BC_1, *, control, 0), " &
    "10 (BC_1, GPIO(0), output3, X, 9, 0, Z), " &
    "11 (BC_1, GPIO(0), input, X), " &
    "12 (BC_1, *, control, 0), " &
    "13 (BC_1, GPIO(1), output3, X, 12, 0, Z), " &
    "14 (BC_1, GPIO(1), input, X), " &
    "15 (BC_1, *, internal, X)";
end DEMO_FPGA;
`;

// Boundary cells 0..15 as a capture would return them.
export const SAMPLE_CELLS = [1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0];
