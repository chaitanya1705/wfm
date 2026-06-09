"""
server.py — Entry point for the ITCI Nexus Workforce Orchestration System.
Runs the FastAPI application using Uvicorn.
"""

import sys
import os

# Ensure the System directory is on the path for local imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import uvicorn

if __name__ == "__main__":
    uvicorn.run(
        "api:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        reload_dirs=[os.path.dirname(os.path.abspath(__file__))],
    )
