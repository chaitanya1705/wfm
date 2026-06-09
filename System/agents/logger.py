"""
logger.py -- Structured logging for the agentic pipeline.
All agent nodes use this to log detailed step-by-step progress to console.
"""

import logging
import sys
import time
from functools import wraps

# Configure root logger for agents
_handler = logging.StreamHandler(sys.stdout)
_handler.setFormatter(logging.Formatter(
    "[%(asctime)s] %(name)-28s | %(levelname)-5s | %(message)s",
    datefmt="%H:%M:%S",
))

agent_logger = logging.getLogger("nexus.agents")
agent_logger.setLevel(logging.DEBUG)
agent_logger.addHandler(_handler)
agent_logger.propagate = False


def get_agent_logger(name: str) -> logging.Logger:
    """Get a child logger for a specific agent or component."""
    return agent_logger.getChild(name)


def log_node(agent_name: str, node_name: str):
    """Decorator to log entry/exit/duration of a graph node."""
    def decorator(fn):
        logger = get_agent_logger(agent_name)

        @wraps(fn)
        def wrapper(state):
            logger.info("NODE [%s] -- ENTERING", node_name)
            t0 = time.perf_counter()
            try:
                result = fn(state)
                elapsed = time.perf_counter() - t0
                logger.info(
                    "NODE [%s] -- COMPLETED in %.2fs", node_name, elapsed
                )
                return result
            except Exception as e:
                elapsed = time.perf_counter() - t0
                logger.error(
                    "NODE [%s] -- FAILED after %.2fs: %s", node_name, elapsed, str(e)
                )
                raise
        return wrapper
    return decorator
