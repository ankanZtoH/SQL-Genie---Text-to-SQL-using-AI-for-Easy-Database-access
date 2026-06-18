from sqlalchemy.dialects import sqlite
from pydantic_core.core_schema import chain_schema
from sqlalchemy import create_engine,inspect
from rich import print
import json 
import re
db_url = f"sqlite:///amazon.db"


def extract_schema(db_url):
    engine = create_engine(db_url)

    inspector = inspect(engine)
    schema = {}
    for table_name in inspector.get_table_names():
        columns = inspector.get_columns(table_name)

        schema[table_name] = [col['name'] for col in columns]
    return json.dumps(schema)


from langchain_core.prompts import ChatPromptTemplate
from langchain_ollama import OllamaLLM

from langchain_google_genai import ChatGoogleGenerativeAI
from dotenv import load_dotenv

load_dotenv()

def text_to_sql(schema,prompt):
    SYSTEM_PROMPT = """
    You are an expert SQL generator. Given a database schema and a user prompt, generate a valid SQL query that answers the prompt. 
        Only use the tables and columns provided in the schema. ALWAYS ensure the SQL syntax is correct and avoid using any unsupported features. 
        Output only the SQL as your response will be directly used to query data from the database. No preamble please. Do not use <think> tags.
    """


    prompt_template = ChatPromptTemplate.from_messages([
        ("system", SYSTEM_PROMPT),
        ("user", "Schema:\n{schema}\n\nQuestion: {user_prompt}\n\nSQL Query:")
    ])


    # model = OllamaLLM(model="deepseek-r1:8b")
    model = ChatGoogleGenerativeAI(
        model="gemini-2.5-flash",
        temperature=0
    )

    chain = prompt_template | model

    raw = chain.invoke({"schema":schema,"user_prompt":prompt})
    # print(type(raw.content))
    sql = raw.content
    sql = sql.replace("```sql", "")
    sql = sql.replace("```", "")
    sql = sql.strip()

    return sql


schema = extract_schema(db_url)
prompt = "tell me all customer name "

sql_query = text_to_sql(schema,prompt)
print(sql_query)

import sqlite3
db_path = "amazon.db"

conn = sqlite3.connect(db_path)
cursor = conn.cursor()
results = cursor.execute(sql_query)

rows = results.fetchall()
print(rows)
