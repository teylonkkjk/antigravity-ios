import argparse
import base64
import json
import os
import random
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, Generator, List, Optional, Tuple

from flask import Flask, Response, jsonify, request
import psutil
import requests

BRIDGE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BRIDGE_DIR / "config.json"
DEFAULT_PORT = 8787
INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"
SKIP_DIRS = {
    "node_modules",
    ".git",
    "dist",
    "build",
    "build_ios",
    "__pycache__",
    ".venv",
    "venv",
    ".next",
    "Payload",
}

DEFAULT_WORKSPACE_CANDIDATE = Path(r"C:\Users\dev.teylonkkjk\.gemini\antigravity\scratch")


def default_workspace_root() -> str:
    if DEFAULT_WORKSPACE_CANDIDATE.exists():
        return str(DEFAULT_WORKSPACE_CANDIDATE)
    home_scratch = Path.home() / ".gemini" / "antigravity" / "scratch"
    if home_scratch.exists():
        return str(home_scratch)
    return str(Path.home())


def load_or_create_config(config_path: Path = CONFIG_PATH) -> Dict[str, Any]:
    if config_path.exists():
        try:
            data = json.loads(config_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                data.setdefault("port", DEFAULT_PORT)
                data.setdefault("pin", f"{random.randint(100000, 999999)}")
                data.setdefault("workspace_root", default_workspace_root())
                data.setdefault("gemini_api_key", "")
                return data
        except Exception:
            pass

    cfg = {
        "port": DEFAULT_PORT,
        "pin": f"{random.randint(100000, 999999)}",
        "workspace_root": default_workspace_root(),
        "gemini_api_key": "",
    }
    config_path.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    return cfg


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"


def get_tailscale_ip() -> Optional[str]:
    try:
        addrs = psutil.net_if_addrs()
        for iface, iface_addrs in addrs.items():
            for addr in iface_addrs:
                if addr.family == socket.AF_INET and addr.address.startswith("100."):
                    return addr.address
            if "tailscale" in iface.lower():
                for addr in iface_addrs:
                    if addr.family == socket.AF_INET:
                        return addr.address
    except Exception:
        pass
    return None


def resolve_workspace_dir(workspace_root: Path, workspace_name: str) -> Path:
    clean = (workspace_name or "").strip()
    if not clean:
        raise ValueError("Workspace não informado.")
    target = (workspace_root / clean).resolve()
    root_resolved = workspace_root.resolve()
    if target != root_resolved and root_resolved not in target.parents:
        raise PermissionError("Workspace fora do diretório permitido.")
    if not target.exists() or not target.is_dir():
        raise FileNotFoundError(f"Workspace '{clean}' não encontrado.")
    return target


def resolve_safe_path(workspace_dir: Path, rel_path: str) -> Path:
    clean = (rel_path or "").strip().lstrip("/\\")
    if not clean:
        raise ValueError("Caminho de arquivo inválido.")
    target = (workspace_dir / clean).resolve()
    ws_resolved = workspace_dir.resolve()
    if target != ws_resolved and ws_resolved not in target.parents:
        raise PermissionError("Acesso bloqueado: path traversal detectado.")
    return target


def iter_workspace_files(workspace_dir: Path, query: str = "", limit: int = 80) -> List[str]:
    q = query.strip().lower()
    results: List[str] = []
    for root, dirs, files in os.walk(workspace_dir):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith("."))
        for fname in sorted(files):
            full = Path(root) / fname
            rel = full.relative_to(workspace_dir).as_posix()
            if not q or q in rel.lower():
                results.append(rel)
                if len(results) >= limit:
                    return results
    return results


def get_git_branch(workspace_dir: Path) -> Optional[str]:
    if not (workspace_dir / ".git").exists():
        return None
    try:
        proc = subprocess.run(
            ["git", "branch", "--show-current"],
            cwd=str(workspace_dir),
            capture_output=True,
            text=True,
            timeout=3,
        )
        branch = proc.stdout.strip()
        return branch or None
    except Exception:
        return None


def run_powershell_cmd(workspace_dir: Path, command: str, timeout: int = 25) -> Dict[str, Any]:
    shell_exe = "powershell" if os.name == "nt" else "bash"
    args = (
        [shell_exe, "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command]
        if os.name == "nt"
        else [shell_exe, "-lc", command]
    )
    proc = subprocess.run(
        args,
        cwd=str(workspace_dir),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
    )
    return {
        "stdout": proc.stdout[-12000:],
        "stderr": proc.stderr[-6000:],
        "exitCode": proc.returncode,
        "cwd": str(workspace_dir),
    }


def execute_workspace_tool(
    workspace_dir: Path, name: str, args: Dict[str, Any]
) -> Tuple[str, bool]:
    try:
        if name == "list_workspace_files":
            query = str(args.get("query", ""))
            files = iter_workspace_files(workspace_dir, query=query, limit=100)
            return json.dumps({"files": files, "count": len(files)}, ensure_ascii=False), False

        if name == "read_workspace_file":
            rel_path = str(args.get("path", ""))
            target = resolve_safe_path(workspace_dir, rel_path)
            if not target.is_file():
                return json.dumps({"error": f"Arquivo não encontrado: {rel_path}"}), True
            lines = target.read_text(encoding="utf-8", errors="replace").splitlines()
            start = max(1, int(args.get("start_line") or 1))
            end = min(len(lines), int(args.get("end_line") or min(len(lines), start + 249)))
            numbered = [
                f"{idx}: {lines[idx - 1]}" for idx in range(start, end + 1)
            ]
            return (
                json.dumps(
                    {
                        "path": rel_path,
                        "total_lines": len(lines),
                        "range": f"{start}-{end}",
                        "content": "\n".join(numbered)[:28000],
                    },
                    ensure_ascii=False,
                ),
                False,
            )

        if name == "search_in_workspace":
            pattern = str(args.get("pattern", "")).strip()
            if not pattern:
                return json.dumps({"error": "pattern obrigatório"}), True
            matches: List[str] = []
            regex = re.compile(re.escape(pattern), re.IGNORECASE)
            for rel in iter_workspace_files(workspace_dir, limit=250):
                p = workspace_dir / rel
                if p.stat().st_size > 400_000:
                    continue
                try:
                    for line_no, line in enumerate(
                        p.read_text(encoding="utf-8", errors="ignore").splitlines(), start=1
                    ):
                        if regex.search(line):
                            matches.append(f"{rel}:{line_no}: {line.strip()[:180]}")
                            if len(matches) >= 50:
                                return json.dumps({"matches": matches}, ensure_ascii=False), False
                except Exception:
                    continue
            return json.dumps({"matches": matches}, ensure_ascii=False), False

        if name == "write_workspace_file":
            rel_path = str(args.get("path", ""))
            content = str(args.get("content", ""))
            target = resolve_safe_path(workspace_dir, rel_path)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
            return json.dumps({"ok": True, "path": rel_path, "bytes": len(content.encode("utf-8"))}), False

        if name == "run_powershell":
            cmd = str(args.get("command", "")).strip()
            if not cmd:
                return json.dumps({"error": "command obrigatório"}), True
            res = run_powershell_cmd(workspace_dir, cmd)
            return json.dumps(res, ensure_ascii=False), res["exitCode"] != 0

        return json.dumps({"error": f"Ferramenta desconhecida: {name}"}), True
    except Exception as exc:
        return json.dumps({"error": str(exc)}, ensure_ascii=False), True


WORKSPACE_TOOLS = [
    {
        "type": "function",
        "name": "list_workspace_files",
        "description": "Lista arquivos no workspace ativo do Windows.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Filtro opcional por substring do caminho."}
            },
        },
    },
    {
        "type": "function",
        "name": "read_workspace_file",
        "description": "Lê linhas de um arquivo dentro do workspace ativo.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Caminho relativo do arquivo."},
                "start_line": {"type": "integer", "description": "Linha inicial (1-based)."},
                "end_line": {"type": "integer", "description": "Linha final inclusiva."},
            },
            "required": ["path"],
        },
    },
    {
        "type": "function",
        "name": "search_in_workspace",
        "description": "Busca texto/símbolo nos arquivos do workspace ativo.",
        "parameters": {
            "type": "object",
            "properties": {
                "pattern": {"type": "string", "description": "Texto ou símbolo para buscar."}
            },
            "required": ["pattern"],
        },
    },
    {
        "type": "function",
        "name": "write_workspace_file",
        "description": "Cria ou sobrescreve um arquivo dentro do workspace ativo.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Caminho relativo do arquivo."},
                "content": {"type": "string", "description": "Conteúdo completo UTF-8."},
            },
            "required": ["path", "content"],
        },
    },
    {
        "type": "function",
        "name": "run_powershell",
        "description": "Executa um comando PowerShell dentro do workspace ativo (testes, git, build).",
        "parameters": {
            "type": "object",
            "properties": {
                "command": {"type": "string", "description": "Comando PowerShell."}
            },
            "required": ["command"],
        },
    },
]


def sse_line(event: str, payload: Dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


AGY_MODEL_MAP: Dict[str, str] = {
    "gemini-4-hydrogen": "gemini-4-hydrogen-medium",
    "gemini-4-argon": "gemini-pro-orchestrator-argon",
    "gemini-4-carbon": "gemini-4-carbon-high",
    "gemini-3.5-flash-lite": "gemini-4-hydrogen-low",
}

UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE
)


def is_uuid(value: Optional[str]) -> bool:
    return bool(value and UUID_RE.match(value.strip()))


def find_agy_executable() -> Optional[str]:
    which = shutil.which("agy")
    if which:
        return which
    candidates = [
        Path.home() / "AppData" / "Local" / "agy" / "bin" / "agy.exe",
        Path.home() / ".local" / "bin" / "agy.exe",
        Path.home() / ".local" / "bin" / "agy",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return None


def map_model_for_agy(model: str) -> Optional[str]:
    clean = (model or "").strip()
    if not clean or clean == "antigravity-preview-09-2026":
        return None
    return AGY_MODEL_MAP.get(clean)


def parse_agy_ndjson_event(evt: Dict[str, Any], state: Dict[str, Any]) -> List[Tuple[str, Dict[str, Any]]]:
    """Maps an `agy --output-format stream-json` NDJSON event to Bridge SSE events."""
    out: List[Tuple[str, Dict[str, Any]]] = []
    etype = evt.get("event")

    conv_id = evt.get("conversation_id")
    if conv_id and not state.get("sent_conv_id"):
        state["sent_conv_id"] = True
        out.append(("meta", {"interactionId": conv_id}))

    if etype == "step_update":
        su = evt.get("step_update") or {}
        if not conv_id and su.get("conversation_id") and not state.get("sent_conv_id"):
            state["sent_conv_id"] = True
            out.append(("meta", {"interactionId": su["conversation_id"]}))

        stype = str(su.get("step_type") or "")
        step_state = str(su.get("state") or "")
        step_idx = su.get("step_index", 0)
        step_id = f"agy_step_{step_idx}"

        if stype == "user_input":
            return out

        if stype in ("thought", "thinking"):
            thought_txt = su.get("text_delta") or su.get("thought_delta") or su.get("summary_delta") or ""
            if thought_txt:
                out.append(("thought", {"text": thought_txt}))
            return out

        if stype == "agent_response":
            thought_txt = su.get("thought_delta") or su.get("thinking_delta") or ""
            if thought_txt:
                out.append(("thought", {"text": thought_txt}))
            delta = su.get("text_delta") or ""
            if delta:
                state["streamed_text"] = True
                out.append(("text", {"text": delta}))
            return out

        # Tool or other agentic step
        tool_name = su.get("tool_name") or su.get("name") or stype or "agent_tool"
        started_steps = state.setdefault("started_steps", set())
        if step_state == "ACTIVE" and step_id not in started_steps:
            started_steps.add(step_id)
            out.append(
                (
                    "tool_call",
                    {
                        "id": step_id,
                        "name": tool_name,
                        "arguments": su.get("arguments") or su.get("input") or {},
                    },
                )
            )
        elif step_state in ("DONE", "ERROR", "CANCELED"):
            if step_id not in started_steps:
                started_steps.add(step_id)
                out.append(
                    (
                        "tool_call",
                        {
                            "id": step_id,
                            "name": tool_name,
                            "arguments": su.get("arguments") or su.get("input") or {},
                        },
                    )
                )
            out.append(
                (
                    "tool_result",
                    {
                        "id": step_id,
                        "name": tool_name,
                        "result": su.get("output") or su.get("result") or su.get("summary") or step_state,
                        "error": step_state == "ERROR",
                    },
                )
            )
        return out

    if etype == "result":
        res = evt.get("result") or {}
        if res.get("conversation_id") and not state.get("sent_conv_id"):
            state["sent_conv_id"] = True
            out.append(("meta", {"interactionId": res["conversation_id"]}))

        status = str(res.get("status") or "")
        if status == "ERROR" or res.get("error"):
            out.append(("error", {"message": str(res.get("error") or "Erro no Antigravity CLI.")}))
            return out

        resp_text = res.get("response") or ""
        if resp_text and not state.get("streamed_text"):
            state["streamed_text"] = True
            out.append(("text", {"text": resp_text}))

        usage = res.get("usage") or {}
        if usage:
            out.append(
                (
                    "usage",
                    {
                        "totalTokens": usage.get("total_tokens"),
                        "inputTokens": usage.get("input_tokens"),
                        "outputTokens": usage.get("output_tokens"),
                        "thoughtTokens": usage.get("thinking_tokens"),
                    },
                )
            )
    return out


def create_app(config: Dict[str, Any], log_fn=None) -> Flask:
    app = Flask(__name__)

    def log(msg: str) -> None:
        if log_fn:
            log_fn(msg)

    @app.after_request
    def add_cors_headers(resp: Response) -> Response:
        resp.headers["Access-Control-Allow-Origin"] = "*"
        resp.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Antigravity-Pin"
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        return resp

    @app.before_request
    def auth_and_preflight():
        if request.method == "OPTIONS":
            return ("", 204)
        if request.path.startswith("/api/"):
            pin = request.headers.get("X-Antigravity-Pin", "").strip()
            if pin != str(config["pin"]):
                return jsonify({"error": "PIN inválido"}), 401
        return None

    @app.get("/api/health")
    def health():
        root = Path(config["workspace_root"])
        ws_count = 0
        if root.exists():
            ws_count = sum(1 for p in root.iterdir() if p.is_dir() and not p.name.startswith("."))
        server_key = (config.get("gemini_api_key") or os.environ.get("GEMINI_API_KEY") or "").strip()
        agy_path = find_agy_executable()
        antigravity_local = bool(
            os.environ.get("ANTIGRAVITY_LS_ADDRESS") and os.environ.get("ANTIGRAVITY_CSRF_TOKEN")
        )
        auth_mode = "google-account-cli" if agy_path else ("api-key" if server_key else "none")
        log("GET /api/health")
        return jsonify(
            {
                "hostname": socket.gethostname(),
                "lanIp": get_lan_ip(),
                "tailscaleIp": get_tailscale_ip(),
                "cpuPercent": psutil.cpu_percent(interval=None),
                "ramPercent": psutil.virtual_memory().percent,
                "workspaceRoot": str(root),
                "workspaceCount": ws_count,
                "hasServerApiKey": bool(server_key or agy_path),
                "antigravityCliAvailable": bool(agy_path),
                "authMode": auth_mode,
                "antigravityLocalAvailable": antigravity_local,
            }
        )

    @app.get("/api/workspaces")
    def workspaces():
        root = Path(config["workspace_root"])
        items = []
        if root.exists():
            for entry in root.iterdir():
                if entry.is_dir() and not entry.name.startswith("."):
                    items.append(
                        {
                            "name": entry.name,
                            "path": str(entry),
                            "updatedAt": int(entry.stat().st_mtime * 1000),
                            "gitBranch": get_git_branch(entry),
                        }
                    )
        items.sort(key=lambda x: x["updatedAt"], reverse=True)
        return jsonify({"workspaces": items})

    @app.get("/api/files")
    def files():
        ws_name = request.args.get("workspace", "")
        query = request.args.get("q", "")
        try:
            ws_dir = resolve_workspace_dir(Path(config["workspace_root"]), ws_name)
        except Exception as exc:
            return jsonify({"error": str(exc), "files": []}), 400
        return jsonify({"files": iter_workspace_files(ws_dir, query=query, limit=80)})

    @app.get("/api/file")
    def read_file_endpoint():
        ws_name = request.args.get("workspace", "")
        rel_path = request.args.get("path", "")
        try:
            ws_dir = resolve_workspace_dir(Path(config["workspace_root"]), ws_name)
            target = resolve_safe_path(ws_dir, rel_path)
            if not target.is_file():
                return jsonify({"error": "Arquivo não encontrado"}), 404
            raw = target.read_text(encoding="utf-8", errors="replace")
            truncated = len(raw) > 65536
            return jsonify(
                {
                    "path": rel_path,
                    "content": raw[:65536],
                    "truncated": truncated,
                }
            )
        except PermissionError as exc:
            return jsonify({"error": str(exc)}), 403
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    @app.get("/api/git-context")
    def git_context():
        ws_name = request.args.get("workspace", "")
        try:
            ws_dir = resolve_workspace_dir(Path(config["workspace_root"]), ws_name)
            branch = get_git_branch(ws_dir) or "sem-git"
            status = subprocess.run(
                ["git", "status", "--short"],
                cwd=str(ws_dir),
                capture_output=True,
                text=True,
                timeout=4,
            ).stdout.strip()
            diff_stat = subprocess.run(
                ["git", "diff", "--stat"],
                cwd=str(ws_dir),
                capture_output=True,
                text=True,
                timeout=4,
            ).stdout.strip()
            summary = "\n".join(part for part in [status, diff_stat] if part) or "Working tree limpo."
            return jsonify({"branch": branch, "summary": summary})
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    @app.post("/api/shell")
    def shell_endpoint():
        body = request.get_json(silent=True) or {}
        ws_name = str(body.get("workspace", ""))
        cmd = str(body.get("command", "")).strip()
        if not cmd:
            return jsonify({"error": "Comando vazio"}), 400
        try:
            ws_dir = resolve_workspace_dir(Path(config["workspace_root"]), ws_name)
            log(f"SHELL [{ws_name}]: {cmd}")
            return jsonify(run_powershell_cmd(ws_dir, cmd))
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    @app.get("/api/antigravity/conversations")
    def local_antigravity_convs():
        addr = os.environ.get("ANTIGRAVITY_LS_ADDRESS", "").strip()
        csrf = os.environ.get("ANTIGRAVITY_CSRF_TOKEN", "").strip()
        if not addr or not csrf:
            return jsonify({"available": False, "conversations": []})
        try:
            resp = requests.post(
                f"http://{addr}/product.v1.ConversationService/ListConversations",
                headers={
                    "Content-Type": "application/json",
                    "Connect-Protocol-Version": "1",
                    "x-antigravity-csrf-token": csrf,
                },
                json={"pageSize": 15, "includeArchived": False},
                timeout=4,
            )
            if not resp.ok:
                return jsonify({"available": False, "conversations": []})
            data = resp.json()
            convs = []
            for c in data.get("conversations", []):
                convs.append(
                    {
                        "id": c.get("id", ""),
                        "title": (c.get("annotations") or {}).get("title", ""),
                        "summary": (c.get("state") or {}).get("summary", ""),
                        "runState": (c.get("state") or {}).get("runState", ""),
                        "updateTime": (c.get("state") or {}).get("updateTime", ""),
                    }
                )
            return jsonify({"available": True, "conversations": convs})
        except Exception:
            return jsonify({"available": False, "conversations": []})

    @app.post("/api/chat/stream")
    def chat_stream():
        body = request.get_json(silent=True) or {}
        api_key = (
            str(body.get("apiKey") or "").strip()
            or str(config.get("gemini_api_key") or "").strip()
            or os.environ.get("GEMINI_API_KEY", "").strip()
        )
        agy_path = find_agy_executable()
        if not api_key and not agy_path:
            return jsonify({"error": "Nenhuma Gemini API Key configurada e Antigravity CLI (agy) não encontrado."}), 400

        ws_name = str(body.get("workspace") or "").strip()
        ws_dir: Optional[Path] = None
        if ws_name:
            try:
                ws_dir = resolve_workspace_dir(Path(config["workspace_root"]), ws_name)
            except Exception:
                ws_dir = None

        model = str(body.get("model") or "gemini-4-hydrogen")
        prompt = str(body.get("prompt") or "")
        system_instruction = str(body.get("systemInstruction") or "")
        thinking_summaries = str(body.get("thinkingSummaries") or "auto")
        enable_tools = bool(body.get("enableTools", True)) and ws_dir is not None
        prev_id = body.get("previousInteractionId")
        history = body.get("history") or []
        mentions = body.get("mentions") or []
        images = body.get("images") or []

        # Build prompt with workspace context & resolved mentions
        sections: List[str] = []
        if not prev_id and history:
            recent_lines = [
                f"{'Usuário' if h.get('role') == 'user' else 'Antigravity'}: {h.get('content', '')}"
                for h in history[-8:]
            ]
            sections.append("[Contexto recente]\n" + "\n\n".join(recent_lines))

        if ws_dir:
            sections.append(f"[Workspace Windows Ativo: {ws_dir.name} ({ws_dir})]")

        for m in mentions:
            m_type = m.get("type", "file")
            m_label = m.get("label", "")
            m_path = m.get("path", "")
            m_content = m.get("content", "")
            if m_type == "file" and ws_dir and m_path and not m_content:
                try:
                    target = resolve_safe_path(ws_dir, m_path)
                    if target.is_file():
                        m_content = target.read_text(encoding="utf-8", errors="replace")[:32000]
                except Exception:
                    pass
            sections.append(f'<anexo tipo="{m_type}" nome="{m_label}">\n{m_content}\n</anexo>')

        sections.append(prompt)
        full_prompt = "\n\n".join(sections)

        # Prefer Google Account CLI (`agy`) when no explicit API key is supplied
        if not api_key and agy_path:
            run_dir = ws_dir if ws_dir else Path(config["workspace_root"])
            if not run_dir.exists():
                run_dir = Path.home()
            log(f"CHAT-CLI [{ws_name or 'no-ws'}] model={model} tools={enable_tools}")

            def generate_cli() -> Generator[str, None, None]:
                temp_dir: Optional[tempfile.TemporaryDirectory] = None
                prompt_text = full_prompt
                if images:
                    temp_dir = tempfile.TemporaryDirectory()
                    saved_paths = []
                    for idx, img in enumerate(images):
                        mime = str(img.get("mimeType") or "image/jpeg")
                        ext = "png" if "png" in mime else "jpg"
                        p = Path(temp_dir.name) / f"iphone_image_{idx}.{ext}"
                        try:
                            p.write_bytes(base64.b64decode(img.get("dataBase64", "")))
                            saved_paths.append(str(p))
                        except Exception:
                            pass
                    if saved_paths:
                        prompt_text += "\n\n[Imagens anexadas pelo usuário — use view_file se precisar inspecioná-las]:\n" + "\n".join(saved_paths)

                cmd = [agy_path, "-p", prompt_text, "--output-format", "stream-json"]
                mapped_model = map_model_for_agy(model)
                if mapped_model:
                    cmd.extend(["--model", mapped_model])
                if is_uuid(prev_id):
                    cmd.extend(["--conversation", str(prev_id)])
                if bool(body.get("enableTools", True)):
                    cmd.append("--dangerously-skip-permissions")
                else:
                    cmd.extend(["--mode", "plan"])

                creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
                try:
                    proc = subprocess.Popen(
                        cmd,
                        cwd=str(run_dir),
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        text=True,
                        encoding="utf-8",
                        errors="replace",
                        creationflags=creation_flags,
                    )
                except Exception as exc:
                    if temp_dir:
                        temp_dir.cleanup()
                    yield sse_line("error", {"message": f"Falha ao iniciar Antigravity CLI: {exc}"})
                    return

                state: Dict[str, Any] = {}
                try:
                    assert proc.stdout is not None
                    for raw_line in proc.stdout:
                        line = raw_line.strip()
                        if not line:
                            continue
                        try:
                            evt = json.loads(line)
                        except Exception:
                            continue
                        for sse_evt, sse_data in parse_agy_ndjson_event(evt, state):
                            yield sse_line(sse_evt, sse_data)

                    stderr_txt = proc.stderr.read().strip() if proc.stderr else ""
                    ret = proc.wait(timeout=10)
                    if ret != 0 and not state.get("streamed_text"):
                        if "auth" in stderr_txt.lower() or "login" in stderr_txt.lower():
                            msg = "Sua conta Google precisa ser autenticada no CLI. Abra o PowerShell e execute `agy` uma vez para fazer login."
                        else:
                            msg = stderr_txt or f"Antigravity CLI encerrou com código {ret}."
                        yield sse_line("error", {"message": msg})
                finally:
                    if proc.poll() is None:
                        proc.terminate()
                    if temp_dir:
                        temp_dir.cleanup()

                yield sse_line("done", {})

            return Response(generate_cli(), mimetype="text/event-stream")

        if images:
            initial_input: Any = [{"type": "text", "text": full_prompt}]
            for img in images:
                initial_input.append(
                    {
                        "type": "image",
                        "data": img.get("dataBase64", ""),
                        "mime_type": img.get("mimeType", "image/jpeg"),
                    }
                )
        else:
            initial_input = full_prompt

        log(f"CHAT [{ws_name or 'no-ws'}] model={model} tools={enable_tools}")

        def generate() -> Generator[str, None, None]:
            current_input = initial_input
            current_prev_id = prev_id
            headers = {
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
                "Api-Revision": "2026-05-20",
            }

            for _round in range(6):
                payload: Dict[str, Any] = {
                    "model": model,
                    "input": current_input,
                    "stream": True,
                }
                if current_prev_id:
                    payload["previous_interaction_id"] = current_prev_id
                if system_instruction:
                    payload["system_instruction"] = system_instruction
                if thinking_summaries == "auto":
                    payload["generation_config"] = {"thinking_summaries": "auto"}
                if enable_tools:
                    payload["tools"] = WORKSPACE_TOOLS

                try:
                    resp = requests.post(
                        INTERACTIONS_ENDPOINT,
                        headers=headers,
                        json=payload,
                        stream=True,
                        timeout=120,
                    )
                except Exception as exc:
                    yield sse_line("error", {"message": f"Erro de conexão com Gemini API: {exc}"})
                    return

                if not resp.ok:
                    yield sse_line(
                        "error",
                        {"message": f"Gemini API ({resp.status_code}): {resp.text[:240]}"},
                    )
                    return

                pending_calls: List[Dict[str, Any]] = []
                interaction_status = "completed"
                interaction_id = current_prev_id

                for raw_line in resp.iter_lines(decode_unicode=True):
                    if not raw_line:
                        continue
                    if not raw_line.startswith("data:"):
                        continue
                    data_str = raw_line[5:].strip()
                    if not data_str or data_str == "[DONE]":
                        continue
                    try:
                        evt = json.loads(data_str)
                    except Exception:
                        continue

                    etype = evt.get("event_type")
                    if etype == "interaction.created":
                        iid = (evt.get("interaction") or {}).get("id")
                        if iid:
                            interaction_id = iid
                            yield sse_line("meta", {"interactionId": iid})
                    elif etype == "step.start":
                        step = evt.get("step") or {}
                        stype = step.get("type")
                        if stype == "thought":
                            for item in step.get("summary") or []:
                                if item.get("type") == "text" and item.get("text"):
                                    yield sse_line("thought", {"text": item["text"]})
                        elif stype == "model_output":
                            for item in step.get("content") or []:
                                if item.get("type") == "text" and item.get("text"):
                                    yield sse_line("text", {"text": item["text"]})
                        elif stype == "function_call":
                            pending_calls.append(step)
                    elif etype == "step.delta":
                        delta = evt.get("delta") or {}
                        dtype = delta.get("type")
                        if dtype == "thought_summary":
                            content = delta.get("content") or {}
                            if content.get("type") == "text" and content.get("text"):
                                yield sse_line("thought", {"text": content["text"]})
                        elif dtype == "text" and delta.get("text"):
                            yield sse_line("text", {"text": delta["text"]})
                    elif etype == "interaction.completed":
                        inter = evt.get("interaction") or {}
                        interaction_id = inter.get("id") or interaction_id
                        interaction_status = inter.get("status", "completed")
                        if interaction_id:
                            yield sse_line("meta", {"interactionId": interaction_id})
                        usage = inter.get("usage") or {}
                        if usage:
                            yield sse_line(
                                "usage",
                                {
                                    "totalTokens": usage.get("total_tokens"),
                                    "inputTokens": usage.get("total_input_tokens"),
                                    "outputTokens": usage.get("total_output_tokens"),
                                    "thoughtTokens": usage.get("total_thought_tokens"),
                                },
                            )
                        for step in inter.get("steps") or []:
                            if step.get("type") == "function_call" and not any(
                                c.get("id") == step.get("id") for c in pending_calls
                            ):
                                pending_calls.append(step)

                if pending_calls and ws_dir is not None and interaction_id:
                    tool_results = []
                    for call in pending_calls:
                        cid = call.get("id", f"tc_{int(time.time() * 1000)}")
                        cname = call.get("name", "")
                        cargs = call.get("arguments") or {}
                        yield sse_line("tool_call", {"id": cid, "name": cname, "arguments": cargs})
                        result_str, is_err = execute_workspace_tool(ws_dir, cname, cargs)
                        yield sse_line(
                            "tool_result",
                            {"id": cid, "name": cname, "result": result_str, "error": is_err},
                        )
                        tool_results.append(
                            {
                                "type": "function_result",
                                "call_id": cid,
                                "name": cname,
                                "result": result_str,
                            }
                        )
                    current_input = tool_results
                    current_prev_id = interaction_id
                    continue

                if interaction_status != "requires_action":
                    break
                break

            yield sse_line("done", {})

        return Response(generate(), mimetype="text/event-stream")

    return app


def launch_gui(app: Flask, config: Dict[str, Any]) -> None:
    try:
        from PyQt6.QtCore import Qt, QObject, pyqtSignal
        from PyQt6.QtGui import QFont
        from PyQt6.QtWidgets import (
            QApplication,
            QHBoxLayout,
            QLabel,
            QPushButton,
            QTextEdit,
            QVBoxLayout,
            QWidget,
        )
    except ImportError:
        app.run(host="0.0.0.0", port=int(config["port"]), threaded=True)
        return

    class LogBridge(QObject):
        message = pyqtSignal(str)

    log_bridge = LogBridge()
    flask_thread = threading.Thread(
        target=lambda: app.run(
            host="0.0.0.0", port=int(config["port"]), threaded=True, use_reloader=False
        ),
        daemon=True,
    )
    flask_thread.start()

    qt_app = QApplication(sys.argv)
    win = QWidget()
    win.setWindowTitle("Antigravity PC Bridge")
    win.resize(520, 400)
    win.setStyleSheet("background:#0b0d12; color:#f1f5f9;")

    layout = QVBoxLayout(win)
    title = QLabel("Antigravity PC Bridge — Online")
    title.setFont(QFont("Segoe UI", 14, QFont.Weight.Bold))
    layout.addWidget(title)

    lan_url = f"http://{get_lan_ip()}:{config['port']}"
    ts_ip = get_tailscale_ip()
    ts_url = f"http://{ts_ip}:{config['port']}" if ts_ip else "Não detectado"
    cli_status = "Ativo (Conta Google)" if find_agy_executable() else "Não instalado"

    info = QLabel(
        f"Wi-Fi Local:  {lan_url}\n"
        f"Tailscale 4G: {ts_url}\n"
        f"PIN:          {config['pin']}\n"
        f"Conta Google: {cli_status}\n"
        f"Workspaces:   {config['workspace_root']}"
    )
    info.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
    info.setStyleSheet(
        "background:#121620; padding:12px; border-radius:10px; font-family:Consolas; font-size:12px;"
    )
    layout.addWidget(info)

    btn_row = QHBoxLayout()
    copy_lan = QPushButton("Copiar URL Wi-Fi")
    copy_lan.setStyleSheet("background:#6366f1; padding:8px; border-radius:8px; font-weight:bold;")
    copy_lan.clicked.connect(lambda: QApplication.clipboard().setText(lan_url))
    btn_row.addWidget(copy_lan)

    copy_pin = QPushButton("Copiar PIN")
    copy_pin.setStyleSheet("background:#1e293b; padding:8px; border-radius:8px; font-weight:bold;")
    copy_pin.clicked.connect(lambda: QApplication.clipboard().setText(str(config["pin"])))
    btn_row.addWidget(copy_pin)
    layout.addLayout(btn_row)

    log_box = QTextEdit()
    log_box.setReadOnly(True)
    log_box.setStyleSheet("background:#0e1118; border-radius:8px; font-family:Consolas; font-size:11px;")
    layout.addWidget(log_box)
    log_bridge.message.connect(log_box.append)

    app.config["LOG_BRIDGE"] = log_bridge
    win.show()
    sys.exit(qt_app.exec())


def main() -> None:
    parser = argparse.ArgumentParser(description="Antigravity PC Bridge Server")
    parser.add_argument("--headless", action="store_true", help="Executa sem janela PyQt6")
    parser.add_argument("--port", type=int, default=None, help="Sobrescreve a porta HTTP")
    args = parser.parse_args()

    cfg = load_or_create_config()
    if args.port:
        cfg["port"] = args.port

    logs: List[str] = []

    def log_fn(msg: str) -> None:
        line = f"[{time.strftime('%H:%M:%S')}] {msg}"
        logs.append(line)
        print(line, flush=True)

    app = create_app(cfg, log_fn=log_fn)
    if args.headless:
        print(
            f"Antigravity PC Bridge headless em http://0.0.0.0:{cfg['port']} | PIN={cfg['pin']}",
            flush=True,
        )
        app.run(host="0.0.0.0", port=int(cfg["port"]), threaded=True, use_reloader=False)
    else:
        launch_gui(app, cfg)


if __name__ == "__main__":
    main()
