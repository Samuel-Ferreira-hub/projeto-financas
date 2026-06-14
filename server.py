"""
server.py — API REST FastAPI para o Dashboard Financeiro
========================================================
Endpoints:

  GET    /api/transacoes        → listar todas
  POST   /api/transacoes        → criar nova
  PUT    /api/transacoes/{id}   → editar
  DELETE /api/transacoes/{id}   → deletar
  DELETE /api/transacoes        → limpar tudo

  GET    /api/saldo             → saldo calculado
  PUT    /api/saldo/inicial     → ajustar saldo inicial

  GET    /api/config            → todas configs
  PUT    /api/config            → salvar config

  GET    /api/resumo            → resumo do mês
  GET    /api/health            → saúde financeira
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Optional
from datetime import date
import uvicorn
import os, sys, webbrowser, threading

# Adiciona diretorio atual ao path para importar database
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import database as db

app = FastAPI(title="Financas Dashboard API")

# CORS — permitir o frontend local
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── MODELOS ────────────────────────────────────────────────────

class TransacaoIn(BaseModel):
    tipo: str = Field(..., pattern="^(receita|despesa)$")
    descricao: str = Field(..., min_length=1, max_length=255)
    valor: float = Field(..., gt=0)
    data: str = Field(...)  # YYYY-MM-DD
    categoria: str = "Outros"
    metodo_pagamento: str = "outro"


class TransacaoUpdate(BaseModel):
    tipo: Optional[str] = Field(None, pattern="^(receita|despesa)$")
    descricao: Optional[str] = Field(None, min_length=1, max_length=255)
    valor: Optional[float] = Field(None, gt=0)
    data: Optional[str] = None
    categoria: Optional[str] = None
    metodo_pagamento: Optional[str] = None


class SaldoInicialIn(BaseModel):
    valor: float


class ConfigIn(BaseModel):
    chave: str
    valor: str


# ─── ENDPOINTS ──────────────────────────────────────────────────

@app.on_event("startup")
def startup():
    db.init_db()


@app.get("/api/transacoes")
def listar():
    return db.listar_transacoes()


@app.get("/api/transacoes/{id_:int}")
def buscar(id_: int):
    t = db.buscar_transacao(id_)
    if not t:
        raise HTTPException(404, "Transacao nao encontrada")
    return t


@app.post("/api/transacoes", status_code=201)
def criar(t: TransacaoIn):
    return db.criar_transacao(
        tipo=t.tipo,
        descricao=t.descricao,
        valor=t.valor,
        data=t.data,
        categoria=t.categoria,
        metodo_pagamento=t.metodo_pagamento,
    )


@app.put("/api/transacoes/{id_:int}")
def atualizar(id_: int, t: TransacaoUpdate):
    existente = db.buscar_transacao(id_)
    if not existente:
        raise HTTPException(404, "Transacao nao encontrada")
    return db.atualizar_transacao(
        id_,
        tipo=t.tipo,
        descricao=t.descricao,
        valor=t.valor,
        data=t.data,
        categoria=t.categoria,
        metodo_pagamento=t.metodo_pagamento,
    )


@app.delete("/api/transacoes/{id_:int}")
def deletar(id_: int):
    existente = db.buscar_transacao(id_)
    if not existente:
        raise HTTPException(404, "Transacao nao encontrada")
    db.deletar_transacao(id_)
    return {"ok": True}


@app.delete("/api/transacoes")
def limpar():
    db.limpar_todas_transacoes()
    return {"ok": True}


@app.get("/api/saldo")
def saldo():
    return db.calcular_saldo()


@app.put("/api/saldo/inicial")
def saldo_inicial(s: SaldoInicialIn):
    db.set_config("saldo_inicial", str(s.valor))
    return db.calcular_saldo()


@app.get("/api/config")
def config():
    return db.get_todas_configs()


@app.put("/api/config")
def salvar_config(c: ConfigIn):
    db.set_config(c.chave, c.valor)
    return {c.chave: c.valor}


@app.get("/api/resumo")
def resumo(ano: Optional[int] = None, mes: Optional[int] = None):
    return db.resumo_mes(ano, mes)


@app.get("/api/health")
def health():
    saldo_info = db.calcular_saldo()
    total = saldo_info["despesas_mes"]
    saldo_val = saldo_info["saldo_atual"]
    pct = 100
    if saldo_val > 0 and total > 0:
        pct = max(0, min(100, round((1 - total / saldo_val) * 100)))
    elif saldo_val <= 0:
        pct = 0
    return {
        "porcentagem": pct,
        "total_gasto_mes": total,
        "saldo_atual": saldo_val,
    }


# ─── STATIC FILES (frontend) ────────────────────────────────────

frontend_dir = os.path.dirname(os.path.abspath(__file__))
app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")


# ─── MAIN ───────────────────────────────────────────────────────

def abrir_navegador():
    webbrowser.open("http://127.0.0.1:8000")


if __name__ == "__main__":
    print("=" * 50)
    print("  Dashboard Financeiro")
    print("  Servidor rodando em http://127.0.0.1:8000")
    print("  Pressione Ctrl+C para parar")
    print("=" * 50)
    threading.Timer(1.5, abrir_navegador).start()
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="info")
