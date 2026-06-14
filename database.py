"""
database.py — Camada de dados SQLite
=====================================
Gerencia transacoes (receitas e despesas) e configuracoes.
"""

import sqlite3
import os
from datetime import datetime, date

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "financas.db")


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def init_db():
    """Cria as tabelas se nao existirem."""
    conn = get_connection()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS transacoes (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            tipo        TEXT NOT NULL CHECK(tipo IN ('receita','despesa')),
            descricao   TEXT NOT NULL,
            valor       REAL NOT NULL CHECK(valor > 0),
            categoria   TEXT DEFAULT 'Outros',
            metodo_pagamento TEXT DEFAULT 'outro',
            data        TEXT NOT NULL,
            created_at  TEXT DEFAULT (datetime('now','localtime')),
            updated_at  TEXT DEFAULT (datetime('now','localtime'))
        );

        CREATE TABLE IF NOT EXISTS configuracoes (
            chave TEXT PRIMARY KEY,
            valor TEXT NOT NULL
        );
    """)
    # Configuracoes padrao
    defaults = {
        "saldo_inicial": "0",
        "venc_aluguel": "",
        "venc_cartao": "",
    }
    for chave, valor_padrao in defaults.items():
        conn.execute(
            "INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES (?, ?)",
            (chave, valor_padrao),
        )
    conn.commit()
    conn.close()


# --- TRANsACOES -------------------------------------------------

def listar_transacoes():
    """Retorna todas as transacoes ordenadas por data DESC, id DESC."""
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM transacoes ORDER BY data DESC, id DESC"
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def buscar_transacao(id_: int):
    conn = get_connection()
    row = conn.execute("SELECT * FROM transacoes WHERE id = ?", (id_,)).fetchone()
    conn.close()
    return dict(row) if row else None


def criar_transacao(tipo: str, descricao: str, valor: float, data: str,
                    categoria: str = "Outros", metodo_pagamento: str = "outro"):
    conn = get_connection()
    cursor = conn.execute(
        """INSERT INTO transacoes (tipo, descricao, valor, data, categoria, metodo_pagamento)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (tipo, descricao.strip(), valor, data, categoria, metodo_pagamento),
    )
    conn.commit()
    id_ = cursor.lastrowid
    conn.close()
    return buscar_transacao(id_)


def atualizar_transacao(id_: int, **kwargs):
    """Atualiza campos de uma transacao."""
    permitidos = {"tipo", "descricao", "valor", "data", "categoria", "metodo_pagamento"}
    campos = {k: v for k, v in kwargs.items() if k in permitidos and v is not None}
    if not campos:
        return buscar_transacao(id_)
    campos["updated_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    sets = ", ".join(f"{k} = ?" for k in campos)
    valores = list(campos.values()) + [id_]
    conn = get_connection()
    conn.execute(f"UPDATE transacoes SET {sets} WHERE id = ?", valores)
    conn.commit()
    conn.close()
    return buscar_transacao(id_)


def deletar_transacao(id_: int):
    conn = get_connection()
    conn.execute("DELETE FROM transacoes WHERE id = ?", (id_,))
    conn.commit()
    conn.close()


def limpar_todas_transacoes():
    conn = get_connection()
    conn.execute("DELETE FROM transacoes")
    conn.commit()
    conn.close()


# --- CONFIGURACOES ----------------------------------------------

def get_config(chave: str):
    conn = get_connection()
    row = conn.execute(
        "SELECT valor FROM configuracoes WHERE chave = ?", (chave,)
    ).fetchone()
    conn.close()
    return row["valor"] if row else None


def set_config(chave: str, valor: str):
    conn = get_connection()
    conn.execute(
        "INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES (?, ?)",
        (chave, valor),
    )
    conn.commit()
    conn.close()


def get_todas_configs():
    conn = get_connection()
    rows = conn.execute("SELECT chave, valor FROM configuracoes").fetchall()
    conn.close()
    return {r["chave"]: r["valor"] for r in rows}


# --- CALCULOS ---------------------------------------------------

def calcular_saldo():
    """Saldo = saldo_inicial + total_receitas - total_despesas (mes corrente)."""
    saldo_inicial = float(get_config("saldo_inicial") or "0")
    hoje = date.today()
    mes = f"{hoje.year:04d}-{hoje.month:02d}%"

    conn = get_connection()
    row = conn.execute(
        """SELECT
               COALESCE(SUM(CASE WHEN tipo='receita' THEN valor ELSE 0 END), 0) as receitas,
               COALESCE(SUM(CASE WHEN tipo='despesa' THEN valor ELSE 0 END), 0) as despesas
           FROM transacoes WHERE data LIKE ?""",
        (mes,),
    ).fetchone()
    conn.close()

    receitas = row["receitas"]
    despesas = row["despesas"]
    saldo = saldo_inicial + receitas - despesas
    return {
        "saldo_inicial": saldo_inicial,
        "receitas_mes": receitas,
        "despesas_mes": despesas,
        "saldo_atual": round(saldo, 2),
    }


def resumo_mes(ano: int = None, mes: int = None):
    """Agrupa gastos por categoria no mes informado."""
    if ano is None or mes is None:
        hoje = date.today()
        ano = hoje.year
        mes = hoje.month
    prefixo = f"{ano:04d}-{mes:02d}%"

    conn = get_connection()
    rows = conn.execute(
        """SELECT categoria, SUM(valor) as total
           FROM transacoes
           WHERE tipo='despesa' AND data LIKE ?
           GROUP BY categoria
           ORDER BY total DESC""",
        (prefixo,),
    ).fetchall()
    conn.close()
    return [{"categoria": r["categoria"], "total": r["total"]} for r in rows]
