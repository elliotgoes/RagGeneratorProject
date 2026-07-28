from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from api.rag_service import KnowledgeBaseService

app = FastAPI(title="RAG Support Assistant API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

service = KnowledgeBaseService()


class QueryRequest(BaseModel):
    question: str = Field(..., min_length=1)
    use_llm: bool = False


@app.get("/health")
async def healthcheck() -> dict[str, object]:
    return {"status": "ok", "documents": len(service.list_documents())}


@app.post("/api/documents/upload")
async def upload_documents(files: list[UploadFile] = File(...)) -> dict[str, object]:
    if not files:
        raise HTTPException(status_code=400, detail="Nenhum arquivo enviado")

    uploaded_documents: list[dict[str, object]] = []
    for upload in files:
        if not upload.filename:
            continue
        file_path = None
        try:
            file_path = Path(upload.filename)
            with file_path.open("wb") as handle:
                handle.write(await upload.read())
            uploaded_documents.append(service.add_document(file_path, upload.filename))
        finally:
            if file_path is not None and file_path.exists():
                file_path.unlink(missing_ok=True)

    return {"documents": uploaded_documents}


@app.get("/api/documents")
async def list_documents() -> dict[str, object]:
    return {"documents": service.list_documents()}


class SyncRequest(BaseModel):
    directory_path: str = Field(..., min_length=1)

@app.post("/api/repo/sync")
async def sync_repository(request: SyncRequest) -> dict[str, object]:
    path = Path(request.directory_path)
    if not path.exists():
        raise HTTPException(status_code=400, detail="Caminho não encontrado")
    
    try:
        return service.add_directory(path)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/query")
async def query_documents(request: QueryRequest) -> dict[str, object]:
    return service.answer(request.question, use_llm=request.use_llm)

