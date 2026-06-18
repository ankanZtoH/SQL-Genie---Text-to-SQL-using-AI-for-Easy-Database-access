import os
import io
import csv
import json
import sqlite3
from pathlib import Path

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import create_engine, inspect
from langchain_core.prompts import ChatPromptTemplate
from langchain_google_genai import ChatGoogleGenerativeAI
from dotenv import load_dotenv

# ── Load environment ────────────────────────────────────────────────
# .env is in the parent directory
env_path = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=env_path)

# langchain-google-genai expects GOOGLE_API_KEY
api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
if api_key:
    os.environ["GOOGLE_API_KEY"] = api_key

# ── Paths ───────────────────────────────────────────────────────────
DB_PATH = Path(__file__).resolve().parent.parent / "amazon.db"
DB_URL = f"sqlite:///{DB_PATH}"

# ── FastAPI App ─────────────────────────────────────────────────────
app = FastAPI(title="Text-to-SQL Chatbot API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Request / Response models ──────────────────────────────────────
class QueryRequest(BaseModel):
    question: str


class QueryResponse(BaseModel):
    question: str
    schema_info: str
    generated_sql: str
    raw_results: list
    column_names: list
    natural_response: str


# ── Helper: extract schema ─────────────────────────────────────────
def extract_schema() -> str:
    engine = create_engine(DB_URL)
    inspector = inspect(engine)
    schema = {}
    for table_name in inspector.get_table_names():
        columns = inspector.get_columns(table_name)
        schema[table_name] = [col["name"] for col in columns]
    return json.dumps(schema, indent=2)


# ── Helper: text → SQL ─────────────────────────────────────────────
def text_to_sql(schema: str, user_prompt: str) -> str:
    SYSTEM_PROMPT = """You are an expert SQL generator. Given a database schema and a user prompt, generate a valid SQL query that answers the prompt.
Only use the tables and columns provided in the schema. ALWAYS ensure the SQL syntax is correct and avoid using any unsupported features.
Output only the SQL as your response will be directly used to query data from the database. No preamble please. Do not use <think> tags."""

    prompt_template = ChatPromptTemplate.from_messages([
        ("system", SYSTEM_PROMPT),
        ("user", "Schema:\n{schema}\n\nQuestion: {user_prompt}\n\nSQL Query:"),
    ])

    model = ChatGoogleGenerativeAI(model="gemini-2.5-flash", temperature=0)
    chain = prompt_template | model

    raw = chain.invoke({"schema": schema, "user_prompt": user_prompt})
    sql = raw.content
    sql = sql.replace("```sql", "").replace("```", "").strip()
    return sql


# ── Helper: execute SQL ────────────────────────────────────────────
def execute_sql(sql: str) -> tuple[list, list]:
    conn = sqlite3.connect(str(DB_PATH))
    cursor = conn.cursor()
    try:
        cursor.execute(sql)
        rows = cursor.fetchall()
        col_names = [desc[0] for desc in cursor.description] if cursor.description else []
        return rows, col_names
    finally:
        conn.close()


# ── Helper: results → natural language ─────────────────────────────
def results_to_natural_language(question: str, sql: str, columns: list, rows: list) -> str:
    SYSTEM_PROMPT = """You are a helpful assistant that converts database query results into a clear, friendly, natural-language answer.
The user asked a question in plain English. You are given the SQL query that was generated and the raw results from the database.
Write a conversational response that directly answers the user's question. Be specific and include all the data.
Do NOT mention SQL, databases, tables, or columns — just answer naturally as if you know the information.
Do not use <think> tags. Keep the response concise."""

    # Format results as a readable table string
    if not rows:
        results_str = "No results found."
    else:
        header = " | ".join(columns)
        divider = "-" * len(header)
        data_rows = "\n".join([" | ".join(str(cell) for cell in row) for row in rows])
        results_str = f"{header}\n{divider}\n{data_rows}"

    prompt_template = ChatPromptTemplate.from_messages([
        ("system", SYSTEM_PROMPT),
        ("user", "User's question: {question}\n\nSQL Query used: {sql}\n\nResults:\n{results}\n\nPlease provide a natural-language answer:"),
    ])

    model = ChatGoogleGenerativeAI(model="gemini-2.5-flash", temperature=0.3)
    chain = prompt_template | model

    raw = chain.invoke({"question": question, "sql": sql, "results": results_str})
    return raw.content


# ── Root endpoint ──────────────────────────────────────────────────
@app.get("/")
async def root():
    return {
        "app": "SQL Genie — Text-to-SQL Chatbot API",
        "version": "1.0.0",
        "endpoints": {
            "POST /query": "Ask a question in natural language",
            "GET /schema": "View current database schema",
            "GET /tables": "List all tables with row counts",
            "POST /upload-csv": "Upload a CSV file as a new table",
            "GET /health": "Health check",
        },
    }


# ── Main query endpoint ───────────────────────────────────────────
@app.post("/query", response_model=QueryResponse)
async def query_database(req: QueryRequest):
    try:
        # Step 1: Extract schema
        schema = extract_schema()

        # Step 2: Generate SQL
        sql = text_to_sql(schema, req.question)

        # Step 3: Execute SQL
        rows, col_names = execute_sql(sql)

        # Step 4: Convert to natural language
        natural = results_to_natural_language(req.question, sql, col_names, rows)

        return QueryResponse(
            question=req.question,
            schema_info=schema,
            generated_sql=sql,
            raw_results=[list(row) for row in rows],
            column_names=col_names,
            natural_response=natural,
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── Schema endpoint ───────────────────────────────────────────────
@app.get("/schema")
async def get_schema():
    """Return the database schema with table names and columns."""
    try:
        engine = create_engine(DB_URL)
        inspector = inspect(engine)
        schema = {}
        for table_name in inspector.get_table_names():
            columns = inspector.get_columns(table_name)
            schema[table_name] = [col["name"] for col in columns]
        return {"schema": schema}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── Tables endpoint (with row counts) ─────────────────────────────
@app.get("/tables")
async def get_tables():
    """Return all table names with their row counts and column info."""
    try:
        conn = sqlite3.connect(str(DB_PATH))
        cursor = conn.cursor()
        engine = create_engine(DB_URL)
        inspector = inspect(engine)

        tables = []
        for table_name in inspector.get_table_names():
            columns = inspector.get_columns(table_name)
            cursor.execute(f"SELECT COUNT(*) FROM \"{table_name}\"")
            row_count = cursor.fetchone()[0]
            tables.append({
                "name": table_name,
                "columns": [col["name"] for col in columns],
                "row_count": row_count,
            })

        conn.close()
        return {"tables": tables}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── CSV Upload endpoint ───────────────────────────────────────────
@app.post("/upload-csv")
async def upload_csv(file: UploadFile = File(...)):
    """Upload a CSV file and create a new SQLite table from it."""
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are accepted.")

    try:
        # Read CSV content
        content = await file.read()
        text = content.decode("utf-8")
        reader = csv.reader(io.StringIO(text))
        rows = list(reader)

        if len(rows) < 2:
            raise HTTPException(status_code=400, detail="CSV must have a header row and at least one data row.")

        # Derive table name from filename (sanitize)
        raw_name = Path(file.filename).stem
        table_name = "".join(c if c.isalnum() or c == "_" else "_" for c in raw_name).strip("_").lower()
        if not table_name:
            table_name = "uploaded_table"

        headers = rows[0]
        data = rows[1:]

        # Sanitize column names
        clean_headers = []
        for h in headers:
            clean = "".join(c if c.isalnum() or c == "_" else "_" for c in h).strip("_").lower()
            if not clean:
                clean = "col"
            clean_headers.append(clean)

        # Create table and insert data
        conn = sqlite3.connect(str(DB_PATH))
        cursor = conn.cursor()

        # Drop if exists to allow re-upload
        cursor.execute(f"DROP TABLE IF EXISTS \"{table_name}\"")

        # Create table with TEXT columns (safe default)
        cols_def = ", ".join([f"\"{col}\" TEXT" for col in clean_headers])
        cursor.execute(f"CREATE TABLE \"{table_name}\" ({cols_def})")

        # Insert rows
        placeholders = ", ".join(["?"] * len(clean_headers))
        for row in data:
            # Pad or trim row to match header count
            padded = row[:len(clean_headers)]
            while len(padded) < len(clean_headers):
                padded.append("")
            cursor.execute(f"INSERT INTO \"{table_name}\" VALUES ({placeholders})", padded)

        conn.commit()
        conn.close()

        return {
            "message": f"Table '{table_name}' created successfully with {len(data)} rows.",
            "table_name": table_name,
            "columns": clean_headers,
            "row_count": len(data),
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to process CSV: {str(e)}")


# ── Health check ───────────────────────────────────────────────────
@app.get("/health")
async def health():
    return {"status": "ok"}


# ── Run with: uvicorn backend.api:app --reload ─────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.api:app", host="0.0.0.0", port=8000, reload=True)
