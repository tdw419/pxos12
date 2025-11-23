import { OpCode } from '../constants';

// Helper to convert float to u32 representation for bytecode
const floatToU32 = (val: number): number => {
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, val, true); // little-endian
  return view.getUint32(0, true);
};

export class ShaderCompiler {
  
  static compile(language: 'assembly' | 'math', code: string): number[] {
    if (language === 'assembly') {
      return this.compileAssembly(code);
    } else {
      return this.compileMath(code);
    }
  }

  private static compileAssembly(code: string): number[] {
    const lines = code.split('\n');
    const labels: Record<string, number> = {};
    const instructions: { cmd: string, arg?: string }[] = [];
    
    // Pass 1: Parse instructions and find labels
    let instructionCount = 0;
    
    for (const line of lines) {
      const cleanLine = line.split('//')[0].trim();
      if (!cleanLine) continue;

      const parts = cleanLine.split(/\s+/);
      const command = parts[0];

      if (command === 'LABEL') {
        const labelName = parts[1];
        if (labelName) {
           labels[labelName] = instructionCount;
        }
        continue;
      }

      const arg = parts.length > 1 ? parts[1] : undefined;
      instructions.push({ cmd: command.toUpperCase(), arg });
      
      // Calculate instruction size
      // Most ops are 1 u32.
      // PUSH is 2 u32s (OP + VAL).
      if (command.toUpperCase() === 'PUSH') {
        instructionCount += 2;
      } else {
        instructionCount += 1;
      }
    }

    // Pass 2: Emit bytecode
    const bytecode: number[] = [];

    for (const inst of instructions) {
      const { cmd, arg } = inst;

      if (cmd === 'PUSH') {
        bytecode.push(OpCode.PUSH);
        
        // Check if arg is a label
        if (arg && labels.hasOwnProperty(arg)) {
             // Push the address of the label
             const addr = labels[arg];
             bytecode.push(floatToU32(addr));
        } else {
             const val = parseFloat(arg || '0');
             if (isNaN(val)) throw new Error(`Invalid PUSH value: ${arg}`);
             bytecode.push(floatToU32(val));
        }
      } else if (cmd in OpCode) {
        // @ts-ignore
        bytecode.push(OpCode[cmd]);
      } else if (['^', '&', '|', '~', '<<', '>>'].includes(cmd)) {
        // Map symbols to OpCodes for assembly view if used
        const symMap: Record<string, OpCode> = {
          '^': OpCode.BIT_XOR,
          '&': OpCode.BIT_AND,
          '|': OpCode.BIT_OR,
          '~': OpCode.BIT_NOT,
          '<<': OpCode.BIT_SHL,
          '>>': OpCode.BIT_SHR,
        };
        bytecode.push(symMap[cmd]);
      } else {
        // Shorthand number check
        const val = parseFloat(cmd);
        if (!isNaN(val)) {
            bytecode.push(OpCode.PUSH);
            bytecode.push(floatToU32(val));
        } else {
            console.warn(`Unknown instruction: ${cmd}`);
        }
      }
    }

    return bytecode;
  }

  // Simple RPN-like parser for the "Math" language
  private static compileMath(code: string): number[] {
    const tokens = code.split(/\s+/);
    const bytecode: number[] = [];

    // Basic mapping of tokens to ops
    const tokenMap: Record<string, OpCode> = {
      '+': OpCode.ADD,
      '-': OpCode.SUB,
      '*': OpCode.MUL,
      '/': OpCode.DIV,
      'sin': OpCode.SIN,
      'cos': OpCode.COS,
      'tan': OpCode.TAN,
      'abs': OpCode.ABS,
      'max': OpCode.MAX,
      'min': OpCode.MIN,
      'pow': OpCode.POW,
      't': OpCode.TIME,
      'time': OpCode.TIME,
      'COLOR': OpCode.COLOR,
      'mix': OpCode.MIX,
      'load': OpCode.LOAD,
      'store': OpCode.STORE,
      'mouse_x': OpCode.MOUSE_X,
      'mouse_y': OpCode.MOUSE_Y,
      'click': OpCode.MOUSE_CLICK,
      'key': OpCode.KEY,
      'font': OpCode.FONT,
      
      // Bitwise operators
      '<<': OpCode.BIT_SHL,
      '>>': OpCode.BIT_SHR,
      '&': OpCode.BIT_AND,
      '|': OpCode.BIT_OR,
      '^': OpCode.BIT_XOR,
      '~': OpCode.BIT_NOT,
    };

    for (const token of tokens) {
      if (!token) continue;
      
      if (token === 'x') {
        bytecode.push(OpCode.UV); // u, v
        bytecode.push(OpCode.POP); // u
      } else if (token === 'y') {
        bytecode.push(OpCode.UV); // u, v
        bytecode.push(OpCode.SWAP); // v, u
        bytecode.push(OpCode.POP); // v
      } else if (token in tokenMap) {
        bytecode.push(tokenMap[token]);
      } else {
        // Try number
        const val = parseFloat(token);
        if (!isNaN(val)) {
          bytecode.push(OpCode.PUSH);
          bytecode.push(floatToU32(val));
        } else {
           // Ignore comments or unknown
           if(token.startsWith('//')) break;
        }
      }
    }
    return bytecode;
  }
}