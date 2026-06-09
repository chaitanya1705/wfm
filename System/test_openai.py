"""
test_openai.py -- Test OpenAI API key and list available models.
Run: python test_openai.py
"""

import os
import sys
from pathlib import Path
from dotenv import load_dotenv

# Load .env
env_path = Path(__file__).resolve().parent / ".env"
load_dotenv(env_path)

api_key = os.environ.get("OPENAI_API_KEY", "")
if not api_key:
    print("[FAIL] OPENAI_API_KEY is not set in .env")
    sys.exit(1)

print(f"[INFO] API key loaded: {api_key[:8]}...{api_key[-4:]}")
print(f"[INFO] Key length: {len(api_key)} characters")
print()

# ---- Test 1: List models ----
print("=" * 60)
print("TEST 1: Listing available models via OpenAI API")
print("=" * 60)

try:
    from openai import OpenAI
    client = OpenAI(api_key=api_key)
    models = client.models.list()
    model_ids = sorted([m.id for m in models.data])

    chat_models = [m for m in model_ids if any(k in m for k in ["gpt", "o1", "o3", "chatgpt"])]
    other_models = [m for m in model_ids if m not in chat_models]

    print(f"\n[OK] Total models accessible: {len(model_ids)}")
    print(f"\n--- Chat / GPT Models ({len(chat_models)}) ---")
    for m in chat_models:
        print(f"  - {m}")

    if other_models:
        print(f"\n--- Other Models ({len(other_models)}) ---")
        for m in other_models[:20]:
            print(f"  - {m}")
        if len(other_models) > 20:
            print(f"  ... and {len(other_models) - 20} more")

except Exception as e:
    print(f"[FAIL] Could not list models: {e}")

# ---- Test 2: Try chat completions with different models ----
print()
print("=" * 60)
print("TEST 2: Testing chat completion with candidate models")
print("=" * 60)

test_models = ["gpt-4o-mini", "gpt-3.5-turbo", "gpt-4o", "gpt-4", "gpt-4-turbo"]

for model_name in test_models:
    try:
        from openai import OpenAI
        client = OpenAI(api_key=api_key)
        response = client.chat.completions.create(
            model=model_name,
            messages=[{"role": "user", "content": "Say OK"}],
            max_tokens=5,
        )
        reply = response.choices[0].message.content.strip()
        print(f"  [OK]   {model_name:20s} -> responded: {reply}")
    except Exception as e:
        err_msg = str(e)
        if "403" in err_msg:
            print(f"  [DENY] {model_name:20s} -> 403 Access Denied (project restriction)")
        elif "404" in err_msg:
            print(f"  [SKIP] {model_name:20s} -> 404 Model not found")
        else:
            print(f"  [FAIL] {model_name:20s} -> {err_msg[:80]}")

print()
print("=" * 60)
print("DONE. Use a model marked [OK] in your .env as OPENAI_MODEL.")
print("=" * 60)
