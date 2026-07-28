'use client';

import { useState } from 'react';

export default function Home() {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    llm_provider: 'openai',
    vector_db: 'chromadb',
    chunk_strategy: 'recursive',
    include_api_key: true
  });

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    
    try {
      // Connect to local FastAPI backend
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (!response.ok) {
        throw new Error('Falha na geração do template');
      }

      // Handle the file download
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      // Extract filename if provided, else use default
      const contentDisposition = response.headers.get('content-disposition');
      let filename = 'rag_script.py';
      if (contentDisposition && contentDisposition.indexOf('filename=') !== -1) {
        filename = contentDisposition.split('filename=')[1].replace(/['"]/g, '');
      }
      
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error(error);
      alert("Erro ao gerar o template. Verifique se o back-end está rodando (localhost:8000).");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      
      {/* Background decorations */}
      <div className="absolute top-1/4 left-1/4 w-72 h-72 bg-purple-600 rounded-full mix-blend-multiply filter blur-[80px] opacity-30 animate-blob"></div>
      <div className="absolute top-1/3 right-1/4 w-72 h-72 bg-pink-600 rounded-full mix-blend-multiply filter blur-[80px] opacity-30 animate-blob animation-delay-2000"></div>

      <div className="max-w-3xl w-full z-10">
        {/* Header Section */}
        <div className="text-center mb-10">
          <h1 className="text-5xl font-extrabold tracking-tight mb-4 bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-500">
            RAG Template Generator
          </h1>
          <p className="text-lg text-[var(--color-text-muted)]">
            Configure seu pipeline Retrieval-Augmented Generation em segundos e baixe o código pronto para rodar.
          </p>
        </div>

        {/* Glassmorphism Form Card */}
        <div className="glass-panel rounded-2xl p-8 sm:p-10">
          <form onSubmit={handleSubmit} className="space-y-6">
            
            {/* LLM Provider */}
            <div>
              <label className="block text-sm font-medium mb-2 text-gray-200" htmlFor="llm_provider">
                Provider do LLM
              </label>
              <select 
                id="llm_provider"
                name="llm_provider" 
                value={formData.llm_provider}
                onChange={handleChange}
                className="w-full glass-input rounded-xl p-4 appearance-none"
              >
                <option value="openai" className="bg-slate-800">OpenAI (GPT-4 / GPT-3.5)</option>
                <option value="anthropic" className="bg-slate-800">Anthropic (Claude 3)</option>
              </select>
            </div>

            {/* Vector DB */}
            <div>
              <label className="block text-sm font-medium mb-2 text-gray-200" htmlFor="vector_db">
                Banco Vetorial
              </label>
              <select 
                id="vector_db"
                name="vector_db" 
                value={formData.vector_db}
                onChange={handleChange}
                className="w-full glass-input rounded-xl p-4 appearance-none"
              >
                <option value="chromadb" className="bg-slate-800">ChromaDB (Local, Open Source)</option>
                <option value="faiss" className="bg-slate-800">FAISS (Facebook AI Similarity Search)</option>
              </select>
            </div>

            {/* Chunk Strategy */}
            <div>
              <label className="block text-sm font-medium mb-2 text-gray-200" htmlFor="chunk_strategy">
                Estratégia de Chunking
              </label>
              <select 
                id="chunk_strategy"
                name="chunk_strategy" 
                value={formData.chunk_strategy}
                onChange={handleChange}
                className="w-full glass-input rounded-xl p-4 appearance-none"
              >
                <option value="recursive" className="bg-slate-800">Recursive Character Splitter (Recomendado)</option>
                <option value="character" className="bg-slate-800">Character Splitter (Básico)</option>
              </select>
            </div>

            {/* API Key inclusion */}
            <div className="flex items-center space-x-3 pt-2">
              <input 
                type="checkbox" 
                id="include_api_key"
                name="include_api_key"
                checked={formData.include_api_key}
                onChange={handleChange}
                className="w-5 h-5 rounded border-gray-600 text-purple-500 focus:ring-purple-500 bg-slate-800 cursor-pointer"
              />
              <label htmlFor="include_api_key" className="text-sm cursor-pointer select-none text-gray-300">
                Incluir carregamento de .env (API Keys)
              </label>
            </div>

            {/* Submit Button */}
            <div className="pt-6">
              <button 
                type="submit" 
                disabled={loading}
                className={`w-full btn-gradient text-white font-bold py-4 px-8 rounded-xl flex items-center justify-center space-x-2 ${loading ? 'opacity-70 cursor-not-allowed' : ''}`}
              >
                {loading ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>Gerando Pipeline...</span>
                  </>
                ) : (
                  <>
                    <span>Gerar Arquivo Python</span>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                  </>
                )}
              </button>
            </div>

          </form>
        </div>
      </div>
    </main>
  );
}
