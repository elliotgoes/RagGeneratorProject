import os
import re
import chromadb
from pathlib import Path
from typing import Any, Dict, List, Optional

from docx import Document as DocxDocument
from pypdf import PdfReader
from chromadb.utils import embedding_functions

DATA_DIR = Path(__file__).resolve().parent / "data"
DATA_DIR.mkdir(exist_ok=True)
CHROMA_DB_PATH = DATA_DIR / "chroma_db"


def score_to_label(score: float) -> str:
    # Chroma returns distances. We map distance to pseudo-similarity score.
    similarity = max(0.0, 1.0 - score)
    if similarity >= 0.75:
        return "Confiabilidade Alta"
    if similarity >= 0.45:
        return "Confiabilidade Média"
    return "Confiabilidade Baixa"


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def extract_text_from_file(file_path: Path) -> tuple[str, int]:
    suffix = file_path.suffix.lower()
    if suffix == ".pdf":
        reader = PdfReader(str(file_path))
        pages = []
        for page in reader.pages:
            extracted = page.extract_text() or ""
            pages.append(extracted)
        text = "\n\n".join(pages)
        return normalize_text(text), len(pages)

    if suffix == ".docx":
        document = DocxDocument(str(file_path))
        paragraphs = [p.text for p in document.paragraphs if p.text.strip()]
        text = "\n\n".join(paragraphs)
        return normalize_text(text), 1

    if suffix in {".txt", ".md", ".markdown"}:
        text = file_path.read_text(encoding="utf-8", errors="ignore")
        return normalize_text(text), 1

    raise ValueError(f"Formato não suportado: {suffix}")


def chunk_text(text: str, chunk_size: int = 500, overlap: int = 80) -> List[str]:
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", text) if part.strip()]
    if not paragraphs:
        return []

    chunks: List[str] = []
    current: List[str] = []
    current_length = 0

    for paragraph in paragraphs:
        paragraph_length = len(paragraph)
        if current and current_length + paragraph_length + 1 > chunk_size:
            chunks.append("\n".join(current))
            current = [paragraph]
            current_length = paragraph_length
        else:
            current.append(paragraph)
            current_length += paragraph_length + 1

    if current:
        chunks.append("\n".join(current))

    if not chunks:
        return [text[:chunk_size]]
    return chunks


class KnowledgeBaseService:
    def __init__(self):
        # Native Database for the individual dev!
        self.client = chromadb.PersistentClient(path=str(CHROMA_DB_PATH))
        
        # Default local embeddings (No OpenAI required just to index and search!)
        self.embedding_fn = embedding_functions.DefaultEmbeddingFunction()
        
        self.collection = self.client.get_or_create_collection(
            name="dev_second_brain",
            embedding_function=self.embedding_fn
        )

    def list_documents(self) -> List[Dict[str, Any]]:
        # Extrai metadados únicos baseados nos chunks
        results = self.collection.get(include=["metadatas"])
        if not results or not results["metadatas"]:
            return []
            
        docs_map = {}
        for meta in results["metadatas"]:
            if meta and "document_name" in meta:
                doc_name = meta["document_name"]
                if doc_name not in docs_map:
                    docs_map[doc_name] = {
                        "id": meta.get("document_id", ""),
                        "name": doc_name,
                        "type": meta.get("type", "unknown"),
                        "pages": meta.get("pages", 1),
                        "chunk_count": 0,
                        "created_at": meta.get("created_at", "")
                    }
                docs_map[doc_name]["chunk_count"] += 1
                
        return list(docs_map.values())

    def add_document(self, file_path: Path, original_name: str) -> Dict[str, Any]:
        text, page_count = extract_text_from_file(file_path)
        chunks = chunk_text(text)
        
        # Remove chunks antigos se o arquivo tiver o mesmo nome
        existing = self.collection.get(where={"document_name": original_name})
        if existing and existing["ids"]:
            self.collection.delete(ids=existing["ids"])
            
        doc_id = f"doc-{original_name.replace(' ', '_')}"
        created_at = str(Path(file_path).stat().st_mtime)
        file_type = file_path.suffix.lower().lstrip(".")
        
        ids = []
        metadatas = []
        documents = []
        
        for idx, chunk in enumerate(chunks):
            ids.append(f"{doc_id}-chunk-{idx}")
            documents.append(chunk)
            metadatas.append({
                "document_name": original_name,
                "document_id": doc_id,
                "chunk_index": idx,
                "type": file_type,
                "pages": page_count,
                "created_at": created_at
            })
            
        if documents:
            self.collection.add(
                documents=documents,
                metadatas=metadatas,
                ids=ids
            )
            
        return {
            "id": doc_id,
            "name": original_name,
            "type": file_type,
            "pages": page_count,
            "chunk_count": len(chunks),
            "created_at": created_at,
        }

    def search(self, question: str, limit: int = 4) -> List[Dict[str, Any]]:
        if self.collection.count() == 0:
            return []
            
        results = self.collection.query(
            query_texts=[question],
            n_results=limit,
            include=["documents", "metadatas", "distances"]
        )
        
        if not results or not results["documents"] or not results["documents"][0]:
            return []
            
        matches = []
        for doc, meta, dist in zip(results["documents"][0], results["metadatas"][0], results["distances"][0]):
            matches.append({
                "document_name": meta["document_name"],
                "document_id": meta["document_id"],
                "chunk_index": meta["chunk_index"],
                "text": doc,
                "score": float(dist) # In Chroma, lower distance means higher similarity
            })
            
        return matches

    def answer(self, question: str, limit: int = 4, use_llm: bool = False) -> Dict[str, Any]:
        matches = self.search(question, limit=limit)
        if not matches:
            return {
                "answer": "A base de dados nativa está vazia. Faça upload de manuais/projetos primeiro.",
                "citations": [],
                "evidence_score": 0.0,
                "evidence_label": score_to_label(1.0),
            }

        top_match = matches[0]
        # Invertemos a distancia para virar um score (1.0 = perfeito, 0.0 = ruim)
        evidence_score = max(0.0, 1.0 - top_match["score"])
        evidence_label = score_to_label(top_match["score"])
        
        citations = [
            {
                "document_name": match["document_name"],
                "text": match["text"],
                "score": round(max(0.0, 1.0 - match["score"]), 3),
            }
            for match in matches
        ]

        if not use_llm:
            # Resposta Rápida (Pré-pronta / Sem LLM)
            top_text = top_match["text"]
            preview = top_text[:350].strip()
            if len(top_text) > 350:
                preview = preview + "..."
                
            answer_text = (
                f"**[MODO RÁPIDO - Banco Nativo]**\nTrecho mais relevante encontrado em `{top_match['document_name']}`:\n\n"
                f"{preview}"
            )
        else:
            # Modo Inteligente (Com LLM)
            context_parts = [f"ARQUIVO: {m['document_name']}\nTRECHO: {m['text']}\n" for m in matches]
            context_str = "\n".join(context_parts)
            
            api_key = os.getenv("OPENAI_API_KEY")
            if not api_key:
                answer_text = (
                    "⚠️ **Atenção: OPENAI_API_KEY não encontrada no `.env`!**\n\n"
                    "O Banco Nativo achou os trechos, mas a síntese da IA requer a chave."
                )
            else:
                from langchain_openai import ChatOpenAI
                from langchain_core.messages import HumanMessage, SystemMessage
                
                chat = ChatOpenAI(temperature=0, openai_api_key=api_key, model="gpt-3.5-turbo")
                sys_msg = SystemMessage(content="Você é o Segundo Cérebro do Desenvolvedor. Responda baseando-se EXATAMENTE no contexto abaixo do banco de dados nativo do usuário. Se não houver info, avise.")
                usr_msg = HumanMessage(content=f"CONTEXTO:\n{context_str}\n\nPERGUNTA: {question}")
                
                response = chat.invoke([sys_msg, usr_msg])
                answer_text = f"**[MODO INTELIGENTE - IA]**\n\n{response.content}"

        return {
            "answer": answer_text,
            "citations": citations,
            "evidence_score": round(evidence_score, 3),
            "evidence_label": evidence_label,
        }
