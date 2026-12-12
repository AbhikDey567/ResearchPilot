import { useCallback, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Menu,
  X,
  Plus,
  Search,
  Clock3,
  FileText,
  Trash2,
  LoaderCircle,
  BookOpen,
  ArrowRight,
} from "lucide-react";
import "./index.css";

const API_BASE = "http://127.0.0.1:8000/api";

function App() {
  // Research state
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  // History state
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [activeJobId, setActiveJobId] = useState(null);
  const [openingJobId, setOpeningJobId] = useState(null);
  const [deletingJobId, setDeletingJobId] = useState(null);

  // Load saved research
  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");

    try {
      const response = await fetch(`${API_BASE}/research/history`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load research history.");
      }

      setHistory(Array.isArray(data) ? data : []);
    } catch (err) {
      setHistoryError(
        err.message || "Could not connect to the research history API."
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Markdown and citation rendering
  const markdownComponents = {
    p: ({ children }) => <p>{renderCitations(children, result?.sources)}</p>,
    li: ({ children }) => <li>{renderCitations(children, result?.sources)}</li>,
    td: ({ children }) => <td>{renderCitations(children, result?.sources)}</td>,
    th: ({ children }) => <th>{renderCitations(children, result?.sources)}</th>,
    blockquote: ({ children }) => (
      <blockquote>{renderCitations(children, result?.sources)}</blockquote>
    ),
    h1: ({ children }) => <h1>{renderCitations(children, result?.sources)}</h1>,
    h2: ({ children }) => <h2>{renderCitations(children, result?.sources)}</h2>,
    h3: ({ children }) => <h3>{renderCitations(children, result?.sources)}</h3>,
  };

  function renderCitations(children, sources) {
    if (!Array.isArray(children)) {
      children = [children];
    }

    return children.map((child, index) => {
      if (typeof child !== "string") {
        return child;
      }

      const parts = child.split(/(\[\d+\])/g);

      return parts.map((part, partIndex) => {
        const match = part.match(/^\[(\d+)\]$/);

        if (!match) return part;

        const source = sources?.[Number(match[1]) - 1];

        if (!source?.url) return part;

        return (
          <a
            key={`${index}-${partIndex}`}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-citation"
            title={`Open source ${match[1]}: ${source.title}`}
          >
            [{match[1]}]
          </a>
        );
      });
    });
  }

  // Submit a research question
  async function handleResearch(event) {
    event.preventDefault();

    const question = query.trim();

    if (question.length < 3 || loading) return;

    setLoading(true);
    setError("");
    setResult(null);
    setActiveJobId(null);

    try {
      const response = await fetch(`${API_BASE}/research`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Research could not be completed.");
      }

      setResult(data);
      await loadHistory();
    } catch (err) {
      setError(
        err.message ||
          "Could not connect to ResearchPilot. Check that the backend is running."
      );
    } finally {
      setLoading(false);
    }
  }

  // Open a saved report
  async function openSavedResearch(jobId) {
    if (openingJobId !== null) return;

    setOpeningJobId(jobId);
    setError("");
    setHistoryError("");

    try {
      const response = await fetch(
        `${API_BASE}/research/history/${jobId}`
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not open this report.");
      }

      setResult({
        question: data.question,
        answer: data.answer,
        sources: data.sources || [],
      });
      setQuery(data.question);
      setActiveJobId(jobId);
      setSidebarOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setHistoryError(err.message || "Could not open this report.");
    } finally {
      setOpeningJobId(null);
    }
  }

  // Delete a saved report
  async function deleteSavedResearch(event, jobId) {
    event.stopPropagation();

    if (deletingJobId !== null) return;

    const confirmed = window.confirm(
      "Delete this saved research report and its associated data?"
    );

    if (!confirmed) return;

    setDeletingJobId(jobId);
    setHistoryError("");

    try {
      const response = await fetch(
        `${API_BASE}/research/history/${jobId}`,
        { method: "DELETE" }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not delete this report.");
      }

      setHistory((previous) =>
        previous.filter((item) => item.id !== jobId)
      );

      if (activeJobId === jobId) {
        setResult(null);
        setActiveJobId(null);
        setQuery("");
      }
    } catch (err) {
      setHistoryError(err.message || "Could not delete this report.");
    } finally {
      setDeletingJobId(null);
    }
  }

  // Reset the research workspace
  function startNewResearch() {
    setQuery("");
    setResult(null);
    setError("");
    setActiveJobId(null);
    document.getElementById("research-input")?.focus();
  }

  // Application layout
  return (
    <div className="app-shell">
      <header className="minimal-header">
        <button
          className="icon-button"
          type="button"
          aria-label={sidebarOpen ? "Close history" : "Open history"}
          aria-expanded={sidebarOpen}
          aria-controls="history-sidebar"
          onClick={() => setSidebarOpen(!sidebarOpen)}
        >
          {sidebarOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <button
          className="brand-name"
          type="button"
          onClick={startNewResearch}
        >
          ResearchPilot
        </button>
      </header>
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close history"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside id="history-sidebar" className="sidebar" hidden={!sidebarOpen}>
        <button
          className="new-research"
          onClick={() => {
            startNewResearch();
            setSidebarOpen(false);
          }}
        >
          <Plus size={17} /> New research
        </button>
        <h2 className="sidebar-label">History</h2>
        <div className="history-list">
          {historyLoading ? (
            <p className="history-message">
              <LoaderCircle size={15} className="history-spinner" />
              Loading history...
            </p>
          ) : historyError && history.length === 0 ? (
            <p className="history-message">{historyError}</p>
          ) : history.length === 0 ? (
            <div className="empty-history">
              <Clock3 size={19} />
              <p>Your saved research will appear here.</p>
            </div>
          ) : (
            history.map((item) => (
              <div
                className={`history-item ${
                  activeJobId === item.id ? "active" : ""
                }`}
                key={item.id}
              >
                <button
                  className="history-open"
                  onClick={() => openSavedResearch(item.id)}
                  disabled={openingJobId !== null}
                  type="button"
                  title={item.question}
                >
                  <FileText size={15} />
                  <span>{item.question}</span>
                  {openingJobId === item.id && (
                    <LoaderCircle size={14} className="history-spinner" />
                  )}
                </button>

                <button
                  className="history-delete"
                  onClick={(event) => deleteSavedResearch(event, item.id)}
                  disabled={deletingJobId !== null}
                  type="button"
                  aria-label={`Delete report: ${item.question}`}
                  title="Delete report"
                >
                  {deletingJobId === item.id ? (
                    <LoaderCircle size={14} className="history-spinner" />
                  ) : (
                    <Trash2 size={14} />
                  )}
                </button>
              </div>
            ))
          )}

          {!historyLoading && historyError && history.length > 0 && (
            <p className="history-message">{historyError}</p>
          )}

          <button
            className="history-refresh"
            onClick={loadHistory}
            disabled={historyLoading}
            type="button"
          >
            <Clock3 size={14} />
            Refresh history
          </button>
        </div>
      </aside>

      <main className={`main-content ${result || loading || error ? "has-content" : ""}`}>
        <section className="hero">
          <h1>What's on your mind?</h1>
          <form className="research-form" onSubmit={handleResearch}>
            <textarea
              id="research-input"
              aria-label="Research question"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Enter your research question..."
              rows={1}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  event.currentTarget.form.requestSubmit();
                }
              }}
            />
            <button
              className="research-button"
              type="submit"
              aria-label={loading ? "Researching" : "Start research"}
              disabled={query.trim().length < 3 || loading}
            >
              {loading ? (
                <LoaderCircle size={20} className="history-spinner" />
              ) : (
                <Search size={20} />
              )}
            </button>
          </form>
          {error && (
            <div className="result-error" role="alert">
              <strong>Research failed</strong>
              <p>{error}</p>
            </div>
          )}

          {loading && (
            <div className="research-status" role="status">
              <span className="loading-spinner" />
              <div>
                <strong>Investigating your question</strong>
                <p>Searching the web and synthesizing relevant evidence...</p>
              </div>
            </div>
          )}

          {result && (
            <section
              className="results-panel"
              id="reports"
              aria-live="polite"
            >
              <div className="results-heading">
                <div>
                  <span className="results-eyebrow">
                    Research results
                  </span>
                  <h2>Your research report</h2>
                  <p>{result.question}</p>
                </div>
                <span className="source-count">
                  {result.sources.length} sources
                </span>
              </div>

              <div className="answer-content">
                <div className="research-report">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={markdownComponents}
                  >
                    {result.answer}
                  </ReactMarkdown>
                </div>
              </div>

              <div className="sources-section" id="sources">
                <h3>
                  <BookOpen size={17} /> Sources consulted
                </h3>

                {result.sources.map((source, index) => (
                  <article className="source-item" key={source.url}>
                    <span className="source-number">{index + 1}</span>
                    <div className="source-info">
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {source.title}
                        <ArrowRight size={14} />
                      </a>
                      <p>{source.content}</p>
                      <span className="source-url">{source.url}</span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
