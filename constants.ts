// The Instruction Set Architecture (ISA) for our GPU VM
export enum OpCode {
  PUSH = 0,      // Push immediate float value
  POP = 1,       // Pop discard
  DUP = 2,       // Duplicate top of stack
  SWAP = 3,      // Swap top 2

  // Math
  ADD = 10,
  SUB = 11,
  MUL = 12,
  DIV = 13,
  SIN = 14,
  COS = 15,
  TAN = 16,
  ABS = 17,
  SQRT = 18,
  POW = 19,
  MAX = 20,
  MIN = 21,
  STEP = 22,    // step(edge, x)
  MIX = 23,     // mix(x, y, a)

  // Comparison & Logic
  EQ = 30,      // a == b ? 1 : 0
  LT = 31,      // a < b ? 1 : 0
  GT = 32,      // a > b ? 1 : 0
  
  // Control Flow
  JMP = 35,     // Jump to absolute address
  JZ = 36,      // Jump if Zero (pop stack, if 0 jump)
  JNZ = 37,     // Jump if Not Zero

  // Inputs / Graphics
  UV = 40,      // Push uv.x, uv.y
  TIME = 41,    // Push time
  
  // Memory (RAM)
  LOAD = 50,    // Pop addr, push RAM[addr]
  STORE = 51,   // Pop val, Pop addr, RAM[addr] = val

  // IO
  MOUSE_X = 60,
  MOUSE_Y = 61,
  MOUSE_CLICK = 62,
  KEY = 63,     // Push last key code pressed
  
  // Special
  FONT = 70,    // Pop char, u, v -> push pixel intensity

  // Output
  COLOR = 99,   // Consumes r, g, b, a and returns (terminates)

  // Bitwise Operations
  BIT_SHL = 120, // a << b
  BIT_SHR = 121, // a >> b
  BIT_AND = 122, // a & b
  BIT_OR = 123,  // a | b
  BIT_XOR = 124, // a ^ b
  BIT_NOT = 125  // ~a
}

export const LANGUAGE_PRESETS = {
  terminal: {
    name: "Pixel OS (Terminal v1.0)",
    description: "Full GPU-OS. Supports Typing, Backspace, and Enter. Uses bitwise packing for VRAM.",
    code: `// --- PIXEL OS TERMINAL v1.0 ---
// Memory Map:
// [0]: Cursor Position
// [1]: Last Key (Debounce)
// [100..]: VRAM Buffer

// 1. CPU PHASE (Pixel 0,0 only)
UV
PUSH 0
EQ
JNZ CHECK_Y
JMP DISPLAY

LABEL CHECK_Y
UV
SWAP
POP
PUSH 0
EQ
JNZ CPU
JMP DISPLAY

LABEL CPU
KEY
PUSH 0
EQ
JZ PROCESS_KEY
JMP END_CPU

LABEL PROCESS_KEY
// Debounce: Check if same as LastKey
KEY
PUSH 1
LOAD
EQ
JNZ END_CPU

// New Key Detected
// Check Backspace (8)
KEY
PUSH 8
EQ
JNZ BACKSPACE

// Check Enter (13)
KEY
PUSH 13
EQ
JNZ ENTER

// Normal Character
KEY
PUSH 100 // VRAM Start
PUSH 0
LOAD // Cursor
ADD
SWAP // Stack: [Addr, Char]

// Pack Color: Char | (1 << 8) -> Green
PUSH 1
PUSH 8
<<
|
SWAP
STORE // RAM[Addr] = Packed

// Increment Cursor
PUSH 0
LOAD
PUSH 1
ADD
PUSH 0
STORE
JMP STORE_LAST

LABEL BACKSPACE
PUSH 0
LOAD
PUSH 0
EQ
JNZ STORE_LAST // Ignor if cursor 0
// Dec Cursor
PUSH 0
LOAD
PUSH 1
SUB
PUSH 0
STORE
// Clear Char at new cursor
PUSH 0
LOAD
PUSH 100
ADD
PUSH 0
STORE
JMP STORE_LAST

LABEL ENTER
// Newline: Round Cursor up to next multiple of 40
PUSH 0
LOAD
PUSH 40
DIV
FLOOR
PUSH 1
ADD
PUSH 40
MUL
PUSH 0
STORE
JMP STORE_LAST

LABEL STORE_LAST
KEY
PUSH 1
STORE

LABEL END_CPU
// Key Release Check
KEY
PUSH 0
EQ
JZ HALT
PUSH 0
PUSH 1
STORE

LABEL HALT
PUSH 0
PUSH 0
PUSH 0
PUSH 1
COLOR // CPU Sleeps

// 2. DISPLAY PHASE
LABEL DISPLAY

// Calculate Grid Coords (40x20)
UV
PUSH 40
MUL
FLOOR // GridX

UV
SWAP
POP
PUSH 20
MUL
FLOOR // GridY

// Calc VRAM Index: Y * 40 + X
DUP
PUSH 40
MUL
SWAP
ADD
PUSH 100
ADD
LOAD // Load Packed Cell

// Unpack Char: Cell & 255
DUP
PUSH 255
&

// FONT RENDER
// Get Local UV
UV
PUSH 40
MUL
FRACT
UV
SWAP
POP
PUSH 20
MUL
FRACT

FONT // Stack: [Packed, Intensity]

// Unpack Color: (Cell >> 8) & 255
SWAP
PUSH 8
>>
PUSH 255
&

// Apply Color
// If Color == 1 (Green)
DUP
PUSH 1
EQ
JNZ GREEN
// Else White
JMP WHITE

LABEL GREEN
POP
// Stack: [Intensity]
DUP // G
PUSH 0 // R
SWAP // G
PUSH 0 // B
PUSH 1 // A
COLOR

LABEL WHITE
// Stack: [Intensity]
DUP
DUP
DUP
PUSH 1
COLOR`
  },
  bitwise: {
    name: "Bitwise Logic Demo",
    description: "Visualizing binary operations (XOR texture) on pixel coordinates.",
    code: `// XOR Texture Pattern
// Visualizes (X ^ Y)

UV
PUSH 256
MUL
FLOOR // X (0..255)

UV
SWAP
POP
PUSH 256
MUL
FLOOR // Y (0..255)

// Stack: [X, Y]
^  // Bitwise XOR

// Normalize (0..255) -> (0..1)
PUSH 256
DIV

// Output Grayscale
DUP // R
DUP // G
DUP // B
PUSH 1
COLOR`
  },
  assembly: {
    name: "Shader Assembly",
    description: "Low-level stack manipulation. The raw bytecode language.",
    code: `// Simple Gradient
UV          // Stack: [u, v]
POP         // Stack: [u]
DUP         // Stack: [u, u]
PUSH 0.5    // Stack: [u, u, 0.5]
ADD         // Stack: [u, u+0.5]
SIN         // Stack: [u, sin(u+0.5)]
ABS         // Stack: [u, abs(sin...)]
PUSH 1.0    // Stack: [u, G, 1.0] (Blue)
PUSH 1.0    // Stack: [u, G, 1.0, 1.0] (Alpha)
COLOR       // Output (R=u, G=calc, B=1, A=1)`
  },
  kernel: {
    name: "Micro Kernel OS",
    description: "Simple interactive OS. Pixel 0,0 acts as CPU managing Window state.",
    code: `// --- MICRO KERNEL OS ---
// Memory: [0] WinX, [1] WinY

// 1. CPU
UV
PUSH 0
EQ
JNZ CHECK_Y
JMP DISPLAY

LABEL CHECK_Y
UV
SWAP
POP
PUSH 0
EQ
JNZ CPU
JMP DISPLAY

LABEL CPU
// Mouse Interaction
MOUSE_CLICK
PUSH 0
EQ
JNZ HALT

// Update Window Pos
MOUSE_X
PUSH 0
STORE
MOUSE_Y
PUSH 1
STORE

LABEL HALT
PUSH 0
PUSH 0
PUSH 0
PUSH 1
COLOR

// 2. DISPLAY
LABEL DISPLAY
PUSH 0
LOAD // WinX
PUSH 1
LOAD // WinY
POP; POP // Clear for background

// Draw Background
PUSH 0.2
PUSH 0.1
PUSH 0.1

// Draw Window
UV
PUSH 1
LOAD
SUB
ABS
PUSH 0.1
LT

UV
SWAP
POP
PUSH 0
LOAD
SUB
ABS
PUSH 0.1
LT

ADD
PUSH 2
EQ
JNZ WINDOW
JMP OUT

LABEL WINDOW
POP; POP; POP
PUSH 1.0; PUSH 1.0; PUSH 1.0

LABEL OUT
PUSH 1.0
COLOR`
  },
  math: {
    name: "Math Expressions",
    description: "High-level math expressions (RPN style).",
    code: `// Plasma Effect (RPN)
// Syntax: value value OP

x 10 * t + sin   // R
y 10 * t + cos   // G
x y *            // B
1                // Alpha
COLOR`
  }
};