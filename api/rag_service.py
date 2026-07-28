import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from docx import Document as DocxDocument
from pypdf import PdfReader
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

DATA_DIR = Path(__file__).resolve().parent / "data"
DATA_DIR.mkdir(exist_ok=True)
KNOWLEDGE_BASE_PATH = DATA_DIR / "knowledge_base.json"


def score_to_label(score: float) -> str:
    if score >= 0.75:
        return "Confiabilidade Alta"
    if score >= 0.45:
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

    final_chunks: List[str] = []
    for idx, chunk in enumerate(chunks):
        final_chunks.append(chunk)
        if idx < len(chunks) - 1 and len(chunk) > chunk_size:
            continue
    return final_chunks


class KnowledgeBaseService:
    def __init__(self, storage_path: Optional[Path] = None):
        self.storage_path = storage_path or KNOWLEDGE_BASE_PATH
        self.documents: List[Dict[str, Any]] = []
        self._load()

    def _load(self) -> None:
        if self.storage_path.exists():
            with self.storage_path.open("r", encoding="utf-8") as handle:
                self.documents = json.load(handle)
        else:
            self.documents = []

    def _save(self) -> None:
        self.storage_path.parent.mkdir(exist_ok=True, parents=True)
        with self.storage_path.open("w", encoding="utf-8") as handle:
            json.dump(self.documents, handle, ensure_ascii=False, indent=2)

    def list_documents(self) -> List[Dict[str, Any]]:
        return list(self.documents)

    def add_document(self, file_path: Path, original_name: str) -> Dict[str, Any]:
        text, page_count = extract_text_from_file(file_path)
        chunks = chunk_text(text)
        document_entry = {
            "id": f"doc-{len(self.documents) + 1}",
            "name": original_name,
            "type": file_path.suffix.lower().lstrip("."),
            "pages": page_count,
            "chunk_count": len(chunks),
            "chunks": chunks,
            "created_at": str(Path(file_path).stat().st_mtime),
        }

        # Replace existing document with same name if it exists
        self.documents = [doc for doc in self.documents if doc["name"] != original_name]
        self.documents.append(document_entry)
        self._save()
        return document_entry

    def search(self, question: str, limit: int = 4) -> List[Dict[str, Any]]:
        if not self.documents:
            return []

        all_chunks: List[Dict[str, Any]] = []
        for document in self.documents:
            for idx, chunk in enumerate(document["chunks"]):
                all_chunks.append(
                    {
                        "document_name": document["name"],
                        "document_id": document["id"],
                        "chunk_index": idx,
                        "text": chunk,
                    }
                )

        if not all_chunks:
            return []

        texts = [entry["text"] for entry in all_chunks]
        vectorizer = TfidfVectorizer(stop_words="english")
        matrix = vectorizer.fit_transform(texts + [question])
        query_vector = matrix[-1]
        chunk_vectors = matrix[:-1]
        scores = cosine_similarity(query_vector, chunk_vectors)[0]

        ranked = []
        for entry, score in zip(all_chunks, scores):
            ranked.append({**entry, "score": float(score)})

        ranked.sort(key=lambda item: item["score"], reverse=True)
        return ranked[:limit]

    def answer(self, question: str, limit: int = 4) -> Dict[str, Any]:
        matches = self.search(question, limit=limit)
        if not matches:
            return {
                "answer": "Ainda não há documentos indexados o suficiente para responder com confiança. Faça upload de PDFs, DOCX ou TXT e tente novamente.",
                "citations": [],
                "evidence_score": 0.0,
                "evidence_label": score_to_label(0.0),
            }

        top_match = matches[0]
        top_text = top_match["text"]
        preview = top_text[:240].strip()
        if len(top_text) > 240:
            preview = preview + "..."

        answer = (
            f"Encontrei trechos relevantes em {top_match['document_name']}. "
            f"Em resumo: {preview}"
        )
        evidence_score = max(0.0, min(1.0, top_match["score"]))
        evidence_label = score_to_label(evidence_score)

        citations = [
            {
                "document_name": match["document_name"],
                "text": match["text"],
                "score": round(match["score"], 3),
            }
            for match in matches
        ]

        return {
            "answer": answer,
            "citations": citations,
            "evidence_score": round(evidence_score, 3),
            "evidence_label": evidence_label,
        }
