import os
import io
import zipfile
from fastapi import FastAPI, Response
from pydantic import BaseModel, Field
from typing import Optional
from jinja2 import Environment, FileSystemLoader

app = FastAPI(title="RAG Template Generator API")

class RAGRequestModel(BaseModel):
    llm_provider: str = Field(...)
    vector_db: str = Field(...)
    chunk_strategy: str = Field(...)
    include_api_key: Optional[bool] = True

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TEMPLATES_DIR = os.path.join(BASE_DIR, "templates")
env = Environment(
    loader=FileSystemLoader(TEMPLATES_DIR),
    trim_blocks=True,
    lstrip_blocks=True
)

@app.post("/api/generate")
async def generate_script(request: RAGRequestModel):
    params = request.model_dump()
    template = env.get_template("rag_script.py.jinja")
    script_content = template.render(**params)
    
    # Criar um arquivo .zip em memória
    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "a", zipfile.ZIP_DEFLATED, False) as zip_file:
        # Adiciona o script principal
        zip_file.writestr("rag_script.py", script_content)
        
        # Adiciona o .env.example
        env_content = "OPENAI_API_KEY=your_openai_key_here\n" if params['llm_provider'] == 'openai' else "ANTHROPIC_API_KEY=your_anthropic_key_here\n"
        zip_file.writestr(".env.example", env_content)
        
        # Adiciona o requirements.txt dinamicamente
        reqs = ["python-dotenv", "langchain"]
        if params['vector_db'] == 'chromadb':
            reqs.append("chromadb")
            reqs.append("langchain-community")
        elif params['vector_db'] == 'faiss':
            reqs.append("faiss-cpu")
            reqs.append("langchain-community")
            
        if params['llm_provider'] == 'openai':
            reqs.append("langchain-openai")
        elif params['llm_provider'] == 'anthropic':
            reqs.append("langchain-anthropic")
            
        zip_file.writestr("requirements.txt", "\n".join(reqs))
    
    # Retorna o arquivo zip
    return Response(
        content=zip_buffer.getvalue(), 
        media_type="application/zip",
        headers={"Content-Disposition": "attachment; filename=rag_project.zip"}
    )
