import logging
from typing import TypedDict

from langgraph.graph import StateGraph, START, END

from app.agents.planner import plan_research
from app.agents.reader import extract_evidence
from app.agents.critic import review_report
from app.services.web_search import search_web
from app.services.report_writer import write_report, revise_report
from app.services.citation_checker import validate_citations
from app.schemas import Source

logger = logging.getLogger(__name__)

MAX_SOURCES_FOR_REPORT = 4
MAX_SOURCE_CHARS_FOR_LLM = 3_000


class ResearchState(TypedDict, total=False):
    question: str
    queries: list[str]
    sources: list[Source]
    findings: list[dict]
    answer: str
    review: dict
    citation_audit: dict


def planning_node(state: ResearchState) -> dict:
    question = state["question"].strip()
    try:
        queries = plan_research(question)
    except Exception:
        logger.exception("Planner failed; using the original question.")
        queries = [question]
    return {"queries": queries}


def search_node(state: ResearchState) -> dict:
    sources = search_web(state["queries"])
    if not sources:
        raise RuntimeError("Web search returned no sources.")
    sources = sources[:MAX_SOURCES_FOR_REPORT]
    for source in sources:
        source.content = (source.content or "")[:MAX_SOURCE_CHARS_FOR_LLM]
    return {"sources": sources}


def reader_node(state: ResearchState) -> dict:
    return {"findings": extract_evidence(state["question"], state["sources"])}


def writer_node(state: ResearchState) -> dict:
    answer = write_report(state["question"], state["sources"], state["findings"])
    if not answer or not answer.strip():
        raise RuntimeError("Report writer returned an empty report.")
    return {"answer": answer}


def critic_node(state: ResearchState) -> dict:
    try:
        review = review_report(state["question"], state["answer"], state["findings"])
    except Exception:
        logger.exception("Critic failed; retaining the draft.")
        review = {"approved": False, "skipped": True, "issues": [], "feedback": ""}
    return {"review": review}


def route_after_critic(state: ResearchState) -> str:
    review = state["review"]
    if review.get("skipped") or review["approved"]:
        return "citation_check"
    return "revision"


def revision_node(state: ResearchState) -> dict:
    review = state["review"]
    feedback = "\n".join([review.get("feedback", ""), *review.get("issues", [])])
    try:
        revised = revise_report(
            state["question"], state["answer"], state["findings"], feedback
        )
        if not revised.strip():
            raise RuntimeError("Revision returned an empty report.")
        return {"answer": revised, "review": {**review, "revised": True}}
    except Exception:
        logger.exception("Revision failed; retaining the draft.")
        return {"review": {**review, "revision_failed": True}}


def citation_check_node(state: ResearchState) -> dict:
    answer = state["answer"]
    review = state["review"]
    audit = validate_citations(answer, state["sources"])
    notes = []
    if review.get("skipped"):
        notes.append("Automated quality review was unavailable.")
    elif review.get("revision_failed"):
        notes.append("Quality review found issues, but the revision could not be completed.")
    elif review.get("revised"):
        notes.append("The report was revised after review; the revised text has not been reviewed again.")
    elif review.get("partial"):
        notes.append("Automated quality review covered only the beginning of the report.")
    if audit["invalid_citations"]:
        notes.append("Some numbered references could not be matched to a source.")
    if notes:
        answer += "\n\n> **Review status:** " + " ".join(notes)
    return {"citation_audit": audit, "answer": answer}


def build_research_graph():
    graph = StateGraph(ResearchState)
    graph.add_node("planner", planning_node)
    graph.add_node("search", search_node)
    graph.add_node("reader", reader_node)
    graph.add_node("writer", writer_node)
    graph.add_node("critic", critic_node)
    graph.add_node("revision", revision_node)
    graph.add_node("citation_check", citation_check_node)

    graph.add_edge(START, "planner")
    graph.add_edge("planner", "search")
    graph.add_edge("search", "reader")
    graph.add_edge("reader", "writer")
    graph.add_edge("writer", "critic")
    graph.add_conditional_edges(
        "critic", route_after_critic,
        {"revision": "revision", "citation_check": "citation_check"},
    )
    graph.add_edge("revision", "citation_check")
    graph.add_edge("citation_check", END)
    return graph.compile()


research_graph = build_research_graph()


def run_research(question: str) -> ResearchState:
    return research_graph.invoke({"question": question})
