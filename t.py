import sqlite3

conn = sqlite3.connect("amazon.db")
cursor = conn.cursor()


cursor.execute("""
SELECT * from customers
""")

print(cursor.fetchall())