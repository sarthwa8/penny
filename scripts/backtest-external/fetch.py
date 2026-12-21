# Download what the external backtests need into ./data (about 265 MB).
# SWE-chat is gated: accept its terms at
# https://huggingface.co/datasets/SALT-NLP/SWE-chat and run `hf auth login`.
#   pip install duckdb huggingface_hub && python fetch.py
import duckdb
from huggingface_hub import hf_hub_download

hf_hub_download("netpreme/coding_agent_traces", "opus-pro/train-00000-of-00001.parquet", repo_type="dataset", local_dir="data/netpreme")

# the token columns of SWE-chat's 6.4 GB conversations table, plus the first
# 2,000 characters of each prompt (promptwords.py); no other message text
con = duckdb.connect()
con.sql("INSTALL httpfs; LOAD httpfs; CREATE SECRET hf (TYPE HUGGINGFACE, PROVIDER credential_chain)")
con.sql("""COPY (
  SELECT session_id, user_id, repo_id, turn_number, conversation_turn_number, response_id, content_block_index,
         role, turn_type, is_conversational, is_first_turn, model, timestamp,
         input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens, agent,
         CASE WHEN role='user' AND is_conversational THEN left(content, 2000) END AS prompt
  FROM 'hf://datasets/SALT-NLP/SWE-chat/conversations.parquet'
  WHERE agent IN ('Claude Code', 'Codex')
) TO 'data/swechat_tokens.parquet' (FORMAT parquet)""")
print("data ready")

# public Codex logs that record plan-limit usage (limits_codex.py); about 900 MB
from huggingface_hub import snapshot_download
for d in ["basedlsg/codex-assistant-rollouts", "mucahitrtn/repro-agent-traces-claude-codex",
          "build-small-hackathon/lost-found-desk-codex-traces", "build-small-hackathon/agent-trace-privacy-scrubber-codex-traces",
          "build-small-hackathon/NeuroBait-Codex-Traces", "build-small-hackathon/best-man-speech-codex-traces",
          "jdsouza/council-of-chuckles-codex-traces"]:
    snapshot_download(d, repo_type="dataset", local_dir=f"data/codex_limits/{d.replace('/', '__')}", allow_patterns=["*.jsonl", "*.json"])
print("codex limit logs ready")
