import React from 'react';

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}

const CodeEditor: React.FC<CodeEditorProps> = ({ value, onChange, error }) => {
  return (
    <div className="flex flex-col h-full bg-gpu-panel border-r border-gray-800">
      <div className="flex items-center px-4 py-3 border-b border-gray-800 bg-[#1e222b]">
        <div className="flex space-x-2">
           <div className="w-3 h-3 rounded-full bg-red-500"></div>
           <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
           <div className="w-3 h-3 rounded-full bg-green-500"></div>
        </div>
        <span className="ml-4 text-xs font-mono text-gray-400">shader_program.vm</span>
      </div>
      
      <div className="relative flex-1 overflow-hidden">
        <textarea
          className="absolute inset-0 w-full h-full bg-[#161920] text-gray-300 font-mono text-sm p-4 resize-none focus:outline-none focus:ring-0 leading-relaxed selection:bg-gpu-accent selection:text-black"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
        />
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-900/20 border-t border-red-900/50 text-red-400 text-xs font-mono">
          Errors: {error}
        </div>
      )}
      
      <div className="px-4 py-2 bg-[#1e222b] border-t border-gray-800 text-xs text-gray-500 font-mono flex justify-between">
         <span>Ln {value.split('\n').length}, Col 1</span>
         <span>UTF-8</span>
      </div>
    </div>
  );
};

export default CodeEditor;