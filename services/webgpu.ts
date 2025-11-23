// Add WebGPU global type declarations since they are missing in the environment
declare global {
  interface Navigator {
    gpu: GPU;
  }

  interface GPU {
    requestAdapter(): Promise<GPUAdapter | null>;
    getPreferredCanvasFormat(): string;
  }

  interface GPUAdapter {
    requestDevice(): Promise<GPUDevice>;
  }

  interface GPUDevice {
    createShaderModule(descriptor: { code: string }): GPUShaderModule;
    createComputePipeline(descriptor: any): GPUComputePipeline;
    createBuffer(descriptor: { size: number; usage: number }): GPUBuffer;
    createTexture(descriptor: any): GPUTexture;
    createSampler(descriptor?: any): GPUSampler;
    createBindGroup(descriptor: any): GPUBindGroup;
    createCommandEncoder(descriptor?: any): GPUCommandEncoder;
    queue: GPUQueue;
  }

  interface GPUQueue {
    writeBuffer(buffer: GPUBuffer, bufferOffset: number, data: BufferSource, dataOffset?: number, size?: number): void;
    copyExternalImageToTexture(source: { source: ImageBitmap | HTMLCanvasElement }, dest: { texture: GPUTexture }, copySize: number[]): void;
    submit(commandBuffers: GPUCommandBuffer[]): void;
  }

  interface GPUCanvasContext {
    configure(configuration: { device: GPUDevice; format: string; alphaMode?: string }): void;
    getCurrentTexture(): GPUTexture;
  }

  interface GPUComputePipeline {
    getBindGroupLayout(index: number): GPUBindGroupLayout;
  }

  interface GPUBindGroup {}
  interface GPUBuffer {}
  interface GPUSampler {}

  interface GPUTexture {
    createView(): GPUTextureView;
    destroy(): void;
  }

  interface GPUShaderModule {}

  interface GPUCommandEncoder {
    beginComputePass(descriptor?: any): GPUComputePassEncoder;
    copyTextureToTexture(source: { texture: GPUTexture }, dest: { texture: GPUTexture }, copySize: number[]): void;
    finish(): GPUCommandBuffer;
  }

  interface GPUComputePassEncoder {
    setPipeline(pipeline: GPUComputePipeline): void;
    setBindGroup(index: number, bindGroup: GPUBindGroup): void;
    dispatchWorkgroups(workgroupCountX: number, workgroupCountY?: number, workgroupCountZ?: number): void;
    end(): void;
  }

  interface GPUCommandBuffer {}
  interface GPUTextureView {}
  interface GPUBindGroupLayout {}

  var GPUBufferUsage: {
    readonly MAP_READ: number;
    readonly MAP_WRITE: number;
    readonly COPY_SRC: number;
    readonly COPY_DST: number;
    readonly INDEX: number;
    readonly VERTEX: number;
    readonly UNIFORM: number;
    readonly STORAGE: number;
    readonly INDIRECT: number;
    readonly QUERY_RESOLVE: number;
  };

  var GPUTextureUsage: {
    readonly COPY_SRC: number;
    readonly COPY_DST: number;
    readonly TEXTURE_BINDING: number;
    readonly STORAGE_BINDING: number;
    readonly RENDER_ATTACHMENT: number;
  };
}

export class ShaderRuntime {
  private adapter: GPUAdapter | null = null;
  private device: GPUDevice | null = null;
  private context: GPUCanvasContext | null = null;
  private pipeline: GPUComputePipeline | null = null;
  private bindGroup: GPUBindGroup | null = null;
  
  private bytecodeBuffer: GPUBuffer | null = null;
  private uniformBuffer: GPUBuffer | null = null;
  private ramBuffer: GPUBuffer | null = null; 
  private outputTexture: GPUTexture | null = null;
  
  // Font Resources
  private fontTexture: GPUTexture | null = null;
  private fontSampler: GPUSampler | null = null;
  
  private startTime: number = Date.now();
  private isSupported: boolean = true;
  
  // IO State
  private mouseX: number = 0;
  private mouseY: number = 0;
  private mouseClick: number = 0;
  private lastKey: number = 0;

  constructor() {}

  async init(canvas: HTMLCanvasElement): Promise<boolean> {
    if (!navigator.gpu) {
      this.isSupported = false;
      return false;
    }

    this.adapter = await navigator.gpu.requestAdapter();
    if (!this.adapter) {
        this.isSupported = false;
        return false;
    }

    this.device = await this.adapter.requestDevice();
    this.context = canvas.getContext('webgpu') as unknown as GPUCanvasContext;

    if (!this.device || !this.context) {
        this.isSupported = false;
        return false;
    }

    const format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device: this.device,
      format: format,
      alphaMode: 'premultiplied',
    });

    this.createFontTexture();
    await this.createPipeline();
    return true;
  }
  
  updateInput(x: number, y: number, click: number, key: number) {
      this.mouseX = x;
      this.mouseY = y;
      this.mouseClick = click;
      this.lastKey = key;
  }

  private createFontTexture() {
      if (!this.device) return;

      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Draw Grid 16x8 characters (ASCII 32-159)
      // 128px / 16 chars = 8px width
      // 128px / 8 rows = 16px height
      
      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'white';
      ctx.font = '13px monospace'; // slightly smaller to fit
      ctx.textBaseline = 'top';
      
      for(let i=0; i<128; i++) {
        // ASCII code offset by 32 usually, but let's just map 32-159 to 0-127 slots
        // Actually, let's map standard ASCII 32..127
        // i here represents the index in the grid 0..127
        // The Char Code it represents is i + 32
        const charCode = i + 32;
        const col = i % 16;
        const row = Math.floor(i / 16);
        const x = col * 8;
        const y = row * 16;
        ctx.fillText(String.fromCharCode(charCode), x + 1, y + 1);
      }

      this.fontTexture = this.device.createTexture({
          size: [128, 128],
          format: 'rgba8unorm',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
      });

      this.device.queue.copyExternalImageToTexture(
          { source: canvas },
          { texture: this.fontTexture },
          [128, 128]
      );

      this.fontSampler = this.device.createSampler({
          magFilter: 'linear',
          minFilter: 'linear',
      });
  }

  private getWGSL(): string {
    return `
      struct Uniforms {
        time: f32,
        width: f32,
        height: f32,
        mouseX: f32,
        mouseY: f32,
        mouseClick: f32,
        lastKey: f32,
        padding: f32,
      };

      @group(0) @binding(0) var<uniform> uniforms: Uniforms;
      @group(0) @binding(1) var<storage, read> bytecode: array<u32>;
      @group(0) @binding(2) var outputTex: texture_storage_2d<rgba8unorm, write>;
      @group(0) @binding(3) var<storage, read_write> ram: array<f32>;
      @group(0) @binding(4) var fontTex: texture_2d<f32>;
      @group(0) @binding(5) var fontSampler: sampler;

      fn get_uv(id: vec3<u32>) -> vec2<f32> {
         return vec2<f32>(f32(id.x) / uniforms.width, f32(id.y) / uniforms.height);
      }

      @compute @workgroup_size(8, 8)
      fn main(@builtin(global_invocation_id) id: vec3<u32>) {
        if (id.x >= u32(uniforms.width) || id.y >= u32(uniforms.height)) {
          return;
        }

        // --- VM CORE ---
        var stack: array<f32, 64>;
        var sp: u32 = 0u;
        var pc: u32 = 0u;
        var cycles: u32 = 0u;
        let MAX_CYCLES = 3000u; 
        let codeLen = arrayLength(&bytecode);

        var finalColor = vec4<f32>(0.0, 0.0, 0.0, 1.0);

        loop {
           if (pc >= codeLen || cycles > MAX_CYCLES) { break; }
           
           let op = bytecode[pc];
           pc += 1u;
           cycles += 1u;

           switch op {
              case 0u: { // PUSH
                 let valBits = bytecode[pc];
                 pc += 1u;
                 stack[sp] = bitcast<f32>(valBits);
                 sp += 1u;
              }
              case 1u: { // POP
                 if (sp > 0u) { sp -= 1u; }
              }
              case 2u: { // DUP
                 if (sp > 0u) {
                    stack[sp] = stack[sp - 1u];
                    sp += 1u;
                 }
              }
              case 3u: { // SWAP
                 if (sp >= 2u) {
                    let a = stack[sp - 1u];
                    let b = stack[sp - 2u];
                    stack[sp - 1u] = b;
                    stack[sp - 2u] = a;
                 }
              }
              case 10u: { // ADD
                 if (sp >= 2u) {
                    sp -= 1u;
                    stack[sp - 1u] += stack[sp];
                 }
              }
              case 11u: { // SUB
                 if (sp >= 2u) {
                    sp -= 1u;
                    stack[sp - 1u] -= stack[sp];
                 }
              }
              case 12u: { // MUL
                 if (sp >= 2u) {
                    sp -= 1u;
                    stack[sp - 1u] *= stack[sp];
                 }
              }
              case 13u: { // DIV
                 if (sp >= 2u) {
                    sp -= 1u;
                    stack[sp - 1u] /= stack[sp];
                 }
              }
              case 14u: { // SIN
                 if (sp >= 1u) {
                    stack[sp - 1u] = sin(stack[sp - 1u]);
                 }
              }
              case 15u: { // COS
                 if (sp >= 1u) {
                    stack[sp - 1u] = cos(stack[sp - 1u]);
                 }
              }
              case 17u: { // ABS
                 if (sp >= 1u) {
                    stack[sp - 1u] = abs(stack[sp - 1u]);
                 }
              }
              case 18u: { // SQRT
                 if (sp >= 1u) {
                    stack[sp - 1u] = sqrt(stack[sp - 1u]);
                 }
              }
              case 22u: { // STEP
                 if (sp >= 2u) {
                    sp -= 1u;
                    stack[sp - 1u] = step(stack[sp - 1u], stack[sp]);
                 }
              }
              
              // Comparators
              case 30u: { // EQ
                 if (sp >= 2u) {
                    sp -= 1u;
                    let b = stack[sp];
                    let a = stack[sp - 1u];
                    if (abs(a - b) < 0.0001) { stack[sp - 1u] = 1.0; } else { stack[sp - 1u] = 0.0; }
                 }
              }
              case 31u: { // LT
                 if (sp >= 2u) {
                    sp -= 1u;
                    if (stack[sp - 1u] < stack[sp]) { stack[sp - 1u] = 1.0; } else { stack[sp - 1u] = 0.0; }
                 }
              }
              case 32u: { // GT
                 if (sp >= 2u) {
                    sp -= 1u;
                    if (stack[sp - 1u] > stack[sp]) { stack[sp - 1u] = 1.0; } else { stack[sp - 1u] = 0.0; }
                 }
              }

              // Control Flow
              case 35u: { // JMP
                 if (sp >= 1u) {
                     sp -= 1u;
                     pc = u32(stack[sp]);
                 }
              }
              case 36u: { // JZ
                 if (sp >= 2u) {
                     sp -= 1u;
                     let target = u32(stack[sp]);
                     sp -= 1u;
                     let cond = stack[sp];
                     if (abs(cond) < 0.0001) { pc = target; }
                 }
              }
              case 37u: { // JNZ
                 if (sp >= 2u) {
                     sp -= 1u;
                     let target = u32(stack[sp]);
                     sp -= 1u;
                     let cond = stack[sp];
                     if (abs(cond) > 0.0001) { pc = target; }
                 }
              }

              // IO
              case 40u: { // UV
                 let uv = get_uv(id);
                 stack[sp] = uv.x;
                 sp += 1u;
                 stack[sp] = uv.y;
                 sp += 1u;
              }
              case 41u: { // TIME
                 stack[sp] = uniforms.time;
                 sp += 1u;
              }
              
              case 50u: { // LOAD
                 if (sp >= 1u) {
                     let addr = u32(stack[sp - 1u]);
                     if (addr < 4096u) {
                        stack[sp - 1u] = ram[addr];
                     } else {
                        stack[sp - 1u] = 0.0;
                     }
                 }
              }
              case 51u: { // STORE
                 if (sp >= 2u) {
                     sp -= 1u;
                     let addr = u32(stack[sp]);
                     sp -= 1u;
                     let val = stack[sp];
                     if (addr < 4096u) {
                         ram[addr] = val;
                     }
                 }
              }

              case 60u: { // MOUSE_X
                  stack[sp] = uniforms.mouseX;
                  sp += 1u;
              }
              case 61u: { // MOUSE_Y
                  stack[sp] = uniforms.mouseY;
                  sp += 1u;
              }
              case 62u: { // MOUSE_CLICK
                  stack[sp] = uniforms.mouseClick;
                  sp += 1u;
              }
              case 63u: { // KEY
                  stack[sp] = uniforms.lastKey;
                  sp += 1u;
              }

              case 70u: { // FONT (char, u, v) -> intensity
                  if (sp >= 3u) {
                      sp -= 1u;
                      let v_in = stack[sp]; // 0..1 inside cell
                      sp -= 1u;
                      let u_in = stack[sp]; // 0..1 inside cell
                      sp -= 1u;
                      let charCode = u32(stack[sp]);
                      
                      // Map charCode to Grid
                      let charIndex = charCode - 32u;
                      if (charIndex >= 128u) { charIndex = 0u; } // Safety
                      
                      let gridCol = f32(charIndex % 16u);
                      let gridRow = f32(charIndex / 16u);
                      
                      let atlasU = (gridCol + u_in) / 16.0;
                      let atlasV = (gridRow + v_in) / 8.0;
                      
                      let val = textureSampleLevel(fontTex, fontSampler, vec2<f32>(atlasU, atlasV), 0.0).r;
                      stack[sp] = val;
                      sp += 1u;
                  }
              }

              case 99u: { // COLOR
                 if (sp >= 4u) {
                    let a = stack[sp - 1u];
                    let b = stack[sp - 2u];
                    let g = stack[sp - 3u];
                    let r = stack[sp - 4u];
                    finalColor = vec4<f32>(r, g, b, a);
                    // Force break
                    pc = codeLen + 1u;
                 }
              }
              
              // Bitwise Operations
              case 120u: { // BIT_SHL
                 if (sp >= 2u) {
                    sp -= 1u;
                    let shift = u32(stack[sp]);
                    let val = u32(stack[sp - 1u]);
                    stack[sp - 1u] = f32(val << shift);
                 }
              }
              case 121u: { // BIT_SHR
                 if (sp >= 2u) {
                    sp -= 1u;
                    let shift = u32(stack[sp]);
                    let val = u32(stack[sp - 1u]);
                    stack[sp - 1u] = f32(val >> shift);
                 }
              }
              case 122u: { // BIT_AND
                 if (sp >= 2u) {
                    sp -= 1u;
                    let b = u32(stack[sp]);
                    let a = u32(stack[sp - 1u]);
                    stack[sp - 1u] = f32(a & b);
                 }
              }
              case 123u: { // BIT_OR
                 if (sp >= 2u) {
                    sp -= 1u;
                    let b = u32(stack[sp]);
                    let a = u32(stack[sp - 1u]);
                    stack[sp - 1u] = f32(a | b);
                 }
              }
              case 124u: { // BIT_XOR
                 if (sp >= 2u) {
                    sp -= 1u;
                    let b = u32(stack[sp]);
                    let a = u32(stack[sp - 1u]);
                    stack[sp - 1u] = f32(a ^ b);
                 }
              }
              case 125u: { // BIT_NOT
                 if (sp >= 1u) {
                    let a = u32(stack[sp - 1u]);
                    stack[sp - 1u] = f32(~a);
                 }
              }

              default: {}
           }
        }
        
        textureStore(outputTex, id.xy, finalColor);
      }
    `;
  }

  private async createPipeline() {
    if (!this.device) return;

    const shaderModule = this.device.createShaderModule({
      code: this.getWGSL(),
    });

    this.pipeline = this.device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: shaderModule,
        entryPoint: 'main',
      },
    });

    // Uniforms: time, w, h, mx, my, click, key, pad
    this.uniformBuffer = this.device.createBuffer({
        size: 32, 
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // RAM: 4096 floats (16KB)
    this.ramBuffer = this.device.createBuffer({
        size: 4096 * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC, 
    });
  }

  updateBytecode(bytecode: number[]) {
    if (!this.device || !this.pipeline) return;

    // Create Bytecode Buffer
    const paddedSize = Math.ceil(bytecode.length / 4) * 4 * 4; 
    const byteSize = Math.max(paddedSize, 16); 

    const buffer = this.device.createBuffer({
        size: byteSize,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });

    this.device.queue.writeBuffer(buffer, 0, new Uint32Array(bytecode));
    this.bytecodeBuffer = buffer;
    this.bindGroup = null; 
  }

  resize(width: number, height: number) {
     if (!this.device || !this.context) return;
     
     if (this.outputTexture) this.outputTexture.destroy();
     
     this.outputTexture = this.device.createTexture({
        size: [width, height],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
     });
     
     this.bindGroup = null; 
  }

  render(width: number, height: number) {
    if (!this.isSupported || !this.device || !this.pipeline || !this.context || !this.bytecodeBuffer || !this.outputTexture || !this.uniformBuffer || !this.ramBuffer || !this.fontTexture || !this.fontSampler) return;

    // Update Uniforms
    const time = (Date.now() - this.startTime) / 1000.0;
    const uniformData = new Float32Array([
        time, 
        width, 
        height, 
        this.mouseX,
        this.mouseY,
        this.mouseClick,
        this.lastKey, 
        0.0 // padding
    ]);
    this.device.queue.writeBuffer(this.uniformBuffer, 0, uniformData);

    // Create BindGroup if needed
    if (!this.bindGroup) {
        this.bindGroup = this.device.createBindGroup({
            layout: this.pipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: this.uniformBuffer } },
                { binding: 1, resource: { buffer: this.bytecodeBuffer } },
                { binding: 2, resource: this.outputTexture.createView() },
                { binding: 3, resource: { buffer: this.ramBuffer } },
                { binding: 4, resource: this.fontTexture.createView() },
                { binding: 5, resource: this.fontSampler },
            ],
        });
    }

    const commandEncoder = this.device.createCommandEncoder();
    const passEncoder = commandEncoder.beginComputePass();
    passEncoder.setPipeline(this.pipeline);
    passEncoder.setBindGroup(0, this.bindGroup);
    passEncoder.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
    passEncoder.end();

    const canvasTexture = this.context.getCurrentTexture();
    commandEncoder.copyTextureToTexture(
        { texture: this.outputTexture },
        { texture: canvasTexture },
        [width, height]
    );

    this.device.queue.submit([commandEncoder.finish()]);
  }
}