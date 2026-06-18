"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import styles from "./page.module.css";

const API_URL = "http://localhost:8000";

/* ── Floating SQL keywords for splash background ──────────── */
const SQL_KEYWORDS = [
  "SELECT", "FROM", "WHERE", "JOIN", "INSERT", "UPDATE",
  "DELETE", "GROUP BY", "ORDER BY", "HAVING", "LIMIT",
  "COUNT(*)", "AVG()", "SUM()", "DISTINCT", "AS",
  "INNER JOIN", "LEFT JOIN", "CREATE TABLE", "ALTER",
  "INDEX", "PRIMARY KEY", "FOREIGN KEY", "ON", "AND", "OR",
];

function FloatingKeywords() {
  return (
    <div className={styles.floatingKeywords} aria-hidden="true">
      {SQL_KEYWORDS.map((kw, i) => (
        <span
          key={i}
          className={styles.floatingWord}
          style={{
            left: `${(i * 17 + 5) % 90}%`,
            top: `${(i * 23 + 10) % 85}%`,
            animationDelay: `${i * 0.4}s`,
            animationDuration: `${6 + (i % 5) * 2}s`,
            fontSize: `${0.7 + (i % 4) * 0.15}rem`,
            opacity: 0.04 + (i % 3) * 0.02,
          }}
        >
          {kw}
        </span>
      ))}
    </div>
  );
}

/* ── Typing dots indicator ─────────────────────────────────── */
function TypingIndicator() {
  return (
    <div className={styles.typingIndicator}>
      <span className={styles.typingDot} style={{ animationDelay: "0s" }} />
      <span className={styles.typingDot} style={{ animationDelay: "0.2s" }} />
      <span className={styles.typingDot} style={{ animationDelay: "0.4s" }} />
    </div>
  );
}

/* ── Details Modal (popup for schema, SQL, raw results) ──── */
function DetailsModal({ data, onClose }) {
  // Close on Escape key
  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>Query Details</h2>
          <button className={styles.modalClose} onClick={onClose}>✕</button>
        </div>

        <div className={styles.modalBody}>
          {/* Question */}
          <div className={styles.detailSection}>
            <div className={styles.detailLabel}>
              <span>🧠</span> Your Question
            </div>
            <p className={styles.detailText}>&quot;{data.question}&quot;</p>
          </div>

          {/* Schema */}
          <div className={styles.detailSection}>
            <div className={styles.detailLabel}>
              <span>📋</span> Database Schema
            </div>
            <pre className={styles.codeBlock}>
              <code>{data.schema_info}</code>
            </pre>
          </div>

          {/* Generated SQL */}
          <div className={styles.detailSection}>
            <div className={styles.detailLabel}>
              <span>⚡</span> Generated SQL Query
            </div>
            <pre className={styles.codeBlock}>
              <code>{data.generated_sql}</code>
            </pre>
          </div>

          {/* Raw Results */}
          <div className={styles.detailSection}>
            <div className={styles.detailLabel}>
              <span>🔍</span> Raw Results ({data.raw_results.length} rows)
            </div>
            {data.raw_results.length > 0 ? (
              <div className={styles.tableWrapper}>
                <table className={styles.resultTable}>
                  <thead>
                    <tr>
                      {data.column_names.map((col, i) => (
                        <th key={i}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.raw_results.map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) => (
                          <td key={j}>{String(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.detailText}>No results found.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── CSV Upload Modal ──────────────────────────────────────── */
function UploadModal({ onClose, onUploadSuccess }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const uploadFile = async (file) => {
    if (!file.name.endsWith(".csv")) {
      setError("Only .csv files are accepted.");
      return;
    }
    setUploading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`${API_URL}/upload-csv`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Upload failed (${res.status})`);
      }
      const data = await res.json();
      setResult(data);
      if (onUploadSuccess) onUploadSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  };

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (file) uploadFile(file);
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>Upload CSV Dataset</h2>
          <button className={styles.modalClose} onClick={onClose}>✕</button>
        </div>

        <div className={styles.modalBody}>
          <p className={styles.uploadInfo}>
            Upload any CSV file from your disk. It will be automatically converted into a database table that you can query with natural language.
          </p>

          <div
            className={`${styles.dropZone} ${dragging ? styles.dropZoneActive : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleFileSelect}
              style={{ display: "none" }}
            />
            {uploading ? (
              <div className={styles.uploadingState}>
                <span className={styles.loadingSpinner} />
                <p>Uploading & creating table...</p>
              </div>
            ) : (
              <>
                <span className={styles.dropIcon}>📁</span>
                <p className={styles.dropText}>Drag & drop a CSV file here</p>
                <p className={styles.dropSubtext}>or click to browse files</p>
              </>
            )}
          </div>

          {error && (
            <div className={styles.uploadError}>
              <span>⚠️</span> {error}
            </div>
          )}

          {result && (
            <div className={styles.uploadSuccess}>
              <span>✅</span>
              <div>
                <p className={styles.successTitle}>{result.message}</p>
                <p className={styles.successDetail}>
                  Columns: {result.columns.join(", ")}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Chat message (clean chat style) ───────────────────────── */
function ChatMessage({ data, isNew }) {
  const [showDetails, setShowDetails] = useState(false);

  return (
    <>
      {/* User question bubble */}
      <div className={styles.userMessage}>
        <div className={styles.userBubble}>
          <p>{data.question}</p>
        </div>
      </div>

      {/* AI answer bubble */}
      <div className={styles.aiMessage}>
        <div className={styles.aiAvatar}>🧞</div>
        <div className={styles.aiBubble}>
          <p className={styles.answerText}>{data.natural_response}</p>
          <button
            className={styles.viewDetailsBtn}
            onClick={() => setShowDetails(true)}
          >
            <span>🔍</span> View Details
          </button>
        </div>
      </div>

      {showDetails && (
        <DetailsModal data={data} onClose={() => setShowDetails(false)} />
      )}
    </>
  );
}

/* ══════════════════════════════════════════════════════════════
   Main Page Component
   ══════════════════════════════════════════════════════════════ */
export default function Home() {
  const [showSplash, setShowSplash] = useState(true);
  const [transitioning, setTransitioning] = useState(false);
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [showUpload, setShowUpload] = useState(false);
  const chatEndRef = useRef(null);
  const inputRef = useRef(null);

  /* ── Fetch dynamic suggestions from database schema ──────── */
  const fetchSuggestions = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/tables`);
      if (!res.ok) return;
      const data = await res.json();
      const tables = data.tables || [];

      // Generate smart suggestions based on actual tables
      const generated = [];
      for (const table of tables) {
        const name = table.name;
        const cols = table.columns;
        const rowCount = table.row_count;

        // Suggestion 1: Show all data
        if (cols.length > 0) {
          const readableName = name.replace(/_/g, " ");
          generated.push(`What are all the ${readableName}?`);
        }
        // Suggestion 2: Count
        if (rowCount > 0) {
          const readableName = name.replace(/_/g, " ");
          generated.push(`How many ${readableName} are there?`);
        }
        // Suggestion 3: Column-specific
        if (cols.length > 1) {
          const readableName = name.replace(/_/g, " ");
          const col = cols.find(c => !c.includes("id")) || cols[1];
          generated.push(`Show me all ${col.replace(/_/g, " ")} from ${readableName}`);
        }
      }

      // Pick up to 4 diverse suggestions
      const unique = [...new Set(generated)];
      setSuggestions(unique.slice(0, 4));
    } catch {
      // Fallback suggestions
      setSuggestions([
        "What data is in the database?",
        "Show me all tables",
        "How many records are there?",
        "What columns are available?",
      ]);
    }
  }, []);

  useEffect(() => {
    if (!showSplash) {
      fetchSuggestions();
    }
  }, [showSplash, fetchSuggestions]);

  /* Auto-scroll to bottom on new messages */
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading]);

  /* Focus input when entering chat */
  useEffect(() => {
    if (!showSplash && inputRef.current) {
      inputRef.current.focus();
    }
  }, [showSplash]);

  /* ── Transition from splash → chat ───────────────────────── */
  const handleGetStarted = () => {
    setTransitioning(true);
    setTimeout(() => {
      setShowSplash(false);
      setTransitioning(false);
    }, 600);
  };

  /* ── Submit a question ───────────────────────────────────── */
  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || loading) return;

    setQuery("");
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${API_URL}/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Server error (${res.status})`);
      }

      const data = await res.json();
      setMessages((prev) => [...prev, data]);
    } catch (err) {
      setError(err.message || "Something went wrong. Is the backend running?");
    } finally {
      setLoading(false);
    }
  };

  /* ══════════════════════════════════════════════════════════
     SPLASH SCREEN
     ══════════════════════════════════════════════════════════ */
  if (showSplash) {
    return (
      <div className={`${styles.splashPage} ${transitioning ? styles.splashExit : ""}`}>
        <FloatingKeywords />

        {/* Ambient glow orbs */}
        <div className={styles.glowOrb1} />
        <div className={styles.glowOrb2} />
        <div className={styles.glowOrb3} />

        <div className={styles.splashContent}>
          <div className={styles.splashBadge}>
            <span className={styles.badgeDot} />
            AI-Powered Database Assistant
          </div>

          <h1 className={styles.splashTitle}>
            <span className={styles.titleWord1}>SQL</span>
            <span className={styles.titleWord2}>Genie</span>
          </h1>

          <p className={styles.splashSubtitle}>
            Ask anything in plain English — I&apos;ll query the database for you.
            <br />
            <span className={styles.subtitleHighlight}>
              No SQL knowledge needed.
            </span>
          </p>

          <button
            id="get-started-btn"
            className={styles.ctaButton}
            onClick={handleGetStarted}
          >
            <span className={styles.ctaText}>Get Started</span>
            <span className={styles.ctaArrow}>→</span>
            <div className={styles.ctaShine} />
          </button>

          <div className={styles.splashFeatures}>
            <div className={styles.featureChip}>
              <span>🧠</span> Natural Language
            </div>
            <div className={styles.featureChip}>
              <span>⚡</span> Instant SQL
            </div>
            <div className={styles.featureChip}>
              <span>💬</span> Human Answers
            </div>
          </div>
        </div>

        <div className={styles.splashFooter}>
          <p>Built with Gemini AI + FastAPI + Next.js</p>
        </div>
      </div>
    );
  }

  /* ══════════════════════════════════════════════════════════
     CHAT INTERFACE
     ══════════════════════════════════════════════════════════ */
  return (
    <div className={styles.chatPage}>
      {/* Header */}
      <header className={styles.chatHeader}>
        <div className={styles.headerLeft}>
          <div className={styles.headerLogo}>🧞</div>
          <div>
            <h1 className={styles.headerTitle}>SQL Genie</h1>
            <p className={styles.headerSubtitle}>Ask anything about your database</p>
          </div>
        </div>
        <div className={styles.headerRight}>
          <button
            className={styles.uploadBtn}
            onClick={() => setShowUpload(true)}
            title="Upload CSV Dataset"
          >
            <span>📁</span> Upload CSV
          </button>
          <div className={styles.statusBadge}>
            <span className={styles.statusDot} />
            Connected
          </div>
        </div>
      </header>

      {/* Messages area */}
      <main className={styles.chatMessages}>
        {messages.length === 0 && !loading && (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>🧞</div>
            <h2 className={styles.emptyTitle}>What would you like to know?</h2>
            <p className={styles.emptySubtitle}>
              Ask me anything about your database in plain English
            </p>
            <div className={styles.suggestionsGrid}>
              {suggestions.map((suggestion, i) => (
                <button
                  key={i}
                  className={styles.suggestionCard}
                  onClick={() => {
                    setQuery(suggestion);
                    inputRef.current?.focus();
                  }}
                >
                  <span className={styles.suggestionIcon}>✨</span>
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <ChatMessage key={i} data={msg} isNew={i === messages.length - 1} />
        ))}

        {loading && (
          <div className={styles.loadingState}>
            <div className={styles.aiAvatar}>🧞</div>
            <div className={styles.loadingContent}>
              <div className={styles.loadingLabel}>
                <span className={styles.loadingSpinner} />
                Processing your query...
              </div>
              <TypingIndicator />
            </div>
          </div>
        )}

        {error && (
          <div className={styles.errorState}>
            <span className={styles.errorIcon}>⚠️</span>
            <p>{error}</p>
            <button
              className={styles.errorDismiss}
              onClick={() => setError(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        <div ref={chatEndRef} />
      </main>

      {/* Input bar */}
      <footer className={styles.chatInputBar}>
        <form onSubmit={handleSubmit} className={styles.inputForm}>
          <input
            ref={inputRef}
            id="query-input"
            type="text"
            className={styles.queryInput}
            placeholder="Ask a question in plain English..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={loading}
            autoComplete="off"
          />
          <button
            id="submit-btn"
            type="submit"
            className={styles.sendButton}
            disabled={!query.trim() || loading}
          >
            {loading ? (
              <span className={styles.sendSpinner} />
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            )}
          </button>
        </form>
        <p className={styles.inputHint}>
          Powered by Gemini AI — All operations are shown transparently
        </p>
      </footer>

      {/* Upload CSV Modal */}
      {showUpload && (
        <UploadModal
          onClose={() => setShowUpload(false)}
          onUploadSuccess={() => fetchSuggestions()}
        />
      )}
    </div>
  );
}
