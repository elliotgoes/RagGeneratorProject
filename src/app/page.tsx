"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";

type Citation = {
  document_name: string;
  text: string;
  score: number;
};

type DocumentEntry = {
  id: string;
  name: string;
  type: string;
  pages: number;
  chunk_count: number;
  created_at: string;
};

type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  evidenceLabel?: string;
  evidenceScore?: number;
};

const API_URL = "";

export default function Home() {
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [documents, setDocuments] = useState<DocumentEntry[]>([]);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [history, setHistory] = useState<
    Array<{ title: string; messages: ChatMessage[] }>
  >([]);
  const [statusMessage, setStatusMessage] = useState(
    "Suba seus projetos/documentos no Banco Nativo e comece.",
  );
  const [useLLM, setUseLLM] = useState(false);
  const [repoPath, setRepoPath] = useState("");

  useEffect(() => {
    void loadDocuments();
    const savedHistory = window.localStorage.getItem("support-history");
    if (savedHistory) {
      try {
        setHistory(JSON.parse(savedHistory));
      } catch {
        window.localStorage.removeItem("support-history");
      }
    }
  }, []);

  const loadDocuments = async () => {
    try {
      const response = await fetch(`${API_URL}/api/documents`);
      if (!response.ok) {
        throw new Error("Não foi possível carregar os documentos");
      }
      const data = await response.json();
      setDocuments(data.documents ?? []);
    } catch (error) {
      console.error(error);
      setStatusMessage(
        "Backend ainda não respondeu. Inicie o servidor Python em 8000.",
      );
    }
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;

    setUploading(true);
    setStatusMessage("Indexando os documentos…");
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));

    try {
      const response = await fetch(`${API_URL}/api/documents/upload`, {
        method: "POST",
        body: formData,
      });
      if (!response.ok) throw new Error("Falha no upload");
      const data = await response.json();
      setDocuments(data.documents ?? []);
      setStatusMessage(
        `${data.documents.length} documento(s) indexado(s) com sucesso.`,
      );
      event.target.value = "";
    } catch (error) {
      console.error(error);
      setStatusMessage(
        "Upload falhou. Verifique o backend e os tipos de arquivo.",
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSyncRepo = async () => {
    if (!repoPath.trim()) return;
    setUploading(true);
    setStatusMessage(`Sincronizando repositório ${repoPath}… Isso pode demorar vários minutos.`);
    
    try {
      const response = await fetch(`${API_URL}/api/repo/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ directory_path: repoPath }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.detail || "Falha na sincronização");
      }
      const data = await response.json();
      setStatusMessage(`${data.documents_indexed} arquivos e ${data.chunks_created} trechos indexados!`);
      void loadDocuments();
      setRepoPath("");
    } catch (error: any) {
      console.error(error);
      setStatusMessage(`Erro: ${error.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!question.trim()) return;

    const userMessage: ChatMessage = {
      id: Date.now(),
      role: "user",
      content: question,
    };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setLoading(true);
    setStatusMessage("Buscando trechos relevantes…");

    try {
      const response = await fetch(`${API_URL}/api/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, use_llm: useLLM }),
      });
      if (!response.ok) throw new Error("Falha na busca");
      const result = await response.json();

      const assistantMessage: ChatMessage = {
        id: Date.now() + 1,
        role: "assistant",
        content: result.answer,
        citations: result.citations ?? [],
        evidenceLabel: result.evidence_label,
        evidenceScore: result.evidence_score,
      };

      const updatedMessages = [...nextMessages, assistantMessage];
      setMessages(updatedMessages);
      setQuestion("");
      setStatusMessage("Resposta pronta com citações e evidência.");

      const nextHistory = [
        {
          title: question.slice(0, 36) || "Nova conversa",
          messages: updatedMessages,
        },
        ...history,
      ].slice(0, 6);
      setHistory(nextHistory);
      window.localStorage.setItem(
        "support-history",
        JSON.stringify(nextHistory),
      );
    } catch (error) {
      console.error(error);
      setStatusMessage("Não foi possível buscar a resposta. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  const restoreConversation = (entry: {
    title: string;
    messages: ChatMessage[];
  }) => {
    setMessages(entry.messages);
    setStatusMessage(`Conversa restaurada: ${entry.title}`);
  };

  return (
    <main className="min-h-screen p-4 sm:p-6 lg:p-8 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 w-72 h-72 bg-purple-600 rounded-full mix-blend-multiply filter blur-[80px] opacity-30 animate-blob"></div>
      <div className="absolute top-1/3 right-1/4 w-72 h-72 bg-pink-600 rounded-full mix-blend-multiply filter blur-[80px] opacity-30 animate-blob animation-delay-2000"></div>

      <div className="max-w-7xl mx-auto relative z-10 space-y-6">
        <section className="glass-panel rounded-3xl p-6 sm:p-8">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-[0.3em] text-purple-300">
                Assistente local de suporte
              </p>
              <h1 className="text-4xl sm:text-5xl font-extrabold mt-2 bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-500">
                O Segundo Cérebro do Desenvolvedor (Banco Nativo)
              </h1>
              <p className="mt-4 text-lg text-[var(--color-text-muted)]">
                Faça upload de documentos, pergunte em linguagem natural e
                receba respostas com fontes e evidência visual.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-slate-950/50 px-4 py-3 text-sm text-slate-300">
              <p className="font-semibold text-white">Status</p>
              <p>{statusMessage}</p>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 xl:grid-cols-[1.1fr_0.9fr] gap-6">
          <div className="space-y-6">
            <div className="glass-panel rounded-3xl p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold">
                    Base de conhecimento
                  </h2>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    Arquivos carregados e prontos para consulta.
                  </p>
                </div>
                <label className="cursor-pointer rounded-xl border border-white/10 bg-slate-900/70 px-4 py-2 text-sm font-medium text-white hover:border-purple-400 transition">
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,.md"
                    className="hidden"
                    onChange={handleUpload}
                  />
                  {uploading ? "Indexando…" : "Enviar documentos"}
                </label>
              </div>

              <div className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={repoPath}
                  onChange={(e) => setRepoPath(e.target.value)}
                  placeholder="Caminho do Projeto Local (Ex: C:\Projetos\MeuApp)"
                  className="flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-4 text-sm text-white outline-none focus:border-purple-400"
                />
                <button
                  onClick={handleSyncRepo}
                  disabled={uploading || !repoPath.trim()}
                  className="rounded-xl bg-purple-600/80 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                >
                  Sincronizar Repo
                </button>
              </div>

              <div className="mt-5 grid gap-3">
                {documents.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 bg-slate-950/50 p-4 text-sm text-[var(--color-text-muted)]">
                    Nenhum documento ainda. Faça o upload de um manual ou
                    contrato para começar.
                  </div>
                ) : (
                  documents.map((document) => (
                    <div
                      key={document.id}
                      className="rounded-2xl border border-white/10 bg-slate-950/50 p-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-white">
                            {document.name}
                          </p>
                          <p className="text-sm text-[var(--color-text-muted)]">
                            {document.type} • {document.pages} página(s) •{" "}
                            {document.chunk_count} trechos
                          </p>
                        </div>
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                          Indexado
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="glass-panel rounded-3xl p-6">
              <h2 className="text-xl font-semibold">Conversas recentes</h2>
              <div className="mt-4 space-y-2">
                {history.length === 0 ? (
                  <p className="text-sm text-[var(--color-text-muted)]">
                    As conversas aparecerão aqui para você retomar depois.
                  </p>
                ) : (
                  history.map((entry, index) => (
                    <button
                      key={`${entry.title}-${index}`}
                      onClick={() => restoreConversation(entry)}
                      className="w-full rounded-2xl border border-white/10 bg-slate-950/50 p-3 text-left text-sm text-slate-300 hover:border-purple-400 transition"
                    >
                      <p className="font-medium text-white">{entry.title}</p>
                      <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                        {entry.messages.length} mensagens
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="glass-panel rounded-3xl p-6 flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold">Chat com citações</h2>
                <p className="text-sm text-[var(--color-text-muted)]">
                  Pergunte e veja por que a resposta foi escolhida.
                </p>
              </div>
            </div>

            <div className="mt-5 flex-1 space-y-4 overflow-y-auto">
              {messages.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 bg-slate-950/50 p-4 text-sm text-[var(--color-text-muted)]">
                  Tente algo como: “Como reiniciar o serviço X?” ou “Qual passo
                  seguir para resolver o erro 503?”
                </div>
              ) : (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`rounded-2xl p-4 ${message.role === "user" ? "bg-purple-500/10 border border-purple-400/20 ml-4" : "bg-slate-950/60 border border-white/10 mr-4"}`}
                  >
                    <p className="text-sm text-white whitespace-pre-wrap">
                      {message.content}
                    </p>
                    {message.role === "assistant" &&
                    (message.evidenceLabel ||
                      message.evidenceScore !== undefined) ? (
                      <div className="mt-3 inline-flex items-center rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
                        {message.evidenceLabel} •{" "}
                        {message.evidenceScore?.toFixed(2)}
                      </div>
                    ) : null}
                    {message.citations && message.citations.length > 0 ? (
                      <div className="mt-4 space-y-2">
                        {message.citations.map((citation, index) => (
                          <div
                            key={`${citation.document_name}-${index}`}
                            className="rounded-xl border border-white/10 bg-slate-900/80 p-3"
                          >
                            <p className="text-xs uppercase tracking-[0.25em] text-purple-300">
                              {citation.document_name}
                            </p>
                            <p className="mt-2 text-sm text-slate-200">
                              {citation.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-3">
              <textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Descreva o problema ou pergunte algo ao seu conhecimento técnico…"
                className="w-full min-h-[100px] rounded-2xl border border-white/10 bg-slate-950/70 p-4 text-sm text-white outline-none focus:border-purple-400"
              />
              <div className="flex items-center gap-2 px-1 pb-1">
                <input
                  type="checkbox"
                  id="use-llm"
                  checked={useLLM}
                  onChange={(e) => setUseLLM(e.target.checked)}
                  className="w-4 h-4 rounded border-white/20 bg-slate-900 text-purple-500 focus:ring-purple-500/30"
                />
                <label htmlFor="use-llm" className="text-sm text-slate-300 select-none cursor-pointer">
                  Sintetizar resposta com IA (Requer OPENAI_API_KEY)
                </label>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full btn-gradient rounded-2xl px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loading ? "Buscando no banco…" : useLLM ? "Pensar com Inteligência Artificial" : "Buscar Rápido (Sem IA)"}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
