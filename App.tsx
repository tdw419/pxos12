import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ShaderRuntime } from './services/webgpu';
import { ShaderCompiler } from './services/compiler';
import { LANGUAGE_PRESETS } from './constants';
import CodeEditor from './components/CodeEditor';

const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<ShaderRuntime>(new ShaderRuntime());
  const requestRef = useRef<number>();
  
  const [code, setCode] = useState(LANGUAGE_PRESETS.math.code);
  const [language, setLanguage] = useState<'assembly' | 'math'>('math');
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [activePreset, setActivePreset] = useState('math');
  const [compiledSize, setCompiledSize] = useState(0);

  // Initialize WebGPU
  useEffect(() => {
    const init = async () => {
      if (canvasRef.current) {
        const success = await runtimeRef.current.init(canvasRef.current);
        if (success) {
           setIsReady(true);
        } else {
           setError("WebGPU not supported or initialization failed.");
        }
      }
    };
    init();
  }, []);

  // Compile and Update Shader
  const compileAndRun = useCallback(() => {
     try {
       const bytecode = ShaderCompiler.compile(language, code);
       runtimeRef.current.updateBytecode(bytecode);
       setCompiledSize(bytecode.length * 4);
       setError(null);
     } catch (e: any) {
       setError(e.message);
     }
  }, [code, language]);

  // Initial compilation when ready
  useEffect(() => {
    if (isReady) {
        compileAndRun();
    }
  }, [isReady, compileAndRun]);

  // Animation Loop
  const animate = useCallback(() => {
    if (isReady && canvasRef.current) {
        const width = canvasRef.current.width;
        const height = canvasRef.current.height;
        runtimeRef.current.render(width, height);
    }
    requestRef.current = requestAnimationFrame(animate);
  }, [isReady]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(requestRef.current!);
  }, [animate]);

  // Handle Resizing
  useEffect(() => {
    const handleResize = () => {
        if (canvasRef.current) {
             const parent = canvasRef.current.parentElement;
             if (parent) {
                 canvasRef.current.width = parent.clientWidth;
                 canvasRef.current.height = parent.clientHeight;
                 runtimeRef.current.resize(parent.clientWidth, parent.clientHeight);
             }
        }
    };
    window.addEventListener('resize', handleResize);
    handleResize(); // Init size
    return () => window.removeEventListener('resize', handleResize);
  }, [isReady]);

  // Input Handling
  const handleMouseMove = (e: React.MouseEvent) => {
      if (canvasRef.current) {
          const rect = canvasRef.current.getBoundingClientRect();
          const x = (e.clientX - rect.left) / rect.width;
          const y = (e.clientY - rect.top) / rect.height;
          // Send existing state, only updating mouse pos
          runtimeRef.current.updateInput(x, y, e.buttons > 0 ? 1 : 0, runtimeRef.current['lastKey']);
      }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
     handleMouseMove(e);
     runtimeRef.current.updateInput(
         runtimeRef.current['mouseX'], 
         runtimeRef.current['mouseY'], 
         1,
         runtimeRef.current['lastKey']
     );
  };
  
  const handleMouseUp = (e: React.MouseEvent) => {
     handleMouseMove(e);
     runtimeRef.current.updateInput(
         runtimeRef.current['mouseX'], 
         runtimeRef.current['mouseY'], 
         0,
         runtimeRef.current['lastKey']
     );
  };
  
  // Keyboard Handling
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
        // Only input if not focused on editor? Or global?
        // Let's make it global but ignore if in editor and holding Ctrl/Meta (for copy/paste)
        // For this demo, let's just capture standard keys.
        
        // Prevent default only for some keys to allow reloading page
        if (['Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
             e.preventDefault();
        }

        const charCode = e.key.length === 1 ? e.key.charCodeAt(0) : 0;
        let finalCode = charCode;
        
        // Special mapping if needed, but ASCII works for basic alphanumeric
        if (e.key === 'Backspace') finalCode = 8;
        if (e.key === 'Enter') finalCode = 13;
        
        runtimeRef.current.updateInput(
            runtimeRef.current['mouseX'],
            runtimeRef.current['mouseY'],
            runtimeRef.current['mouseClick'],
            finalCode
        );
    };

    const handleKeyUp = (e: KeyboardEvent) => {
        runtimeRef.current.updateInput(
            runtimeRef.current['mouseX'],
            runtimeRef.current['mouseY'],
            runtimeRef.current['mouseClick'],
            0 // Release key
        );
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  const loadPreset = (key: string) => {
    const preset = LANGUAGE_PRESETS[key as keyof typeof LANGUAGE_PRESETS];
    if (preset) {
        setCode(preset.code);
        setLanguage(key === 'math' ? 'math' : 'assembly');
        setActivePreset(key);
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-gpu-dark text-white font-sans selection:bg-gpu-accent selection:text-black">
      {/* Sidebar / Controls */}
      <div className="w-64 bg-[#0f1115] border-r border-gray-800 flex flex-col z-10 shadow-xl">
        <div className="p-6 border-b border-gray-800">
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-gpu-accent to-blue-400">
                ShaderVM
            </h1>
            <p className="text-xs text-gray-500 mt-2">GPU Bytecode Runtime</p>
        </div>

        <div className="p-4 flex-1 overflow-y-auto">
            <div className="mb-6">
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Language Mode</h3>
                <div className="flex bg-[#161920] p-1 rounded-lg border border-gray-800">
                    <button 
                        onClick={() => setLanguage('math')}
                        className={`flex-1 py-1.5 text-xs rounded-md transition-colors ${language === 'math' ? 'bg-gray-700 text-white shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
                    >
                        Math
                    </button>
                    <button 
                        onClick={() => setLanguage('assembly')}
                        className={`flex-1 py-1.5 text-xs rounded-md transition-colors ${language === 'assembly' ? 'bg-gray-700 text-white shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
                    >
                        Assembly
                    </button>
                </div>
            </div>

            <div className="mb-6">
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Presets</h3>
                <div className="space-y-2">
                    {Object.entries(LANGUAGE_PRESETS).map(([key, preset]) => (
                        <button
                            key={key}
                            onClick={() => loadPreset(key)}
                            className={`w-full text-left p-3 rounded-lg border transition-all duration-200 group relative overflow-hidden ${activePreset === key ? 'bg-gpu-accent-dim border-gpu-accent/30 text-white' : 'bg-[#161920] border-gray-800 text-gray-400 hover:border-gray-600'}`}
                        >
                            <div className="relative z-10">
                                <div className="font-medium text-sm">{preset.name}</div>
                                <div className="text-[10px] opacity-70 mt-1 truncate">{preset.description}</div>
                            </div>
                            {activePreset === key && <div className="absolute inset-0 bg-gpu-accent/5 z-0"></div>}
                        </button>
                    ))}
                </div>
            </div>

            <div className="mt-auto">
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">VM Status</h3>
                <div className="bg-[#161920] rounded-lg border border-gray-800 p-3 space-y-2">
                    <div className="flex justify-between text-xs">
                        <span className="text-gray-500">Status</span>
                        <span className={isReady ? "text-gpu-accent" : "text-red-500"}>{isReady ? "Running" : "Offline"}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                        <span className="text-gray-500">Bytecode Size</span>
                        <span className="font-mono text-gray-300">{compiledSize} bytes</span>
                    </div>
                    <div className="flex justify-between text-xs">
                        <span className="text-gray-500">Backend</span>
                        <span className="font-mono text-gray-300">WGSL / Compute</span>
                    </div>
                </div>
            </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col md:flex-row">
          
          {/* Editor Pane */}
          <div className="flex-1 h-1/2 md:h-full relative z-0">
             <CodeEditor value={code} onChange={setCode} error={error} />
          </div>

          {/* Preview Pane */}
          <div className="flex-1 h-1/2 md:h-full bg-black relative flex items-center justify-center overflow-hidden border-t md:border-t-0 md:border-l border-gray-800">
             <div className="absolute top-4 left-4 z-10 pointer-events-none">
                 <div className="px-3 py-1 bg-black/50 backdrop-blur-md rounded-full border border-white/10 text-xs font-mono text-white/70">
                    OUTPUT
                 </div>
             </div>
             
             {!isReady && !error && (
                 <div className="text-gray-500 font-mono text-sm animate-pulse">Initializing WebGPU...</div>
             )}
             
             {/* The Canvas */}
             <div className="w-full h-full relative cursor-crosshair">
                 <canvas 
                    ref={canvasRef} 
                    className="block w-full h-full object-cover" 
                    onMouseMove={handleMouseMove}
                    onMouseDown={handleMouseDown}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseUp}
                    tabIndex={0}
                 />
             </div>
          </div>
      </div>
    </div>
  );
};

export default App;