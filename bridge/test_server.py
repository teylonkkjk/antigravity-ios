import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from unittest.mock import patch
from server import create_app, map_model_for_agy, parse_agy_ndjson_event


class TestAntigravityBridge(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.ws = self.root / "demo-project"
        self.ws.mkdir(parents=True, exist_ok=True)
        (self.ws / "README.md").write_text("# Demo Project\nHello Antigravity", encoding="utf-8")
        (self.ws / "src").mkdir()
        (self.ws / "src" / "app.ts").write_text("export const x = 42;\n", encoding="utf-8")

        self.config = {
            "port": 8787,
            "pin": "123456",
            "workspace_root": str(self.root),
            "gemini_api_key": "",
        }
        self.app = create_app(self.config)
        self.client = self.app.test_client()
        self.headers = {"X-Antigravity-Pin": "123456"}

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_requires_pin(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 401)

        bad = self.client.get("/api/health", headers={"X-Antigravity-Pin": "000000"})
        self.assertEqual(bad.status_code, 401)

    def test_health_and_workspaces(self) -> None:
        resp = self.client.get("/api/health", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["workspaceCount"], 1)

        ws_resp = self.client.get("/api/workspaces", headers=self.headers)
        self.assertEqual(ws_resp.status_code, 200)
        ws_list = ws_resp.get_json()["workspaces"]
        self.assertEqual(len(ws_list), 1)
        self.assertEqual(ws_list[0]["name"], "demo-project")

    def test_files_search_and_read(self) -> None:
        resp = self.client.get("/api/files?workspace=demo-project&q=app", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["files"], ["src/app.ts"])

        read_resp = self.client.get(
            "/api/file?workspace=demo-project&path=src/app.ts", headers=self.headers
        )
        self.assertEqual(read_resp.status_code, 200)
        self.assertIn("42", read_resp.get_json()["content"])

    def test_blocks_path_traversal(self) -> None:
        resp = self.client.get(
            "/api/file?workspace=demo-project&path=../../Windows/win.ini", headers=self.headers
        )
        self.assertEqual(resp.status_code, 403)

    def test_shell_execution(self) -> None:
        resp = self.client.post(
            "/api/shell",
            headers=self.headers,
            json={"workspace": "demo-project", "command": "Write-Output 'bridge-ok'"},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["exitCode"], 0)
        self.assertIn("bridge-ok", data["stdout"])

    def test_health_reports_google_cli_when_available(self) -> None:
        with patch("server.find_agy_executable", return_value=r"C:\fake\agy.exe"):
            resp = self.client.get("/api/health", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertTrue(data["hasServerApiKey"])
        self.assertTrue(data["antigravityCliAvailable"])
        self.assertEqual(data["authMode"], "google-account-cli")

    def test_parse_agy_ndjson_events(self) -> None:
        state: dict = {}
        init_evts = parse_agy_ndjson_event(
            {"event": "init", "conversation_id": "11a21e91-e207-409b-9c65-e7a3acacaa63"},
            state,
        )
        self.assertEqual(
            init_evts,
            [("meta", {"interactionId": "11a21e91-e207-409b-9c65-e7a3acacaa63"})],
        )

        delta_evts = parse_agy_ndjson_event(
            {
                "event": "step_update",
                "step_update": {
                    "step_index": 1,
                    "state": "ACTIVE",
                    "step_type": "agent_response",
                    "text_delta": "Olá!",
                },
            },
            state,
        )
        self.assertEqual(delta_evts, [("text", {"text": "Olá!"})])

        tool_start = parse_agy_ndjson_event(
            {
                "event": "step_update",
                "step_update": {
                    "step_index": 2,
                    "state": "ACTIVE",
                    "step_type": "view_file",
                    "arguments": {"Path": "README.md"},
                },
            },
            state,
        )
        self.assertEqual(tool_start[0][0], "tool_call")

        tool_done = parse_agy_ndjson_event(
            {
                "event": "step_update",
                "step_update": {
                    "step_index": 2,
                    "state": "DONE",
                    "step_type": "view_file",
                    "output": "ok",
                },
            },
            state,
        )
        self.assertEqual(tool_done[0][0], "tool_result")
        self.assertFalse(tool_done[0][1]["error"])

        res_evts = parse_agy_ndjson_event(
            {
                "event": "result",
                "result": {
                    "status": "SUCCESS",
                    "response": "Olá!",
                    "usage": {
                        "total_tokens": 100,
                        "input_tokens": 80,
                        "output_tokens": 15,
                        "thinking_tokens": 5,
                    },
                },
            },
            state,
        )
        # Response text was already streamed via text_delta, so only usage is emitted
        self.assertEqual(
            res_evts,
            [("usage", {"totalTokens": 100, "inputTokens": 80, "outputTokens": 15, "thoughtTokens": 5})],
        )

        # Fallback when no deltas were streamed
        state2: dict = {}
        fallback_evts = parse_agy_ndjson_event(
            {"event": "result", "result": {"status": "SUCCESS", "response": "Fallback text"}},
            state2,
        )
        self.assertEqual(fallback_evts, [("text", {"text": "Fallback text"})])

        # Error event
        err_evts = parse_agy_ndjson_event(
            {"event": "result", "result": {"status": "ERROR", "error": "Falha"}},
            {},
        )
        self.assertEqual(err_evts, [("error", {"message": "Falha"})])
        self.assertEqual(map_model_for_agy("gemini-4-hydrogen"), "gemini-4-hydrogen-medium")


if __name__ == "__main__":
    unittest.main()
